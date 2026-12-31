import { expect, test } from "@playwright/test";
import { AdmissionContext, admissionMode } from "../lib/server/deploy-gate/admission-context";
import type { AdmissionStore } from "../lib/server/deploy-gate/admission-store";

function withSecret() {
  const original = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "synthetic-admission-context-test";
  return () => { if (original === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = original; };
}

test("off is the default and a misspelled setting; off never accesses a store", async () => {
  expect(admissionMode("nonsense")).toBe("off");
  const store = new Proxy({} as AdmissionStore, {get(){throw new Error("off touched store");}});
  const context = new AdmissionContext("off",store,"check","ip","token",()=>{throw new Error("off scheduled work");});
  expect(await context.admit()).toBe("granted");
  expect(await context.reserve("nexus","check","nexus",1n)).toBe("granted");
  expect(await context.settle("unused",0n)).toBe(true);
});

test("count never waits or refuses; each step gets a distinct opaque ID", async () => {
  const restore = withSecret();
  const deferred: Array<()=>Promise<void>>=[];
  const seen:string[]=[];
  const store={admit:async request=>{seen.push(request.operation);return "denied";},reserve:async request=>{seen.push(request.operation);return "denied";}} as AdmissionStore;
  try {
    const context=new AdmissionContext("count",store,"check","ip","token",work=>deferred.push(work));
    expect(await context.admit()).toBe("granted");
    expect(await context.reserve("nexus","check","nexus",1n)).toBe("granted");
    expect(seen).toEqual([]);
    await Promise.all(deferred.map(work=>work()));
    expect(seen).toHaveLength(2);
    expect(seen[0]).not.toBe(seen[1]);
    expect(seen.every(key=>/^[0-9a-f]{64}$/.test(key))).toBe(true);
  } finally { restore(); }
});

test("on refuses unavailable ordinary requests but deadline-exempt calls never wait",async()=>{
  const restore=withSecret();
  try {
    const deferred:Array<()=>Promise<void>>=[];
    const context=new AdmissionContext("on",undefined,"check","ip","token",work=>deferred.push(work));
    expect(await context.admit()).toBe("unavailable");
    expect(await context.reserve("nexus","check","nexus",1n,true)).toBe("granted");
    expect(deferred).toHaveLength(1);
    await deferred[0]();
  } finally { restore(); }
});

import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { checkWithFallback } from "../lib/server/scam-check/check-with-fallback";
import { summaryWithFallback } from "../lib/server/scam-check/summary-with-fallback";
import type { CallOutcome } from "../lib/server/scam-check/service";
import type { SummaryResult } from "../lib/server/scam-check/contracts";

for (const mode of ["denied","throw","hang","busy"] as const) test(`STOP email ignores ${mode} shared storage; ordinary send is refused`,async()=>{
  const restore=withSecret();const oldFlag=process.env.HELPER_EMAIL_ENABLED,oldKey=process.env.RESEND_API_KEY;
  process.env.HELPER_EMAIL_ENABLED="on";process.env.RESEND_API_KEY="synthetic-resend";
  resetPaidRouteBucketsForTests();resetHelperEmailCapsForTests();
  let calls=0,storeCalls=0;
  const decision=async()=>{storeCalls++;if(mode==="busy"){const {AdmissionBusyError}=await import("../lib/server/deploy-gate/admission-store");throw new AdmissionBusyError(1);}if(mode==="throw")throw Error("unavailable");if(mode==="hang")return new Promise<"denied">(()=>{});return "denied" as const;};
  const store={admit:decision,reserve:decision} as unknown as AdmissionStore;
  const deferred:Array<()=>Promise<void>>=[];
  const makeRequest=(trigger:"stop"|"summary")=>new Request("http://localhost/api/helper-email",{method:"POST",body:JSON.stringify({callId:`call-${Date.now()}-${trigger}`,trigger,demo:false,helper:{name:"Sarah",email:"delivered@resend.dev"},call:{startTime:new Date().toISOString(),verdict:"stop",reasons:[{quote:"gift cards",why:"Scam pattern."}]}})});
  const context=()=>new AdmissionContext("on",store,"helper_email","ip","token",work=>deferred.push(work));
  const fetchImpl=async()=>{calls++;return Response.json({id:"synthetic"});};
  try {
    const result=await handleHelperEmailRequest(makeRequest("stop"),"synthetic",{fetchImpl,admission:context(),log:()=>{}});
    expect(result.status).toBe(200);expect(calls).toBe(1);expect(storeCalls).toBe(0);expect(deferred).toHaveLength(1);
    const ordinary=await handleHelperEmailRequest(makeRequest("summary"),"synthetic",{fetchImpl,admission:context(),log:()=>{}});
    expect(ordinary.status).toBe(503);expect(calls).toBe(1);
  }finally{restore();if(oldFlag===undefined)delete process.env.HELPER_EMAIL_ENABLED;else process.env.HELPER_EMAIL_ENABLED=oldFlag;if(oldKey===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=oldKey;}
});

const checkOK:CallOutcome<unknown>={ok:true,raw:"",latencyMs:1,attempt:1,result:{level:"ok",notes:[],reasons:[],highlight_note_index:null}};
const summaryOK:CallOutcome<SummaryResult>={ok:true,raw:"",latencyMs:1,attempt:1,result:{title:"Call",about:[],verdict:"ok",reasons:[],todo:[]}};
for(const mode of ["denied","throw","hang"] as const)test(`valid pass check and summary continue without waiting for ${mode} Nexus accounting`,async()=>{
  const restore=withSecret();resetPaidRouteBucketsForTests();
  const deferred:Array<()=>Promise<void>>=[];let storeCalls=0;
  const store={reserve:async()=>{storeCalls++;if(mode==="throw")throw Error("unavailable");if(mode==="hang")return new Promise<"denied">(()=>{});return "denied" as const;}} as unknown as AdmissionStore;
  try {
    const check=new AdmissionContext("on",store,"check","ip","token",work=>deferred.push(work));
    const summary=new AdmissionContext("on",store,"summary","ip","token",work=>deferred.push(work));
    expect((await checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,admission:check,validPass:true,providers:{nexus:async()=>checkOK,astra:async()=>{throw Error("unexpected")}}})).ok).toBe(true);
    expect((await summaryWithFallback({text:"Synthetic",primary:"nexus",admission:summary,validPass:true,providers:{nexus:async()=>summaryOK,astra:async()=>{throw Error("unexpected")}}})).ok).toBe(true);
    expect(storeCalls).toBe(0);expect(deferred).toHaveLength(2);
    expect((await checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:2,admission:check,validPass:false,providers:{nexus:async()=>{throw Error("unexpected")},astra:async()=>{throw Error("unexpected")}}})).ok).toBe(false);
  }finally{restore();}
});

test("Astra reservation uses a distinct step and settles only confirmed token usage",async()=>{
  const restore=withSecret();resetPaidRouteBucketsForTests();
  const deferred:Array<()=>Promise<void>>=[];const operations:Array<{kind:string;operation:string;units:bigint}>=[];const settles:unknown[]=[];
  const store={reserve:async input=>{operations.push(input);return "granted";},settle:async(operation,units)=>{settles.push({operation,units});return true;}} as AdmissionStore;
  try {
    const context=new AdmissionContext("on",store,"check","ip","token",work=>deferred.push(work));
    const result=await checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,admission:context,validPass:true,providers:{nexus:async()=>({ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"}),astra:async()=>({...checkOK,usage:{inputTokens:100,outputTokens:50,reasoningTokens:0}})}});
    expect(result.ok).toBe(true);expect(operations.map(op=>op.kind)).toEqual(["check_astra"]);expect(operations[0].units).toBeGreaterThan(2_800n);
    expect(settles).toEqual([]);await deferred[0]();expect(operations.map(op=>op.kind)).toEqual(["check_astra","check"]);expect(operations[0].operation).not.toBe(operations[1].operation);expect(settles).toEqual([{operation:operations[0].operation,units:2_800n}]);
  }finally{restore();}
});

test("running-call Astra accounting uses a 500ms maximum store wait",async()=>{
  const restore=withSecret();resetPaidRouteBucketsForTests();
  const durations:number[]=[];
  const realTimer=globalThis.setTimeout;
  const store={reserve:async()=>new Promise<"granted">(()=>{})} as unknown as AdmissionStore;
  try{
    globalThis.setTimeout=((callback:()=>void,ms?:number)=>{if(typeof ms==="number")durations.push(ms);return realTimer(callback,ms);}) as typeof setTimeout;
    const context=new AdmissionContext("on",store,"check","ip","token",()=>{});
    const started=performance.now();
    const result=await checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,admission:context,validPass:true,providers:{nexus:async()=>({ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"}),astra:async()=>checkOK}});
    expect(result.ok).toBe(true);expect(durations.length).toBe(1);expect(durations[0]).toBeLessThanOrEqual(500);expect(performance.now()-started).toBeLessThan(750);
  }finally{globalThis.setTimeout=realTimer;restore();}
});

import { runCheck,runSummary,checkSystemText,summarySystemText } from "../lib/server/scam-check/service";
import { CHECK_JSON_SCHEMA,SUMMARY_JSON_SCHEMA } from "../lib/server/scam-check/contracts";

test("mode off Astra request bodies are byte-identical to main",async()=>{
 const originalMode=process.env.MCH_ADMISSION_MODE,originalKey=process.env.OPENAI_API_KEY,originalEffort=process.env.ASTRA_CHECK_EFFORT,realFetch=globalThis.fetch;
 process.env.MCH_ADMISSION_MODE="off";process.env.OPENAI_API_KEY="synthetic-key";process.env.ASTRA_CHECK_EFFORT="low";
 const bodies:string[]=[];
 globalThis.fetch=async(_url,init)=>{bodies.push(String(init?.body));return Response.json({output_text:JSON.stringify({level:"ok",notes:[],reasons:[],highlight_note_index:null})});};
 try{
   await runCheck({provider:"astra",text:"Hello",lastLevel:"ok",safetyId:"synthetic-safety"});
   await runSummary({provider:"astra",text:"Hello",safetyId:"synthetic-safety"});
   expect(bodies[0]).toBe(JSON.stringify({model:"gpt-6.3-astra",instructions:checkSystemText("en"),input:JSON.stringify({text:"Hello",last_level:"ok"}),reasoning:{effort:"low"},text:{format:{type:"json_schema",name:"scam_check",strict:true,schema:CHECK_JSON_SCHEMA}},store:false,safety_identifier:"synthetic-safety"}));
   expect(bodies[1]).toBe(JSON.stringify({model:"gpt-6.3-astra",instructions:summarySystemText("en"),input:JSON.stringify({text:"Hello"}),text:{format:{type:"json_schema",name:"call_summary",strict:true,schema:SUMMARY_JSON_SCHEMA}},store:false,safety_identifier:"synthetic-safety"}));
   process.env.MCH_ADMISSION_MODE="count";
   await runCheck({provider:"astra",text:"Hello",lastLevel:"ok"});await runSummary({provider:"astra",text:"Hello"});
   expect(JSON.parse(bodies[2]).max_output_tokens).toBeUndefined();expect(JSON.parse(bodies[3]).max_output_tokens).toBeUndefined();
   process.env.MCH_ADMISSION_MODE="on";await runCheck({provider:"astra",text:"Hello",lastLevel:"ok"});await runSummary({provider:"astra",text:"Hello"});
   expect(JSON.parse(bodies[4]).max_output_tokens).toBe(2048);expect(JSON.parse(bodies[5]).max_output_tokens).toBe(8192);
 }finally{globalThis.fetch=realFetch;for(const [key,value] of [["MCH_ADMISSION_MODE",originalMode],["OPENAI_API_KEY",originalKey],["ASTRA_CHECK_EFFORT",originalEffort]]){if(value===undefined)delete process.env[key!];else process.env[key!]=value;}}
});

import { AstraCheckPause } from "../lib/server/scam-check/astra-pause";
import { FakeAdmissionStore } from "../lib/server/deploy-gate/fake-admission-store";
import type { AdmissionPolicy } from "../lib/server/deploy-gate/admission-store";

function backupPolicy():AdmissionPolicy {
 const rate={limit:1000,windowMs:1000};
 return {rates:{check:rate,summary:rate,transcription_secret:rate,helper_email:rate,helper_invite:rate,helper_confirm:rate,helper_status:rate},hourly:{check:1000,check_astra:1000,summary:1000,summary_astra:1000,transcription_secret:1000,helper_email:1000,helper_invite:1000,helper_confirm:1000,helper_status:1000},daily:{openai:10_000_000n,astra:10_000_000n,astra_summary:10_000_000n,nexus:1000n,resend:1000n}};
}

test("100 outage checks pause after three timeouts, probe once per cooldown and recover within the hard day budget",async()=>{
 const restore=withSecret();resetPaidRouteBucketsForTests();
 let now=Date.UTC(2026,0,1), attempts=0,recovered=false;
 const policy=backupPolicy();
 const store=new FakeAdmissionStore(policy,()=>now);const pause=new AstraCheckPause();
 const run=()=>checkWithFallback({text:"Synthetic words of a running call",lastLevel:"stop",seq:1,now:()=>now,pause,validPass:true,admission:new AdmissionContext("on",store,"check","ip","token",()=>{}),providers:{nexus:async()=>({ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"}),astra:async()=>{attempts++;return recovered?{...checkOK,result:{level:"stop",notes:[],reasons:[],highlight_note_index:null},usage:{inputTokens:100,outputTokens:50,reasoningTokens:0}}:{ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"};}}});
 try{
   for(let i=0;i<100;i++){const result=await run();expect(result.ok).toBe(false);expect(result.level).toBeUndefined();}
   expect(attempts).toBe(3);
   for(const wait of [60_000,120_000,240_000,300_000]){now+=wait;expect((await run()).ok).toBe(false);}
   expect(attempts).toBe(7);now+=300_000;recovered=true;const warning=await run();expect(warning.ok).toBe(true);expect(warning.level).toBe("stop");expect(attempts).toBe(8);
   expect((await run()).ok).toBe(true);expect(attempts).toBe(9);
   // All attempted timeouts stayed reserved; the store still enforces its hard daily ceiling.
   expect(await store.reserve({operation:"a".repeat(64),kind:"check_astra",provider:"astra",units:10_000_000n})).toBe("denied");
 }finally{restore();}
});

for(const usage of [{},{input_tokens:100},{input_tokens:null,output_tokens:10},{input_tokens:10,output_tokens:null}])test(`incomplete Astra usage ${JSON.stringify(usage)} does not settle reservation`,async()=>{
 const oldKey=process.env.OPENAI_API_KEY,realFetch=globalThis.fetch;
 process.env.OPENAI_API_KEY="synthetic-key";
 globalThis.fetch=async()=>Response.json({output_text:JSON.stringify({level:"ok",notes:[],reasons:[],highlight_note_index:null}),usage});
 try{const result=await runCheck({provider:"astra",text:"Hello",lastLevel:"ok"});expect(result.ok).toBe(true);expect(result.usage).toBeUndefined();}
 finally{globalThis.fetch=realFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});

test("count observes excessive output without clipping; on rejects a capped partial answer",async()=>{
 const oldMode=process.env.MCH_ADMISSION_MODE,oldKey=process.env.OPENAI_API_KEY,realFetch=globalThis.fetch;
 process.env.OPENAI_API_KEY="synthetic-key";
 const text=JSON.stringify({level:"ok",notes:[],reasons:[],highlight_note_index:null});
 globalThis.fetch=async()=>Response.json({output_text:text,status:process.env.MCH_ADMISSION_MODE==="on"?"incomplete":"completed",incomplete_details:{reason:"max_output_tokens"},usage:{input_tokens:100,output_tokens:3000,output_tokens_details:{reasoning_tokens:100}}});
 try{
   process.env.MCH_ADMISSION_MODE="count";const counted=await runCheck({provider:"astra",text:"Hello",lastLevel:"ok"});expect(counted.ok).toBe(true);expect(counted.capExceeded).toBe(true);
   process.env.MCH_ADMISSION_MODE="on";const capped=await runCheck({provider:"astra",text:"Hello",lastLevel:"ok"});expect(capped.ok).toBe(false);expect(capped.capTruncated).toBe(true);expect(capped.error).toBe("output_cap");
 }finally{globalThis.fetch=realFetch;if(oldMode===undefined)delete process.env.MCH_ADMISSION_MODE;else process.env.MCH_ADMISSION_MODE=oldMode;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});

test("on omits Astra for checks without a running call pass; count still tries it",async()=>{
 const restore=withSecret();resetPaidRouteBucketsForTests();let attempts=0;
 const store={reserve:async()=>"granted"} as unknown as AdmissionStore;
 const providers={nexus:async()=>({ok:false,raw:"",latencyMs:1,attempt:1 as const,error:"timeout"}),astra:async()=>{attempts++;return checkOK;}};
 try{
   const on=new AdmissionContext("on",store,"check","ip","token",()=>{});expect((await checkWithFallback({text:"Hello",lastLevel:"ok",seq:1,admission:on,providers})).ok).toBe(false);expect(attempts).toBe(0);
   const count=new AdmissionContext("count",store,"check","ip","token",()=>{});expect((await checkWithFallback({text:"Hello",lastLevel:"ok",seq:2,admission:count,providers})).ok).toBe(true);expect(attempts).toBe(1);
 }finally{restore();}
});


test("10 late parallel timeouts start exactly one minute, and only a probe extends the pause",()=>{
 const pause=new AstraCheckPause();const now=1000;
 const attempts=Array.from({length:10},()=>pause.begin(now));expect(attempts.every(Boolean)).toBe(true);
 for(const attempt of attempts)pause.finish(attempt!,now,false);
 expect(pause.begin(now+59999)).toBeNull();const probe=pause.begin(now+60000);expect(probe).not.toBeNull();expect(pause.begin(now+60000)).toBeNull();
 pause.abandon(probe!);const next=pause.begin(now+60000);expect(next).not.toBeNull();
 pause.finish(next!,now+60000,false);expect(pause.begin(now+179999)).toBeNull();expect(pause.begin(now+180000)).not.toBeNull();
});

test("healthy Astra answers all 30 simultaneous backup checks, including STOP",async()=>{
 const restore=withSecret();resetPaidRouteBucketsForTests();const pause=new AstraCheckPause();let attempts=0;
 let release!:()=>void;const held=new Promise<void>(resolve=>release=resolve);
 const store=new FakeAdmissionStore(backupPolicy());
 try{
   const tasks=Array.from({length:30},(_,i)=>checkWithFallback({text:`Synthetic ${i}`,lastLevel:"ok",seq:i,validPass:true,pause,admission:new AdmissionContext("on",store,"check","ip","token",()=>{}),providers:{nexus:async()=>({ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"}),astra:async()=>{attempts++;await held;return {...checkOK,result:{level:i===29?"stop":"ok",notes:[],reasons:[],highlight_note_index:null}};}}}));
   await expect.poll(()=>attempts).toBe(30);await new Promise(resolve=>setTimeout(resolve,5000));release();const results=await Promise.all(tasks);expect(results.every(r=>r.ok)).toBe(true);expect(results[29].level).toBe("stop");
 }finally{release();restore();}
});

test("three HTTP200 cut-off answers do not pause healthy backup",async()=>{
 const restore=withSecret();resetPaidRouteBucketsForTests();const pause=new AstraCheckPause();let attempts=0;
 const store={reserve:async()=>"granted"} as unknown as AdmissionStore;
 try{
   const run=()=>checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,validPass:true,pause,admission:new AdmissionContext("on",store,"check","ip","token",()=>{}),providers:{nexus:async()=>({ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"}),astra:async()=>{attempts++;return attempts<=3?{ok:false,raw:"",latencyMs:1,attempt:1,error:"output_cap",providerAnswered:true,providerStatus:200}:checkOK;}}});
   for(let i=0;i<3;i++)expect((await run()).ok).toBe(false);expect((await run()).ok).toBe(true);expect(attempts).toBe(4);
 }finally{restore();}
});

test("Astra HTTP refusal settles zero but timeout and 5xx stay reserved",async()=>{
 const restore=withSecret();const oldKey=process.env.OPENAI_API_KEY,oldMode=process.env.MCH_ADMISSION_MODE,realFetch=globalThis.fetch;process.env.OPENAI_API_KEY="synthetic-key";process.env.MCH_ADMISSION_MODE="on";
 const settles:bigint[]=[];let status=429;
 const store={reserve:async()=>"granted",settle:async(_op:string,units:bigint)=>{settles.push(units);return true;}} as unknown as AdmissionStore;
 globalThis.fetch=async()=>{if(status===0)throw Error("network timeout");return new Response(null,{status});};
 try{
   for(const http of [429,400,500,0]){status=http;const jobs:Array<()=>Promise<void>>=[];const result=await checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,forced:"astra",validPass:true,pause:new AstraCheckPause(),admission:new AdmissionContext("on",store,"check","ip","token",work=>jobs.push(work))});expect(result.ok).toBe(false);for(const job of jobs)await job();}
   expect(settles).toEqual([0n,0n]);
 }finally{globalThis.fetch=realFetch;restore();if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;if(oldMode===undefined)delete process.env.MCH_ADMISSION_MODE;else process.env.MCH_ADMISSION_MODE=oldMode;}
});

test("a budget-denied probe does not consume the retry opportunity",async()=>{
 const restore=withSecret();resetPaidRouteBucketsForTests();const pause=new AstraCheckPause();let calls=0,denied=false,now=Date.UTC(2026,0,1);
 const store={reserve:async()=>denied?"denied":"granted"} as unknown as AdmissionStore;
 const run=()=>checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,forced:"astra",validPass:true,pause,now:()=>now,admission:new AdmissionContext("on",store,"check","ip","token",()=>{}),providers:{nexus:async()=>checkOK,astra:async()=>{calls++;return {ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"};}}});
 try{
   for(let i=0;i<3;i++)expect((await run()).ok).toBe(false);
   now+=60000;denied=true;expect((await run()).ok).toBe(false);expect(calls).toBe(3);
   denied=false;expect((await run()).ok).toBe(false);expect(calls).toBe(4);
 }finally{restore();}
});

test("an older good answer clears a pause even with a probe in flight",()=>{
 const pause=new AstraCheckPause(),now=1000;
 const oldGood=pause.begin(now)!;const failures=Array.from({length:3},()=>pause.begin(now)!);
 for(const failure of failures)pause.finish(failure,now,false);
 const probe=pause.begin(now+60000)!;expect(probe).not.toBeNull();
 pause.finish(oldGood,now+60001,true);pause.finish(probe,now+60002,false);
 expect(pause.begin(now+60002)).not.toBeNull();
});

test("HTTP200 whose body times out is unanswered, pauses after three, and never settles",async()=>{
 const restore=withSecret();resetPaidRouteBucketsForTests();
 const oldKey=process.env.OPENAI_API_KEY,oldMode=process.env.MCH_ADMISSION_MODE,realFetch=globalThis.fetch;
 process.env.OPENAI_API_KEY="synthetic-key";process.env.MCH_ADMISSION_MODE="on";
 let requests=0;const settlements:bigint[]=[];const errors:string[]=[];
 const store={reserve:async()=>"granted",settle:async(_op:string,units:bigint)=>{settlements.push(units);return true;}} as unknown as AdmissionStore;
 globalThis.fetch=async(_url,init)=>{
   requests++;const signal=init?.signal!;
   return new Response(new ReadableStream<Uint8Array>({start(controller){signal.addEventListener("abort",()=>controller.error(signal.reason),{once:true});}}),{status:200});
 };
 const pause=new AstraCheckPause();
 const run=()=>checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,forced:"astra",validPass:true,pause,admission:new AdmissionContext("on",store,"check","ip","token",work=>{void work();}),providers:{nexus:async()=>checkOK,astra:async()=>{const result=await runCheck({provider:"astra",text:"Synthetic",lastLevel:"ok",timeoutMs:20});errors.push(result.error??"");return result;}}});
 try{
   for(let i=0;i<4;i++)expect((await run()).ok).toBe(false);
   expect(requests).toBe(3);expect(errors.every(error=>error.startsWith("timeout"))).toBe(true);expect(settlements).toEqual([]);
   process.env.MCH_ADMISSION_MODE="off";const off=await runCheck({provider:"astra",text:"Synthetic",lastLevel:"ok",timeoutMs:20});expect(off.error).toMatch(/^timeout/);
 }finally{restore();globalThis.fetch=realFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;if(oldMode===undefined)delete process.env.MCH_ADMISSION_MODE;else process.env.MCH_ADMISSION_MODE=oldMode;}
});

test("session usage accounting applies the margin before rounding", async () => {
  const { speechCost, SPEECH_MINUTE } = await import("../lib/server/deploy-gate/admission-context");
  expect(speechCost(0,600_000)).toBe(14n*SPEECH_MINUTE);
  expect(speechCost(0,60_001)).toBe(2n*SPEECH_MINUTE);
  expect(speechCost(0,3_600_000)).toBe(60n*SPEECH_MINUTE);
});

test("shared admission context defers only a confirmed repeated busy settlement",async()=>{
  const {AdmissionBusyError}=await import("../lib/server/deploy-gate/admission-store");
  const restore=withSecret();
  const queue:Array<()=>Promise<void>>=[];
  const sequence:string[]=[];
  const optionsSeen:unknown[]=[];
  let attempts=0;
  const store={
    settle:async (_operation:string,_units:bigint,options:unknown)=>{
      sequence.push("settle");
      optionsSeen.push(options);
      if(++attempts===1)throw new AdmissionBusyError(2);
      return true;
    },
    reserve:async()=>{sequence.push("reserve");return "granted";},
  } as unknown as AdmissionStore;
  try {
    const context=new AdmissionContext("on",store,"transcription_secret","ip","token",work=>queue.push(work));
    context.resetWaitBudget(500);
    expect(await context.settle("operation",1n)).toBe(false);
    expect(await context.reserve("speech","transcription_secret","openai",1n)).toBe("granted");
    expect(sequence).toEqual(["settle","reserve"]);
    expect(queue).toHaveLength(1);
    await queue[0]();
    expect(sequence).toEqual(["settle","reserve","settle"]);
    expect(optionsSeen[0]).toMatchObject({background:false});
    expect(optionsSeen[1]).toMatchObject({background:true,retryLimit:0});
  } finally {restore();}
});
