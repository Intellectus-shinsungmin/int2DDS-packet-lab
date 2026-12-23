"use strict";
const $ = id => document.getElementById(id);
const types = ["string","bool","int32","uint32","float32","float64"];
const idlTypes={string:"string",bool:"boolean",int32:"long",uint32:"unsigned long",float32:"float",float64:"double"};
let applied=null, idlError="", deployAfterBuild=false;
let state = {ready:{},config:{}}, cursor = 0, busy = false, blocks = [], fields = [];
const logLimit = 600;
let pausedLines = null, unreadLogs = 0;
let historyLines = [], lastSession = -1, packet = "", nextSN = 1n;

const guid = role=>state.ready[role]?.guid || "0".repeat(32);
const writer = ()=>guid("tx").slice(24);
const reader = ()=>guid("rx").slice(24);
const destination = ()=>guid("rx").slice(0,24);
function context() {
    const port=state.ready.tx?.port||7413+250*Number($("domain").value);
    return {fields,port,locator:($("mode").value==="tcp"?4:1)+" "+port+" 127.0.0.1",
        magic:$("magic").value,version:$("version").value,vendor:$("vendor").value,
        prefix:$("prefix").value||guid("tx").slice(0,24),dest:destination(),reader:reader(),writer:writer()};
}
function create(kind) {
    return {kind,id:submessageIds[kind],flags:kind==="DATA"?"05":kind==="RTPS_HE"?"03":"01",
        length:"",seconds:String(Math.floor(Date.now()/1000)),fraction:"0",dest:"",unused:"0",
        reader:"",writer:"",first:"1",last:"1",count:"1",extra:"0",offset:kind==="DATA_FRAG"?"28":"16",
        sn:String(nextSN),qos:"",format:"CDR",values:fields.map(([,t])=>initial(t)),payload:"",
        range:"자동 분할",start:"1",per:"1",fragmentSize:"",sampleSize:"",lastFrag:"2",
        gapStart:"1",base:"2",bits:"",gapStartGSN:"1",gapEndGSN:"1",filtered:"0",
        currentGSN:"1",firstGSN:"1",lastGSN:"1",padding:"0",address:"127.0.0.1",
        multiAddress:"239.255.0.1",multiPort:"7401",multicast:"1 7401 239.255.0.1",
        u:"00000000",w:"0000000000000000",checksum:"",parameters:"01000000"};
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
        if(isSample(b.kind)) {
            const kind=b.kind==="DATA"?"DATA_FRAG":"DATA";
            button(controls,"→ "+kind,()=>{
                const {id,flags,offset}=create(kind);
                Object.assign(b,{kind,id,flags,offset,length:""});
            });
        }
        if(b.kind==="INFO_TS") button(controls,"현재 시각",()=>b.seconds=String(Math.floor(Date.now()/1000)));
        button(controls,"↑",()=>blocks.splice(i-1,0,...blocks.splice(i,1))).disabled=!i;
        button(controls,"↓",()=>blocks.splice(i+1,0,...blocks.splice(i,1))).disabled=i===blocks.length-1;
        button(controls,"×",()=>blocks.splice(i,1));
        const grid=element("div",box);
        grid.className="grid";
        const conditional=[];
        function field(key,title,placeholder="",wide=false,obj=b,multi=false,mask=0) {
            const label=element("label",grid,title);
            if(wide) label.className="wide";
            const input=element(multi?"textarea":"input",label);
            input.placeholder=placeholder;
            input.value=obj[key]??"";
            if(mask) conditional.push([label,mask]);
            input.oninput=()=>{
                obj[key]=input.value;
                if(key==="flags") updateFlags();
            };
        }
        function updateFlags() {
            const flags=parseInt(b.flags,16);
            for(const [label,mask] of conditional) label.hidden=!(flags&mask);
        }
        field("id","ID · hex");field("flags","Flags · hex");field("length","Length","자동");
        if(b.kind==="INFO_TS") {
            field("seconds","Seconds");field("fraction","Fraction");
        }
        const ctx=context();
        const option=(mask,key,title,placeholder="",wide=false,multi=false)=>
            field(key,title,placeholder,wide,b,multi,mask);
        const hint=text=>element("p",grid,text).className="wide";
        if(b.kind==="RTPS_HE") {
            hint("↑ 버튼으로 맨 앞에 배치하세요. RTPS 2.5 · Flags 02 길이 / 04 시각 / 08 U / 10 W / 60 체크섬 / 80 파라미터");
            option(2,"messageLength","전체 길이","자동");
            option(4,"seconds","Seconds");option(4,"fraction","Fraction");
            option(8,"u","U · 4 B hex");option(16,"w","W · 8 B hex");
            option(96,"checksum","Checksum · 직접 입력한 hex","",true);
            option(128,"parameters","Parameters · hex","",true);
        }
        if(b.kind==="PAD") field("padding","Padding · B");
        if(b.kind==="INFO_SRC") {
            field("unused","Unused");field("version","Version · hex","헤더 값");
            field("vendor","Vendor · hex","헤더 값");field("prefix","GUID prefix · hex","헤더 값",true);
            hint("빈 칸은 RTPS 헤더를 따릅니다. 시각을 적용하려면 INFO_TS를 뒤에 두세요.");
        }
        if(b.kind==="INFO_REPLY" || b.kind==="INFO_REPLY_IP4") {
            hint("Flags 02 비트를 켜면 멀티캐스트 주소를 포함합니다.");
            if(b.kind==="INFO_REPLY") {
                field("unicast","Unicast · 한 줄에 kind port IPv4 또는 16 B hex",ctx.locator,true,b,true);
                option(2,"multicast","Multicast · kind port address","",true,true);
            } else {
                field("address","UDP IPv4");field("port","Port",String(ctx.port));
                option(2,"multiAddress","Multicast IP");option(2,"multiPort","Multicast port");
            }
        }
        if(b.kind==="INFO_DST") field("dest","GUID prefix",destination(),true);
        if(isSample(b.kind)||["HEARTBEAT","HEARTBEAT_FRAG","GAP"].includes(b.kind)) {
            field("reader","Reader ID",reader());field("writer","Writer ID",writer());
        }
        if(b.kind==="GAP") {
            field("gapStart","Gap start");field("base","Bitmap base");
            field("bits","Bitmap · 왼쪽부터 base, base+1, …","0 또는 1 · 최대 256비트",true);
            hint("Flags 02 그룹 정보 / 04 필터 개수");
            option(2,"gapStartGSN","Start GSN");option(2,"gapEndGSN","End GSN");option(4,"filtered","Filtered count");
        }
        if(b.kind==="HEARTBEAT_FRAG") {
            field("sn","Writer SN");field("lastFrag","Last fragment");field("count","Count");
        }
        if(b.kind==="HEARTBEAT") {
            option(8,"currentGSN","Current GSN");option(8,"firstGSN","First GSN");option(8,"lastGSN","Last GSN");
            field("count","Count");field("first","First SN");field("last","Last SN");
        }
        if(isSample(b.kind)) {
            if(b.kind==="DATA_FRAG") {
                const mode=element("div",grid,"분할 방식　");
                mode.className="wide";
                select(mode,["자동 분할","지정 범위"],b.range,v=>b.range=v);
                field("fragmentSize","조각 크기 · B","자동 ≤ 16");
                field("per","조각 수 / 블록");field("sampleSize","Sample size","자동");
                if(b.range==="지정 범위") field("start","시작 번호");
                hint(b.range==="지정 범위"?"전체 payload에서 지정한 조각만 보냅니다. Writer SN은 유지됩니다.":
                    "전체 payload를 한 패킷에 나눠 넣습니다. Length는 각 DATA_FRAG에 적용됩니다.");
            }
            field("sn","Writer SN");field("extra","Extra flags");field("offset","Inline offset");
            field("qos","Inline QoS · hex","없음");
            const row=element("div",grid,"Payload　");
            row.className="wide";
            select(row,["CDR","UTF-8","HEX"],b.format,v=>b.format=v);
            if(b.format==="CDR") fields.forEach(([name,t],j)=>field(j,name+" · "+t,"",true,b.values,t==="string"));
            else field("payload","Raw "+b.format,"",true,b,true);
        }
        if(b.kind==="RAW") field("payload","Body · hex","",true,b,true);
        updateFlags();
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
        const bytes=$("manual").checked?unhex($("raw").value):encodePacket(blocks,context());
        if(!bytes.length||bytes.length>packetLimit) throw Error("패킷 크기는 1~60000 B입니다.");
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
let savedBuilds=[], lookup=0, lookupTimer;
function buildLocation() {
    return {environment,root:$("root").value.trim(),distro:$("distro").value.trim()};
}
function showPrevious() {
    const saved=savedBuilds[$("previous").selectedIndex];
    $("reuse").disabled=building||!saved;
    $("reuse").classList.toggle("primary",!!saved);
    $("build").classList.toggle("primary",!saved);
    if(!saved) return;
    const [name,fields]=saved.schema;
    const different=JSON.stringify(saved.schema)!==JSON.stringify(settings().schema);
    $("previousInfo").textContent=name+" · "+fields.map(([n,t])=>n+" ("+t+")").join(", ")+
        (different?" · 적용하면 편집기의 IDL도 이 타입으로 바뀝니다.":" · 현재 IDL과 일치합니다.");
}
function findPrevious(delay=0) {
    const token=++lookup;
    clearTimeout(lookupTimer);
    savedBuilds=[];
    $("previous").replaceChildren();
    $("previous").hidden=true;
    $("reuse").hidden=true;
    showPrevious();
    $("previousInfo").textContent="";
    if(embedded()||deployAfterBuild||!$("root").value.trim()) return;
    const location=buildLocation();
    $("previousInfo").textContent="이전 빌드 확인 중…";
    lookupTimer=setTimeout(async()=>{
        try {
            const items=await request("builds",location);
            if(token!==lookup || building) return;
            savedBuilds=items;
            if(!items.length) {
                $("previousInfo").textContent="이 경로에 재사용 가능한 빌드가 없습니다.";
                return;
            }
            for(const item of items)
                element("option",$("previous"),item.schema[0]+" · "+item.date);
            $("previous").hidden=false;
            $("reuse").hidden=false;
            showPrevious();
        } catch(e) {
            if(token===lookup) $("previousInfo").textContent=e.message;
        }
    },delay);
}
$("previous").onchange=showPrevious;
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
        (deployAfterBuild?"빌드할 타입 · "+$("type").value+" · 완료 후 Pub/Sub을 실행합니다.":
            "빌드 후 적용은 현재 편집 중인 "+$("type").value+" 타입을 새로 컴파일합니다. 적용 시 실행 중인 세션이 종료됩니다.");
    $("build").disabled=deployAfterBuild&&embedded();
    $("buildLog").hidden=true;
    findPrevious();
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
$("root").oninput=()=>{
    paths[environment]=$("root").value;
    findPrevious(350);
};
$("distro").oninput=()=>findPrevious(350);
$("build").onclick=()=>applyBuild(false);
$("reuse").onclick=()=>applyBuild(true);
async function applyBuild(reuse) {
    if(building||busy) return;
    const saved=savedBuilds[$("previous").selectedIndex];
    if(reuse&&!saved) return;
    ++lookup;
    clearTimeout(lookupTimer);
    building=true;
    for(const id of ["build","reuse","previous","environment","root","distro","close","start","stop","send"]) $(id).disabled=true;
    $("buildLog").textContent="";
    $("buildLog").hidden=true;
    $("buildInfo").className="";
    $("buildInfo").textContent=reuse?"이전 빌드 적용 중…":embedded()?"적용 중…":"IDL 생성 및 컴파일 중…";
    $("deployed").textContent="";
    let launch=false;
    try {
        if(!embedded() && !reuse && idlError) throw Error(idlError);
        const info=await request(reuse?"reuse":"build",{
            ...buildLocation(),schema:reuse?saved.schema:settings().schema,
            slot:reuse?saved.slot:undefined,stamp:reuse?saved.stamp:undefined
        });
        applyInfo(info);
        launch=deployAfterBuild;
        const message=(reuse?"이전 빌드 적용 완료":embedded()?"내장 버전 적용 완료":"빌드 완료 · Pub/Sub 배포 완료")+" · "+info.schema[0];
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
        for(const id of ["build","previous","environment","root","distro","close","start"]) $(id).disabled=false;
        if(reuse || !launch) findPrevious();
        await poll();
        preview();
    }
    if(launch) {
        $("buildDialog").close();
        await command("start",settings());
    }
}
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
            advanceSamples();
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
function advanceSamples() {
    const samples=blocks.filter(b=>isSample(b.kind));
    if(!samples.length) return;
    nextSN=samples.reduce((n,b)=>BigInt(b.sn)>=n?BigInt(b.sn)+1n:n,1n);
    let sn=nextSN;
    for(const b of samples) {
        if(b.kind==="DATA_FRAG" && b.range==="지정 범위") continue;
        b.sn=String(sn++);
    }
}
for(const kind of Object.keys(submessageIds)) element("option",$("kind"),kind);
$("add").onclick=()=>{
    const kind=$("kind").value;
    if(isSample(kind)) {
        for(const b of blocks) if(isSample(b.kind) && /^\d+$/.test(b.sn) && BigInt(b.sn)>=nextSN)
            nextSN=BigInt(b.sn)+1n;
    }
    blocks.push(create(kind));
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
