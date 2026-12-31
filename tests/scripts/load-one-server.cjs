const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHmac, randomBytes } = require("node:crypto");
const { spawn, execFileSync } = require("node:child_process");
const { setTimeout: wait } = require("node:timers/promises");
const { performance } = require("node:perf_hooks");
const PORT = 3140;
const BASE = "http://127.0.0.1:" + PORT;
const secret = "mch-load-test-session-secret";
const key = "mch-load-fake";
const out = process.env.MCH_LOAD_OUT;
if (!out || !path.isAbsolute(out)) throw Error("Set MCH_LOAD_OUT to a private absolute path");
fs.mkdirSync(out, {recursive:true});
const runId = "load-" + process.pid + "-" + Date.now();
const providerLog = path.join(out, "provider.jsonl");
const serverLog = path.join(out, "server.log");
fs.writeFileSync(providerLog, "");
const guard = path.join(os.tmpdir(),"mch-test-guard",runId);
const env = {
  PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV:"development", NEXT_TELEMETRY_DISABLED:"1",
  MCH_TEST:"1", MCH_TEST_RUN_ID:runId, MCH_LOAD_LOG:providerLog,
  MCH_LOAD_LATENCY_MS:process.env.MCH_LOAD_LATENCY_MS || "0",
  MCH_LOAD_FALLBACK_PCT:process.env.MCH_LOAD_FALLBACK_PCT || "0",
  MCH_LOAD_ASTRA_MS:process.env.MCH_LOAD_ASTRA_MS || process.env.MCH_LOAD_LATENCY_MS || "0",
  SESSION_SECRET:secret, OPENAI_API_KEY:key, NEXUS_API_KEY:key, RESEND_API_KEY:key,
  RESEND_CONTACTS_API_KEY:process.env.MCH_LOAD_CONSENT === "1" ? key : "", HELPER_EMAIL_ENABLED:"on",
  MCH_LOAD_START_MS:process.env.MCH_LOAD_START_MS || process.env.MCH_LOAD_LATENCY_MS || "0", MCH_LOAD_SUMMARY_MS:process.env.MCH_LOAD_SUMMARY_MS || process.env.MCH_LOAD_LATENCY_MS || "0", MCH_LOAD_EMAIL_MS:process.env.MCH_LOAD_EMAIL_MS || process.env.MCH_LOAD_LATENCY_MS || "0",
  NODE_OPTIONS:"--require=" + path.resolve(__dirname,"load-fake-provider.cjs"),
};
const fd=fs.openSync(serverLog,"w");
const server=spawn(process.execPath, [require.resolve("next/dist/bin/next"),"dev","--hostname","127.0.0.1","--port",String(PORT)],{env,stdio:["ignore",fd,fd],detached:true});
const stop=()=>{try{process.kill(-server.pid,"SIGTERM")}catch{}};
process.on("SIGINT",()=>{stop();process.exit(130)});
process.on("SIGTERM",()=>{stop();process.exit(143)});
function token() {
  const now=Date.now();
  const b=Buffer.from(JSON.stringify({id:randomBytes(16).toString("hex"),iat:now,exp:now+600000})).toString("base64url");
  return b+"."+createHmac("sha256",secret).update(b).digest("base64url");
}
let ordinal=0;
function consentToken(label,address) {
  const payload={label,email:address,exp:Date.now()+86400000};
  if(label==="helper-invite-v1")Object.assign(payload,{helperName:"Test",personFirstName:"Test"});
  const encoded=Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded+"."+createHmac("sha256",secret).update(label+"."+encoded).digest("base64url");
}
const scenarios = [
  {kind:"start",route:"transcription/secret",max:70,body:()=>({lang:"en"})},
  {kind:"check",route:"check",max:1220,body:i=>({text:"Synthetic test line.",lastLevel:"ok",seq:i})},
  {kind:"summary",route:"summary",max:70,body:()=>({text:"Synthetic test line."})},
  {kind:"email",route:"helper-email",max:70,body:i=>({callId:`call-${Date.now()}-c${i.toString(36)}`,trigger:"stop",demo:false,helper:{name:"Test",email:`synthetic${i}@example.test`},call:{startTime:new Date(Date.now()-1000).toISOString(),verdict:"stop",reasons:[{quote:"Test words",why:"Synthetic warning"}]},timeZone:"UTC"})},
];
const consentScenarios = [
  {kind:"invite",route:"helper-email/invite",max:70,body:i=>({helper:{name:"Test",email:`invite${i}@example.test`},person:{firstName:"Test"}})},
  {kind:"confirm",route:"helper-email/confirm",max:70,body:i=>({token:consentToken("helper-invite-v1",`confirm${i}@example.test`),action:"agree"})},
  {kind:"status",route:"helper-email/status",max:610,body:i=>({ticket:consentToken("helper-status-v1",`synthetic${i}@example.test`)})},
  {kind:"link",route:"helper-email/check-link",max:610,body:i=>({token:consentToken("helper-invite-v1",`link${i}@example.test`),action:"agree"})},
];
if(process.env.MCH_LOAD_CONSENT==="1")scenarios.push(...consentScenarios);
async function request(scenario) {
  const i=++ordinal, begin=performance.now();
  const ip=`198.18.${Math.floor(i/250)%250}.${i%250+1}`;
  try {
    const r=await fetch(BASE+"/api/"+scenario.route,{method:"POST",headers:{"content-type":"application/json",origin:BASE,"x-forwarded-for":ip,"x-mch-session":token()},body:JSON.stringify(scenario.body(i)),signal:AbortSignal.timeout(25000)});
    const data=await r.text();
    let parsed;try{parsed=JSON.parse(data)}catch{}
    const valid = parsed && (
      scenario.kind==="start" ? typeof parsed.value==="string" && parsed.value.length>0 :
      scenario.kind==="check" ? parsed.ok===true && parsed.seq===i && ["ok","careful","stop"].includes(parsed.level) && Array.isArray(parsed.notes) && Array.isArray(parsed.reasons) :
      scenario.kind==="summary" ? parsed.ok===true && typeof parsed.title==="string" && Array.isArray(parsed.about) && ["ok","careful","stop"].includes(parsed.verdict) && Array.isArray(parsed.reasons) && Array.isArray(parsed.todo) :
      scenario.kind==="email" ? parsed.ok===true && (typeof parsed.id==="string" || parsed.alreadySent===true) :
      scenario.kind==="invite" ? parsed.ok===true && typeof parsed.ticket==="string" && typeof parsed.id==="string" :
      scenario.kind==="confirm" ? parsed.ok===true && parsed.answer==="yes" :
      scenario.kind==="status" ? parsed.ok===true && parsed.status==="yes" :
      scenario.kind==="link" ? parsed.ok===true && parsed.personFirstName==="Test" :
      false
    );
    return {i,kind:scenario.kind,status:r.status,ok:r.ok&&!!valid,ms:performance.now()-begin,error:parsed?.error??(r.ok&&!valid?"invalid_success_body":null)};
  } catch(error) {
    return {i,kind:scenario.kind,status:0,ok:false,ms:performance.now()-begin,error:String(error),transport:true};
  }
}
function readProviders(){return fs.readFileSync(providerLog,"utf8").trim().split("\n").filter(Boolean).map(JSON.parse)}
function percentile(sorted,p){return sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]??null}
function stats(rows){const sorted=rows.map(r=>r.ms).sort((a,b)=>a-b);return {p50:percentile(sorted,.5),p95:percentile(sorted,.95),p99:percentile(sorted,.99),max:sorted.at(-1)??null}}
(async()=>{
  try{
    for(let i=0;i<120;i++){try{if((await fetch(BASE,{signal:AbortSignal.timeout(2000)})).ok)break}catch{}await wait(500)}
    if(!fs.existsSync(guard+"-installed"))throw Error("Real paid-call guard not installed");
    const results=[];
    const mix = Number(process.env.MCH_LOAD_MIX ?? 0);
    if(mix){
      if(![1,2].includes(mix))throw Error("Mix multiplier must be one or two");
      const duration=120;
      const routeRates={start:200/3600,check:16000/3600,summary:200/3600,email:20/3600,invite:4/3600,confirm:2/3600,status:40/3600};
      const schedules=[];
      for(const s of scenarios){
        const rate=(routeRates[s.kind]??0)*mix;
        if(!rate)continue;
        const warm=await request(s);
        if(!warm.ok)throw Error("Mix warmup failed: "+JSON.stringify(warm));
        for(let i=0;(i+.5)/rate<duration;i++)schedules.push({at:(i+.5)*1000/rate,s});
      }
      schedules.sort((a,b)=>a.at-b.at);
      const rows=[],pending=new Set(),start=performance.now();
      let peakPending=0,dropped=0;
      for(const event of schedules){
        const left=start+event.at-performance.now();if(left>0)await wait(left);
        if(pending.size>=200){dropped++;continue}
        const job=request(event.s).then(r=>rows.push(r)).finally(()=>pending.delete(job));
        pending.add(job);peakPending=Math.max(peakPending,pending.size);
      }
      await Promise.all(pending);
      const remaining=duration*1000-(performance.now()-start);if(remaining>0)await wait(remaining);
      const elapsed=(performance.now()-start)/1000;
      for(const s of scenarios){
        const rr=rows.filter(r=>r.kind===s.kind),accepted=rr.filter(r=>r.ok);
        if(!(routeRates[s.kind]??0))continue;
        results.push({kind:s.kind,mix,offered:schedules.filter(e=>e.s===s).length,attempted:rr.length,accepted:accepted.length,refused:rr.filter(r=>!r.ok&&!r.transport).length,transportErrors:rr.filter(r=>r.transport).length,seconds:elapsed,rps:accepted.length/elapsed,latency:stats(accepted),refusedLatency:stats(rr.filter(r=>!r.ok)),peakPending,dropped});
      }
      fs.writeFileSync(path.join(out,"results.json"),JSON.stringify(results,null,2));
      console.log(JSON.stringify(results));
    }
    const selected = process.env.MCH_LOAD_KIND;
    const rate = Number(process.env.MCH_LOAD_RATE ?? 0);
    const duration = Number(process.env.MCH_LOAD_SECONDS ?? 30);
    if (rate < 0 || rate > 100 || duration < 1 || duration > 60) throw Error("Invalid bounded ramp");
    for(const s of scenarios.filter(s => !mix && (!selected || s.kind === selected))){
      // One warm request retained in the same real hourly counter.
      const warm=await request(s);
      if(!warm.ok)throw Error("Warm request failed: "+JSON.stringify({kind:s.kind,warm}));
      const before=readProviders().filter(e=>(e.event==="provider"||e.event==="contact-read"||e.event==="contact-write")&&(e.kind===s.kind||(s.kind==="status"&&e.kind==="status-or-email"))).length;
      const rows=[], begin=performance.now();
      let offered=0, dropped=0, peakPending=0;
      if (rate) {
        const pending = new Set();
        const attempts = Math.min(Math.floor(rate*duration), 6000);
        for (let n=0;n<attempts;n++) {
          const remaining=begin+n*1000/rate-performance.now();
          if (remaining>0) await wait(remaining);
          offered++;
          if (pending.size>=200) { dropped++; continue; }
          const job=request(s).then(row=>rows.push(row)).finally(()=>pending.delete(job));
          pending.add(job);
          peakPending=Math.max(peakPending,pending.size);
          if (rows.some(row=>row.status===503&&row.error==="busy")) break;
        }
        await Promise.all(pending);
        rows.sort((a,b)=>(a.i??Infinity)-(b.i??Infinity));
      } else {
        for(let i=1;i<s.max;i++){
          const row=await request(s);rows.push(row);
          offered++;
          if(!row.ok)break;
        }
        peakPending=1;
      }
      const elapsed=(performance.now()-begin)/1000;
      const first=rows.findIndex(row=>!row.ok);
      const accepted=rows.filter(r=>r.ok);
      const providerEntries=readProviders().filter(e=>(e.event==="provider"||e.event==="contact-read"||e.event==="contact-write")&&(e.kind===s.kind||(s.kind==="status"&&e.kind==="status-or-email")));
      const providers=providerEntries.length-before;
      const providerFailures=providerEntries.slice(before).filter(e=>e.failure).length;
      const astraAdmissions=providerEntries.slice(before).filter(e=>e.host==="api.openai.com"&&s.kind==="check").length;
      const result={kind:s.kind,warm,offeredRate:rate||null,offered,dropped,peakPending,attempted:rows.length,accepted:accepted.length,providers,providerFailures,astraAdmissions,transportErrors:rows.filter(r=>r.transport).length,firstRefusal:first<0?null:first+2,refusal:first<0?null:rows[first],seconds:elapsed,rps:accepted.length/elapsed,latency:stats(accepted),refusedLatency:stats(rows.filter(r=>!r.ok&&!r.transport)),transportLatency:stats(rows.filter(r=>r.transport))};
      results.push(result);console.log(JSON.stringify(result));
      fs.writeFileSync(path.join(out,"results.json"),JSON.stringify(results,null,2));
    }
    const trace=readProviders();
    if(results.some(r=>r.transportErrors>0))throw Error("Transport failure in measurement");
    const operationCounts={};for(const entry of trace){const k=[entry.event,entry.kind??"",entry.host??""].join("/");operationCounts[k]=(operationCounts[k]??0)+1;}
    fs.writeFileSync(path.join(out,"operations.json"),JSON.stringify(operationCounts,null,2));
    const pids=[...new Set(trace.filter(e=>e.event==="provider"||e.event.startsWith("contact-")||e.event==="guard-installed").map(e=>e.pid))];
    if(pids.length!==1)throw Error("Expected one provider-serving process: "+pids);
    if(trace.some(e=>e.event==="unexpected-host")||fs.existsSync(guard+"-blocked.log"))throw Error("Unexpected network attempt");
    const procStatus=fs.readFileSync("/proc/"+pids[0]+"/status","utf8");
    const procStat=fs.readFileSync("/proc/"+pids[0]+"/stat","utf8").split(" ");
    const metadata={procCpuTicks:Number(procStat[13])+Number(procStat[14]),rss:procStatus.match(/^VmRSS:.*$/m)?.[0],peakRss:procStatus.match(/^VmHWM:.*$/m)?.[0],head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),providerPids:pids,guardPid:fs.readFileSync(guard+"-installed","utf8").trim(),affinity:execFileSync("taskset",["-pc",String(pids[0])],{encoding:"utf8"}).trim(),memory:os.totalmem(),latency:env.MCH_LOAD_LATENCY_MS};
    fs.writeFileSync(path.join(out,"metadata.json"),JSON.stringify(metadata,null,2));console.log(metadata);
  }finally{stop();fs.closeSync(fd)}
})().catch(e=>{console.error(e);process.exitCode=1});
