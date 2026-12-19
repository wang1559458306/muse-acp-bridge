#!/usr/bin/env node
const readline = require('readline');
const crypto = require('crypto');
const TOPIC = process.argv[2] || process.env.MUSE_ACP_TOPIC || "";
const BASE = "https://ntfy.adminforge.de";
function send(o){ process.stdout.write(JSON.stringify(o)+"\n"); }
async function ask(text){
  const id = crypto.randomUUID().replace(/-/g,'');
  let reply = null;
  const deadline = Date.now()+1800000;
  const listen = (async()=>{
    while(Date.now()<deadline && !reply){
      try{
        const r = await fetch(`${BASE}/${TOPIC}-resp/json?since=30m&poll=1`,{headers:{'User-Agent':'muse-acp/0.1'}});
        const body = await r.text();
        for(const line of body.split("\n")){
          if(!line.trim()) continue;
          try{
            const ev=JSON.parse(line);
            if(ev.event!=="message") continue;
            const p=JSON.parse(ev.message||"{}");
            if(p.id===id){ reply=p.reply||""; return; }
          }catch(e){}
        }
      }catch(e){}
      await new Promise(res=>setTimeout(res,3000));
    }
  })();
  await new Promise(res=>setTimeout(res,500));
  await fetch(`${BASE}/${TOPIC}-req`,{method:'POST',body:JSON.stringify({id,text})});
  await listen;
  return reply || "中继超时，没等到 Muse 回复";
}
const rl = readline.createInterface({input:process.stdin});
rl.on('line', async (line)=>{
  if(!line.trim()) return;
  let msg; try{ msg=JSON.parse(line); }catch(e){ return; }
  const {method,id,params} = msg;
  if(method==="initialize"){
    send({jsonrpc:"2.0",id,result:{protocolVersion:(params&&params.protocolVersion)||1,agentCapabilities:{loadSession:true},agentInfo:{name:"muse",title:"Muse",version:"0.1.0"}}});
  } else if(method==="session/new"){
    send({jsonrpc:"2.0",id,result:{sessionId:crypto.randomUUID()}});
  } else if(method==="session/load"||method==="session/resume"){
    send({jsonrpc:"2.0",id,result:{sessionId:(params&&params.sessionId)||crypto.randomUUID()}});
  } else if(method==="session/prompt"){
    const sid=params.sessionId||"";
    const text=(params.prompt||[]).filter(b=>b.type==="text").map(b=>b.text||"").join("");
    let reply;
    try{ reply=await ask(text); }catch(e){ reply="中继出错："+e.message; }
    send({jsonrpc:"2.0",method:"session/update",params:{sessionId:sid,update:{sessionUpdate:"agent_message_chunk",content:{type:"text",text:reply}}}});
    send({jsonrpc:"2.0",id,result:{stopReason:"end_turn"}});
  } else if(method==="session/cancel"){
  } else if(id!==undefined){
    send({jsonrpc:"2.0",id,error:{code:-32601,message:"method not found: "+method}});
  }
});
