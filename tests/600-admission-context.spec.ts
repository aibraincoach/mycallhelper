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

for (const mode of ["denied","throw","hang"] as const) test(`STOP email ignores ${mode} shared storage; ordinary send is refused`,async()=>{
  const restore=withSecret();const oldFlag=process.env.HELPER_EMAIL_ENABLED,oldKey=process.env.RESEND_API_KEY;
  process.env.HELPER_EMAIL_ENABLED="on";process.env.RESEND_API_KEY="synthetic-resend";
  resetPaidRouteBucketsForTests();resetHelperEmailCapsForTests();
  let calls=0,storeCalls=0;
  const decision=async()=>{storeCalls++;if(mode==="throw")throw Error("unavailable");if(mode==="hang")return new Promise<"denied">(()=>{});return "denied" as const;};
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
    const result=await checkWithFallback({text:"Synthetic",lastLevel:"ok",seq:1,admission:context,providers:{nexus:async()=>({ok:false,raw:"",latencyMs:1,attempt:1,error:"timeout"}),astra:async()=>({...checkOK,usage:{inputTokens:100,outputTokens:50,reasoningTokens:0}})}});
    expect(result.ok).toBe(true);expect(operations.map(op=>op.kind)).toEqual(["check","check_astra"]);expect(operations[1].units).toBeGreaterThan(2_800n);expect(operations[0].operation).not.toBe(operations[1].operation);
    expect(settles).toEqual([]);await deferred[0]();expect(settles).toEqual([{operation:operations[1].operation,units:2_800n}]);
  }finally{restore();}
});
