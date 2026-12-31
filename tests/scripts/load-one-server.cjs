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
  RESEND_CONTACTS_API_KEY:"", HELPER_EMAIL_ENABLED:"on",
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
const scenarios = [
  {kind:"start",route:"transcription/secret",max:70,body:()=>({lang:"en"})},
  {kind:"check",route:"check",max:1220,body:i=>({text:"Synthetic test line.",lastLevel:"ok",seq:i})},
  {kind:"summary",route:"summary",max:70,body:()=>({text:"Synthetic test line."})},
  {kind:"email",route:"helper-email",max:70,body:i=>({callId:`call-${Date.now()}-c${i.toString(36)}`,trigger:"stop",demo:false,helper:{name:"Test",email:`synthetic${i}@example.test`},call:{startTime:new Date(Date.now()-1000).toISOString(),verdict:"stop",reasons:[{quote:"Test words",why:"Synthetic warning"}]},timeZone:"UTC"})},
];
async function request(scenario) {
  const i=++ordinal, begin=performance.now();
  const ip=`198.18.${Math.floor(i/250)%250}.${i%250+1}`;
  const r=await fetch(BASE+"/api/"+scenario.route,{method:"POST",headers:{"content-type":"application/json",origin:BASE,"x-forwarded-for":ip,"x-mch-session":token()},body:JSON.stringify(scenario.body(i)),signal:AbortSignal.timeout(25000)});
  const data=await r.text();
  let parsed;try{parsed=JSON.parse(data)}catch{}
  return {i,status:r.status,ok:r.ok&&parsed?.ok!==false,ms:performance.now()-begin,error:parsed?.error??null};
}
function readProviders(){return fs.readFileSync(providerLog,"utf8").trim().split("\n").filter(Boolean).map(JSON.parse)}
function percentile(sorted,p){return sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]??null}
function stats(rows){const sorted=rows.map(r=>r.ms).sort((a,b)=>a-b);return {p50:percentile(sorted,.5),p95:percentile(sorted,.95),p99:percentile(sorted,.99),max:sorted.at(-1)??null}}
(async()=>{
  try{
    for(let i=0;i<120;i++){try{if((await fetch(BASE,{signal:AbortSignal.timeout(2000)})).ok)break}catch{}await wait(500)}
    if(!fs.existsSync(guard+"-installed"))throw Error("Real paid-call guard not installed");
    const results=[];
    const selected = process.env.MCH_LOAD_KIND;
    const rate = Number(process.env.MCH_LOAD_RATE ?? 0);
    const duration = Number(process.env.MCH_LOAD_SECONDS ?? 30);
    if (rate < 0 || rate > 100 || duration < 1 || duration > 60) throw Error("Invalid bounded ramp");
    for(const s of scenarios.filter(s => !selected || s.kind === selected)){
      // One warm request retained in the same real hourly counter.
      const warm=await request(s);
      if(!warm.ok)throw Error("Warm request failed: "+JSON.stringify({kind:s.kind,warm}));
      const before=readProviders().filter(e=>e.event==="provider"&&e.kind===s.kind).length;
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
          const job=request(s).then(row=>rows.push(row)).catch(error=>rows.push({status:0,ok:false,error:String(error),ms:0})).finally(()=>pending.delete(job));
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
      const providerEntries=readProviders().filter(e=>e.event==="provider"&&e.kind===s.kind);
      const providers=providerEntries.length-before;
      const providerFailures=providerEntries.slice(before).filter(e=>e.failure).length;
      const astraAdmissions=providerEntries.slice(before).filter(e=>e.host==="api.openai.com"&&s.kind==="check").length;
      const result={kind:s.kind,warm,offeredRate:rate||null,offered,dropped,peakPending,attempted:rows.length,accepted:accepted.length,providers,providerFailures,astraAdmissions,firstRefusal:first<0?null:first+2,refusal:first<0?null:rows[first],seconds:elapsed,rps:accepted.length/elapsed,latency:stats(accepted),refusedLatency:stats(rows.filter(r=>!r.ok))};
      results.push(result);console.log(JSON.stringify(result));
      fs.writeFileSync(path.join(out,"results.json"),JSON.stringify(results,null,2));
    }
    const trace=readProviders();
    const pids=[...new Set(trace.filter(e=>e.event==="provider").map(e=>e.pid))];
    if(pids.length!==1)throw Error("Expected one provider-serving process: "+pids);
    if(trace.some(e=>e.event==="unexpected-host")||fs.existsSync(guard+"-blocked.log"))throw Error("Unexpected network attempt");
    const procStatus=fs.readFileSync("/proc/"+pids[0]+"/status","utf8");
    const procStat=fs.readFileSync("/proc/"+pids[0]+"/stat","utf8").split(" ");
    const metadata={procCpuTicks:Number(procStat[13])+Number(procStat[14]),rss:procStatus.match(/^VmRSS:.*$/m)?.[0],peakRss:procStatus.match(/^VmHWM:.*$/m)?.[0],head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),providerPids:pids,guardPid:fs.readFileSync(guard+"-installed","utf8").trim(),affinity:execFileSync("taskset",["-pc",String(pids[0])],{encoding:"utf8"}).trim(),memory:os.totalmem(),latency:env.MCH_LOAD_LATENCY_MS};
    fs.writeFileSync(path.join(out,"metadata.json"),JSON.stringify(metadata,null,2));console.log(metadata);
  }finally{stop();fs.closeSync(fd)}
})().catch(e=>{console.error(e);process.exitCode=1});
