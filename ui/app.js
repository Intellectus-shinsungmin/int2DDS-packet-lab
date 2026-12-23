"use strict";
const $ = id => document.getElementById(id);
const types = ["string","bool","int32","uint32","float32","float64"];
const idlTypes={string:"string",bool:"boolean",int32:"long",uint32:"unsigned long",float32:"float",float64:"double"};
let applied=null, idlError="", deployAfterBuild=false;
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
let state = {ready:{},config:{}}, cursor = 0, busy = false, blocks = [], fields = [];
const logLimit = 600;
let pausedLines = null, unreadLogs = 0;
let historyLines = [], lastSession = -1, packet = "", nextSN = 1n;

function unhex(value, length) {
    const s = value.replace(/\s/g,"");
    if (!/^(?:[0-9a-fA-F]{2})*$/.test(s) || (length && s.length !== length*2))
        throw Error(length ? length+"바이트 HEX를 입력하세요." : "HEX는 두 자리씩 입력하세요.");
    return (s.match(/../g)||[]).map(v=>parseInt(v,16));
}
function number(v, bytes, signed=false, le=true) {
    if (!/^-?\d+$/.test(v)) throw Error("정수 필드를 확인하세요.");
    const n = BigInt(v), limit = 1n << BigInt(bytes*8-(signed?1:0));
    if (n < (signed ? -limit : 0n) || n >= limit) throw Error("정수 범위를 초과했습니다.");
    const out = Array.from({length:bytes},(_,i)=>Number((n>>BigInt(i*8))&255n));
    return le ? out : out.reverse();
}
function cdr(values) {
    const bytes = [];
    fields.forEach(([name,type],i)=>{
        const value = values[i] ?? initial(type);
        const alignment = type==="float64"?8:type==="bool"?1:4;
        while (bytes.length%alignment) bytes.push(0);
        if (type==="string") {
            const text = encoder.encode(value);
            if(text.length>59000) throw Error("문자열이 너무 깁니다.");
            bytes.push(...number(text.length+1,4),...text,0);
        } else if (type==="bool") {
            if(!["true","false"].includes(value)) throw Error(name+" 값은 true 또는 false입니다.");
            bytes.push(Number(value==="true"));
        } else if (type.startsWith("float")) {
            const view = new DataView(new ArrayBuffer(alignment));
            const n = Number(value);
            if(!value.trim() || !Number.isFinite(alignment===4?Math.fround(n):n)) throw Error(name+" 실수 값을 확인하세요.");
            if(alignment===4) view.setFloat32(0,n,true);
            else view.setFloat64(0,n,true);
            bytes.push(...new Uint8Array(view.buffer));
        } else bytes.push(...number(value,4,type==="int32"));
    });
    return [0,1,0,0,...bytes];
}
function encodeBlock(b) {
    const flags=unhex(b.flags,1)[0], le=!!(flags&1);
    const num=(v,n,s)=>number(v,n,s,le);
    const sn=v=>{
        if(!/^-?\d+$/.test(v)) throw Error("SN 정수 값을 확인하세요.");
        return [...num(BigInt(v)>>32n,4,true),...num(BigInt(v)&0xffffffffn,4)];
    };
    const ids=()=>[...unhex(b.reader||reader(),4),...unhex(b.writer||writer(),4)];
    let body=[];
    switch(b.kind) {
    case "INFO_TS":
        if(!(flags&2)) body=[...num(b.seconds,4,true),...num(b.fraction,4)];
        break;
    case "INFO_DST": body=unhex(b.dest||destination(),12); break;
    case "HEARTBEAT": body=[...ids(),...sn(b.first),...sn(b.last),...num(b.count,4,true)]; break;
    case "DATA": {
        const payload=b.format==="CDR" ? cdr(b.values) :
            b.format==="UTF-8" ? encoder.encode(b.payload) : unhex(b.payload);
        body=[...num(b.extra,2),...num(b.offset,2),...ids(),...sn(b.sn),...unhex(b.qos),...payload];
        while(body.length%4) body.push(0);
        break;
    }
    case "RAW": body=unhex(b.payload);
    }
    return [...unhex(b.id,1),flags,...num(b.length||body.length,2),...body];
}
const guid = role=>state.ready[role]?.guid || "0".repeat(32);
const writer = ()=>guid("tx").slice(24);
const reader = ()=>guid("rx").slice(24);
const destination = ()=>guid("rx").slice(0,24);
const initial = type=>type==="string"?"Hello world!":type==="bool"?"true":"0";
function create(kind) {
    const id={DATA:"15",INFO_TS:"09",INFO_DST:"0e",HEARTBEAT:"07",RAW:"01"}[kind];
    return {kind,id,flags:kind==="DATA"?"05":"01",length:"",seconds:String(Math.floor(Date.now()/1000)),
        fraction:"0",dest:"",reader:"",writer:"",first:"1",last:"1",count:"1",extra:"0",offset:"16",
        sn:String(nextSN),qos:"",format:"CDR",values:fields.map(([,t])=>initial(t)),payload:""};
}
function element(tag,parent,text) {
    const e=document.createElement(tag);
    parent.append(e);
    if(text!==undefined) e.textContent=text;
    return e;
}
function button(parent,title,action) {
    const btn=element("button",parent,title);
    btn.onclick=()=>{action();render();};
    return btn;
}
function select(parent,options,value,change) {
    const el=element("select",parent);
    for(const option of options) element("option",el,option);
    el.value=value;
    el.onchange=()=>{change(el.value);render();};
}
function syncIdl() {
    idlError="";
    $("idl").value="@final\nstruct "+$("type").value+" {\n"+
        fields.map(([name,kind])=>"    "+idlTypes[kind]+" "+name+";").join("\n")+"\n};";
}
function readIdl() {
    const source=$("idl").value.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g," ");
    const match=source.match(/^\s*(?:@final\s+)?struct\s+([A-Za-z]\w{0,62})\s*\{([^{}]*)\}\s*;\s*$/);
    if(!match) throw Error("struct 이름 { 타입 필드명; }; 형식으로 입력하세요.");
    const declarations=match[2].split(";");
    if(declarations.pop().trim() || declarations.length<1 || declarations.length>32)
        throw Error("필드 1~32개를 선언하고 세미콜론으로 끝내세요.");
    const members=declarations.map(decl=>{
        const parts=decl.trim().split(/\s+/);
        const name=parts.pop(), type=parts.join(" ");
        const kind=types.find(t=>idlTypes[t]===type || t===type);
        if(!kind || !/^[A-Za-z]\w{0,62}$/.test(name))
            throw Error("지원 타입 · "+Object.values(idlTypes).join(", "));
        return [name,kind];
    });
    if(new Set(members.map(f=>f[0].toLowerCase())).size!==members.length)
        throw Error("필드 이름이 중복되었습니다.");
    return [match[1],members];
}
function useSchema([name,members]) {
    $("type").value=name;
    for(const b of blocks) b.values=members.map(([key,kind])=>{
        const old=fields.findIndex(([n,t])=>n===key&&t===kind);
        return old<0 ? initial(kind) : b.values[old];
    });
    fields=members.map(pair=>pair.slice());
}
$("idl").oninput=()=>{
    try {
        useSchema(readIdl());
        idlError="";
        renderFields();
        renderBlocks();
    } catch(e) { idlError=e.message; }
};
$("type").oninput=syncIdl;
function renderFields() {
    $("fields").replaceChildren();
    fields.forEach((f,i)=>{
        const row=element("div",$("fields"));
        const input=element("input",row);
        input.value=f[0];
        input.oninput=()=>{f[0]=input.value;syncIdl();renderBlocks();};
        select(row,types,f[1],v=>{
            f[1]=v;
            blocks.forEach(b=>b.values[i]=initial(v));
            syncIdl();
        });
        button(row,"×",()=>{
            fields.splice(i,1);
            blocks.forEach(b=>b.values.splice(i,1));
            syncIdl();
        }).disabled=fields.length===1;
    });
    $("addField").disabled=fields.length>=32;
}
function renderBlocks() {
    $("blocks").replaceChildren();
    blocks.forEach((b,i)=>{
        const box=element("section",$("blocks")), top=element("h2",box);
        element("span",top,String(i+1).padStart(2,"0")+"   "+b.kind);
        const controls=element("div",top);
        if(b.kind==="INFO_TS") button(controls,"현재 시각",()=>b.seconds=String(Math.floor(Date.now()/1000)));
        button(controls,"↑",()=>blocks.splice(i-1,0,...blocks.splice(i,1))).disabled=!i;
        button(controls,"↓",()=>blocks.splice(i+1,0,...blocks.splice(i,1))).disabled=i===blocks.length-1;
        button(controls,"×",()=>blocks.splice(i,1));
        const grid=element("div",box);
        grid.className="grid";
        function field(key,title,placeholder="",wide=false,obj=b,multi=false) {
            const label=element("label",grid,title);
            if(wide) label.className="wide";
            const input=element(multi?"textarea":"input",label);
            input.placeholder=placeholder;
            input.value=obj[key]??"";
            input.oninput=()=>obj[key]=input.value;
        }
        field("id","ID · hex");field("flags","Flags · hex");field("length","Length","자동");
        if(b.kind==="INFO_TS") {
            field("seconds","Seconds");field("fraction","Fraction");
        }
        if(b.kind==="INFO_DST") field("dest","GUID prefix",destination(),true);
        if(["DATA","HEARTBEAT"].includes(b.kind)) {
            field("reader","Reader ID",reader());field("writer","Writer ID",writer());
        }
        if(b.kind==="HEARTBEAT") {
            field("count","Count");field("first","First SN");field("last","Last SN");
        }
        if(b.kind==="DATA") {
            field("sn","Writer SN");field("extra","Extra flags");field("offset","Inline offset");
            field("qos","Inline QoS · hex","없음");
            const row=element("div",grid,"Payload　");
            row.className="wide";
            select(row,["CDR","UTF-8","HEX"],b.format,v=>b.format=v);
            if(b.format==="CDR") fields.forEach(([name,t],j)=>field(j,name+" · "+t,"",true,b.values,t==="string"));
            else field("payload","Raw "+b.format,"",true,b,true);
        }
        if(b.kind==="RAW") field("payload","Body · hex","",true,b,true);
    });
}
function render() {
    $("prefix").placeholder=guid("tx").slice(0,24);
    renderFields();
    renderBlocks();
    preview();
}
function refreshSchema() {
    syncIdl();
    render();
}
function settings() {
    return {mode:$("mode").value,domain:Number($("domain").value),level:$("level").value,schema:[$("type").value,fields]};
}
function changedSetting(current, active) {
    if (current.mode !== active.mode) return "전송 모드";
    if (current.domain !== active.domain) return "Domain";
    if (current.level !== active.level) return "로그 수준";
    const [name, members] = current.schema;
    const [activeName, activeMembers] = active.schema;
    if (name !== activeName) return "타입 이름";
    if (members.length !== activeMembers.length ||
        members.some(([field, kind], i) =>
            field !== activeMembers[i][0] || kind !== activeMembers[i][1])) return "타입 필드";
    return "";
}
function formatWire(data, offsets=true) {
    const lines=[];
    for(let pos=0;pos<data.length;pos+=32) {
        const bytes=data.slice(pos,pos+32).match(/../g);
        const offset=offsets?(pos/2).toString(16).padStart(4,"0")+"  ":"";
        lines.push(offset+bytes.slice(0,8).join(" ")+(bytes.length>8?"  "+bytes.slice(8).join(" "):""));
    }
    return lines.join("\n");
}
function preview() {
    let error="";
    const pendingType=!applied?.available||JSON.stringify(settings().schema)!==JSON.stringify(applied.schema);
    if(pendingType) $("deployed").textContent="";
    $("idlStatus").textContent=idlError || (pendingType ? "타입 재생성 및 배포가 필요합니다." : "적용된 타입 · "+applied.schema[0]);
    $("idlStatus").className=idlError?"bad":"";
    $("deploy").disabled=busy||building||!!idlError||!applied;
    $("start").disabled=busy||building||pendingType||!!idlError;
    try {
        const bytes=$("manual").checked?unhex($("raw").value):
            [...unhex($("magic").value,4),...unhex($("version").value,2),...unhex($("vendor").value,2),
             ...unhex($("prefix").value||guid("tx").slice(0,24),12),...blocks.flatMap(encodeBlock)];
        if(!bytes.length||bytes.length>60000) throw Error("패킷 크기는 1~60000 B입니다.");
        packet=hex(bytes);
        $("size").textContent=bytes.length+" B";
        $("preview").textContent=formatWire(packet);
        const changed=state.running && changedSetting(settings(),state.config);
        if(changed && !pendingType) error=changed+" 변경을 적용하려면 다시 실행하세요.";
    } catch(e) {
        error=e.message;
        $("size").textContent="—";
        $("preview").textContent="";
        packet="";
    }
    $("error").textContent=error;
    document.querySelector("article").inert=$("manual").checked;
    $("send").disabled=busy||building||pendingType||!!idlError||!!error||!state.ready.tx||!state.ready.rx;
}

let waitTimer;
function result(text,style="") {
    clearTimeout(waitTimer);
    $("result").textContent=text;
    $("result").className=style;
}
let serial=0;
const requests=new Map();
window.chrome.webview.addEventListener("message",({data})=>{
    if(data.progress!==undefined) {
        const pane=$("buildLog");
        pane.hidden=false;
        pane.textContent=(pane.textContent+data.progress+"\n").slice(-24000);
        pane.scrollTop=pane.scrollHeight;
        return;
    }
    const task=requests.get(data.id);
    if(!task) return;
    requests.delete(data.id);
    if(data.error) task.reject(Error(data.error));
    else task.resolve(data.value);
});
function request(path,body={}) {
    return new Promise((resolve,reject)=>{
        const id=++serial;
        requests.set(id,{resolve,reject});
        window.chrome.webview.postMessage({id,path,body});
    });
}
const paths={windows:"",wsl:""};
const vendors={cyclone:"0110",fastdds:"010f"};
const engines={cyclone:"Cyclone DDS",fastdds:"Fast DDS"};
let environment="builtin", building=false;
const embedded=()=>["builtin","builtin-cyclone","builtin-fastdds"].includes(environment);
function showOptions(){
    const wsl=environment==="wsl";
    $("distroLabel").hidden=!wsl;
    $("custom").hidden=embedded();
    $("root").placeholder=wsl?"/home/user/int2DDS":"C:\\src\\int2DDS";
    $("root").value=paths[environment]||"";
    $("build").textContent=embedded()?"내장 버전 적용":
        deployAfterBuild?"빌드 및 Pub/Sub 배포":"빌드 후 적용";
    $("buildInfo").className="";
    $("buildInfo").textContent=embedded()?"Windows 내장 · HelloWorld · UDP/TCP · 별도 빌드 없이 실행합니다. 사용자 IDL은 int2DDS 소스 빌드에서 지원합니다.":
        "빌드할 타입 · "+$("type").value+(deployAfterBuild?" · 완료 후 Pub/Sub을 실행합니다.":" · 성공 시 기존 세션이 종료됩니다.");
    $("build").disabled=deployAfterBuild&&embedded();
    $("buildLog").hidden=true;
}
function openBuild(deploy) {
    if(building||busy||!applied) return;
    deployAfterBuild=deploy;
    environment=applied.environment;
    for(const option of $("environment").options) option.disabled=deploy&&option.value.startsWith("builtin");
    if(deploy && embedded()) environment=paths.wsl&&!paths.windows?"wsl":"windows";
    $("environment").value=environment;
    $("distro").value=applied.distro;
    showOptions();
    $("buildDialog").showModal();
}
$("settings").onclick=()=>openBuild(false);
$("deploy").onclick=()=>{
    openBuild(true);
    if($("buildDialog").open && !applied.environment.startsWith("builtin")) $("build").click();
};
$("close").onclick=()=>$("buildDialog").close();
$("environment").onchange=()=>{
    environment=$("environment").value;
    showOptions();
};
$("root").oninput=()=>paths[environment]=$("root").value;
$("build").onclick=async()=>{
    if(building||busy) return;
    building=true;
    for(const id of ["build","environment","root","distro","close","start","stop","send"]) $(id).disabled=true;
    $("buildLog").textContent="";
    $("buildLog").hidden=true;
    $("buildInfo").className="";
    $("buildInfo").textContent=embedded()?"적용 중…":"IDL 생성 및 컴파일 중…";
    $("deployed").textContent="";
    let launch=false;
    try {
        if(!embedded() && idlError) throw Error(idlError);
        const info=await request("build",{environment,root:$("root").value.trim(),
            distro:$("distro").value.trim(),schema:settings().schema});
        applyInfo(info);
        launch=deployAfterBuild;
        const message=(embedded()?"내장 버전 적용 완료":"빌드 완료 · Pub/Sub 배포 완료")+" · "+info.schema[0];
        $("active").textContent=message+"　/　"+info.label;
        for(const id of ["buildInfo","deployed"]) {
            $(id).className="ok";
            $(id).textContent=message;
        }
        result("Sub take 대기 중");
    } catch(e) {
        $("buildInfo").className="bad";
        $("buildInfo").textContent=e.message;
    } finally {
        building=false;
        for(const id of ["build","environment","root","distro","close","start"]) $(id).disabled=false;
        await poll();
        preview();
    }
    if(launch) {
        $("buildDialog").close();
        await command("start",settings());
    }
};
$("buildDialog").oncancel=e=>{if(building)e.preventDefault();};
function updateLogToggle() {
    const button=$("logToggle");
    const paused=pausedLines!==null;
    const count=unreadLogs>logLimit?logLimit+"+":unreadLogs;
    button.classList.toggle("paused",paused);
    button.textContent=paused ? "재생"+(count?" · 새 로그 "+count+"건":"") : "일시정지";
    button.title=paused ? "로그 표시 재개 · 최근 "+logLimit+"건까지 표시" : "송수신과 로그 수집은 계속됩니다";
}
function drawLogs() {
    const filter=$("filter").value, pane=$("logs");
    const position=pane.scrollTop;
    pane.replaceChildren();
    for(const [,ts,role,line] of pausedLines ?? historyLines) {
        const bad=/error|warn|panic|failed|rejected|^EXIT/i.test(line);
        if(filter && filter!==role && !(filter==="err"&&bad)) continue;
        const time=new Date(ts).toTimeString().slice(0,8);
        const label={rx:"SUB",tx:"PUB",lab:"LAB"}[role];
        element("div",pane,time+"  "+label+"  "+line).className=bad?"bad":role;
    }
    pane.scrollTop=pausedLines===null && $("follow").checked?pane.scrollHeight:position;
}
async function refresh() {
    const updated=await request("state",{after:cursor});
    const changed=JSON.stringify(state.ready)!==JSON.stringify(updated.ready) || state.session!==updated.session;
    state=updated;
    if(lastSession!==state.session) {
        if(lastSession===-1 && state.running) {
            for(const key of ["domain","mode","level"]) $(key).value=state.config[key];
            $("type").value=state.config.schema[0];
            fields=state.config.schema[1].map(pair=>pair.slice());
            blocks=[create("INFO_TS"),create("DATA")];
        }
        lastSession=state.session;
        result("Sub take 대기 중");
    }
    const {tx,rx}=state.ready;
    $("start").textContent=state.running?"↻　다시 실행":"▶　실행";
    $("stop").disabled=!state.running||busy||building;
    $("state").textContent=!state.running?"●　중지됨":
        state.ready.tx_exited||state.ready.rx_exited?"●　프로세스 종료 · 로그 확인":!tx||!rx?"●　준비 중 · 로그 확인":
        state.matches?"●　매칭 완료 · "+state.config.mode.toUpperCase():"●　DDS 매칭 대기 중";
    $("state").className=state.matches?"ok":"";
    $("peers").textContent=[["PUB",tx],["SUB",rx]].map(([role,p])=>
        role+"　"+(p?"127.0.0.1:"+p.port+"\n"+p.guid:"—")).join("\n\n");
    if(changed) render();
    if(state.logs.length) {
        for(const line of state.logs) {
            const [id,,role,msg]=line;
            cursor=id;
            if(msg.startsWith("START ")) result("Sub take 대기 중");
            if(msg.startsWith("TX →")) {
                result("Sub take 대기 중");
                waitTimer=setTimeout(()=>result("3초 동안 Sub take가 관측되지 않았습니다. 수신 로그를 확인하세요."),3000);
            }
            if(role==="rx" && msg.startsWith("LAB SAMPLE ")) result("Sub take 성공\n"+msg.slice(11),"ok");
            if(msg.startsWith("LAB ERROR ")||msg.startsWith("EXIT ")||msg.includes("panicked at")||
               msg.includes("RTPS rejected:")||msg.includes("RTPS handler:"))
                result(role.toUpperCase()+" · "+msg,"bad");
        }
        historyLines=historyLines.concat(state.logs).slice(-logLimit);
        if(pausedLines===null) drawLogs();
        else {
            unreadLogs+=state.logs.length;
            updateLogToggle();
        }
    }
}
let pending=Promise.resolve();
function poll() {
    pending=pending.then(refresh).catch(e=>{
        state.ready={};
        $("state").textContent="실행 상태 조회 실패";
        $("send").disabled=true;
        result(e.message,"bad");
    });
    return pending;
}
async function command(path,body) {
    if(busy||building) return;
    busy=true;
    $("start").disabled=$("stop").disabled=$("send").disabled=true;
    try {
        await request(path,body);
        if(path==="send" && !$("manual").checked) {
            for(const b of blocks) if(b.kind==="DATA") {
                nextSN=BigInt(b.sn)+1n;
                b.sn=String(nextSN);
            }
            renderBlocks();
        }
        if(path==="start") result("Sub take 대기 중");
        await poll();
    } catch(e) {result(e.message,"bad");}
    finally {
        busy=false;
        $("start").disabled=false;
        $("stop").disabled=!state.running;
        preview();
    }
}
$("start").onclick=()=>command("start",settings());
$("stop").onclick=()=>command("stop");
$("send").onclick=()=>command("send",{session:state.session,hex:packet});
$("logToggle").onclick=()=>{
    if(pausedLines===null) {
        pausedLines=historyLines;
        $("result").style.height=$("result").getBoundingClientRect().height+"px";
    } else {
        pausedLines=null;
        unreadLogs=0;
        $("result").style.height="";
        drawLogs();
    }
    updateLogToggle();
};
$("filter").onchange=drawLogs;
$("follow").onchange=()=>{
    if(pausedLines===null && $("follow").checked) $("logs").scrollTop=$("logs").scrollHeight;
};
$("clear").onclick=()=>{
    historyLines=[];
    if(pausedLines!==null) pausedLines=[];
    unreadLogs=0;
    updateLogToggle();
    drawLogs();
    result("Sub take 대기 중");
};
$("addField").onclick=()=>{
    fields.push(["field"+(fields.length+1),"string"]);
    blocks.forEach(b=>b.values.push(""));
    refreshSchema();
};
$("add").onclick=()=>{
    if($("kind").value==="DATA") {
        for(const b of blocks) if(b.kind==="DATA" && /^\d+$/.test(b.sn) && BigInt(b.sn)>=nextSN)
            nextSN=BigInt(b.sn)+1n;
    }
    blocks.push(create($("kind").value));
    render();
};
$("manual").onchange=()=>{
    $("raw").hidden=!$("manual").checked;
    if($("manual").checked) $("raw").value=formatWire(packet,false);
    preview();
};
$("reset").onclick=()=>{
    for(const id of ["magic","version","vendor","prefix"]) $(id).value=$(id).defaultValue;
    $("manual").checked=false;
    $("raw").hidden=true;
    blocks=[create("INFO_TS"),create("DATA")];
    render();
};
document.addEventListener("input",e=>{
    if(e.target.id!=="manual") preview();
});
fields=[["message","string"]];
syncIdl();
$("reset").click();
async function loop() {
    if(!building) await poll();
    setTimeout(loop,500);
}
function applyInfo(info) {
    $("appVersion").textContent=info.appVersion;
    $("int2ddsBuiltin").textContent="int2DDS"+(info.int2ddsVersion?" "+info.int2ddsVersion:"")+" · 내장";
    const vendor=$("vendor");
    const auto=vendor.value===vendor.defaultValue;
    vendor.defaultValue=vendors[info.environment.replace(/^builtin-/,"")]||"0119";
    if(auto) vendor.value=vendor.defaultValue;
    $("engineName").textContent=engines[info.environment.replace(/^builtin-/,"")]||"int2DDS";
    applied=info;
    $("active").textContent=info.label;
    environment=info.environment;
    $("environment").value=environment;
    $("distro").value=info.distro||"Ubuntu";
    paths.windows=info.windows;
    paths.wsl=info.wsl;
    useSchema(info.schema);
    refreshSchema();
}
request("info").then(info=>{
    applyInfo(info);
    loop();
}).catch(e=>result(e.message,"bad"));
