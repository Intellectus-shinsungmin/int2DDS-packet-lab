"use strict";
const submessageIds={
    DATA:"15", DATA_FRAG:"16", HEARTBEAT:"07", HEARTBEAT_FRAG:"13", GAP:"08",
    INFO_SRC:"0c", INFO_TS:"09", INFO_DST:"0e", INFO_REPLY:"0f", INFO_REPLY_IP4:"0d",
    PAD:"01", RTPS_HE:"00", RAW:"01"
};
const isSample=kind=>kind==="DATA" || kind==="DATA_FRAG";
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
const initial = type=>type==="string"?"Hello world!":type==="bool"?"true":"0";
const packetLimit=60000;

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
function cdr(values,fields) {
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
    return [0,1,0,0].concat(bytes);
}

function ipv4(address) {
    const parts=address.split(".");
    if(parts.length!==4 || parts.some(p=>!/^\d{1,3}$/.test(p)||Number(p)>255))
        throw Error("IPv4 주소를 확인하세요.");
    return parts.map(Number);
}
function locatorList(text,num) {
    const rows=text.trim().split(/\r?\n/).filter(line=>line.trim());
    const result=num(rows.length,4);
    for(const line of rows) {
        const parts=line.trim().split(/\s+/);
        if(parts.length!==3) throw Error("Locator는 한 줄에 kind port address 순서로 입력하세요.");
        const [kind,port,address]=parts;
        const bytes=address.includes(".") ? [...Array(12).fill(0),...ipv4(address)] : unhex(address,16);
        result.push(...num(kind,4,true),...num(port,4),...bytes);
    }
    return result;
}
function gapBitmap(value,num) {
    const bits=value.replace(/\s/g,"");
    if(!/^[01]{0,256}$/.test(bits)) throw Error("GAP bitmap은 0과 1로 최대 256비트까지 입력하세요.");
    const result=num(bits.length,4);
    for(let i=0;i<bits.length;i+=32)
        result.push(...num(parseInt(bits.slice(i,i+32).padEnd(32,"0"),2),4));
    return result;
}
function fragments(b,payload,fixed,qos,num,frame) {
    const size=Number(b.fragmentSize||Math.min(16,payload.length));
    const per=Number(b.per);
    const start=Number(b.start);
    const total=Math.ceil(payload.length/size);
    if(!payload.length || !/^\d*$/.test(b.fragmentSize) || !size || size>65535 ||
       !/^\d+$/.test(b.per) || !per || per>65535)
        throw Error("DATA_FRAG에는 payload와 1~65535 범위의 조각 크기 및 개수가 필요합니다.");
    const manual=b.range==="지정 범위";
    if(manual && (!/^\d+$/.test(b.start) || start<1 || start+per-1>total))
        throw Error("시작 번호와 개수를 확인하세요. 전체 조각 수는 "+total+"개입니다.");
    const result=[];
    for(let first=manual?start:1; first<=total; first+=per) {
        const count=Math.min(per,total-first+1);
        const bytes=payload.slice((first-1)*size,(first-1+count)*size);
        const body=[...fixed,...num(first,4),...num(count,2),...num(size,2),
            ...num(b.sampleSize||payload.length,4),...qos,...bytes];
        while(body.length%4) body.push(0);
        if(result.length+4+body.length>packetLimit) throw Error("패킷이 너무 큽니다. 조각 크기를 늘리거나 지정 범위를 사용하세요.");
        result.push(...frame(body));
        if(manual) break;
    }
    return result;
}
function encodeBlock(b,ctx) {
    const flags=unhex(b.flags,1)[0], le=!!(flags&1);
    const num=(v,n,s)=>number(v,n,s,le);
    const frame=body=>[...unhex(b.id,1),flags,...num(b.length||body.length,2),...body];
    const sn=v=>{
        if(!/^-?\d+$/.test(v)) throw Error("SN 정수 값을 확인하세요.");
        return [...num(BigInt(v)>>32n,4,true),...num(BigInt(v)&0xffffffffn,4)];
    };
    const ids=()=>[...unhex(b.reader||ctx.reader,4),...unhex(b.writer||ctx.writer,4)];
    const time=()=>[...num(b.seconds,4,true),...num(b.fraction,4)];
    let body=[];
    switch(b.kind) {
    case "RTPS_HE":
        if(flags&2) body.push(...num(b.messageLength||0,4));
        if(flags&4) body.push(...time());
        if(flags&8) body.push(...unhex(b.u,4));
        if(flags&16) body.push(...unhex(b.w,8));
        if(flags&0x60) body.push(...unhex(b.checksum,[0,4,8,16][(flags>>5)&3]));
        if(flags&128) body.push(...unhex(b.parameters));
        break;
    case "PAD":
        num(b.padding,2);
        if(Number(b.padding)%4) throw Error("PAD 크기는 4바이트 단위입니다.");
        body=Array(Number(b.padding)).fill(0);
        break;
    case "INFO_SRC":
        body=[...num(b.unused,4,true),...unhex(b.version||ctx.version,2),
            ...unhex(b.vendor||ctx.vendor,2),...unhex(b.prefix||ctx.prefix,12)];
        break;
    case "INFO_TS": if(!(flags&2)) body=time(); break;
    case "INFO_DST": body=unhex(b.dest||ctx.dest,12); break;
    case "INFO_REPLY_IP4": {
        const compact=(addr,port)=>[...num(parseInt(hex(ipv4(addr)),16),4),...num(port,4)];
        body=compact(b.address,b.port||ctx.port);
        if(flags&2) body.push(...compact(b.multiAddress,b.multiPort));
        break;
    }
    case "INFO_REPLY":
        body=locatorList(b.unicast||ctx.locator,num);
        if(flags&2) body=body.concat(locatorList(b.multicast,num));
        break;
    case "GAP":
        body=[...ids(),...sn(b.gapStart),...sn(b.base),...gapBitmap(b.bits,num)];
        if(flags&2) body.push(...sn(b.gapStartGSN),...sn(b.gapEndGSN));
        if(flags&4) body.push(...sn(b.filtered));
        break;
    case "HEARTBEAT":
        body=[...ids(),...sn(b.first),...sn(b.last),...num(b.count,4,true)];
        if(flags&8) body.push(...sn(b.currentGSN),...sn(b.firstGSN),...sn(b.lastGSN));
        break;
    case "HEARTBEAT_FRAG":
        if(!Number(b.lastFrag)) throw Error("Last fragment는 1부터 시작합니다.");
        body=[...ids(),...sn(b.sn),...num(b.lastFrag,4),...num(b.count,4,true)];
        break;
    case "DATA_FRAG":
    case "DATA": {
        const payload=b.format==="CDR" ? cdr(b.values,ctx.fields) :
            b.format==="UTF-8" ? encoder.encode(b.payload) : unhex(b.payload);
        const fixed=[...num(b.extra,2),...num(b.offset,2),...ids(),...sn(b.sn)];
        const qos=unhex(b.qos);
        if(qos.length>packetLimit) throw Error("Inline QoS가 너무 큽니다.");
        if(b.kind==="DATA_FRAG") return fragments(b,payload,fixed,qos,num,frame);
        if(payload.length>packetLimit) throw Error("DATA가 너무 큽니다.");
        body=[...fixed,...qos,...payload];
        while(body.length%4) body.push(0);
        break;
    }
    case "RAW": body=unhex(b.payload); break;
    default: throw Error("지원하지 않는 서브메시지입니다.");
    }
    return frame(body);
}
function encodePacket(blocks,ctx) {
    const bytes=[...unhex(ctx.magic,4),...unhex(ctx.version,2),...unhex(ctx.vendor,2),...unhex(ctx.prefix,12)];
    for(const b of blocks) {
        if(b.kind==="RTPS_HE" && bytes.length!==20) throw Error("RTPS_HE는 헤더 바로 다음에 한 번만 넣으세요.");
        const encoded=encodeBlock(b,ctx);
        if(bytes.length+encoded.length>packetLimit) throw Error("패킷 크기는 60000 B까지입니다.");
        bytes.push(...encoded);
    }
    const he=blocks[0];
    if(he?.kind==="RTPS_HE" && !he.messageLength && (bytes[21]&2))
        bytes.splice(24,4,...number(bytes.length,4,false,!!(bytes[21]&1)));
    return bytes;
}
