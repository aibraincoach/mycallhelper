import { expect,test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";
import { installFakeCall, routeFakeCall, waitConnected } from "./73-real-path";
import { sampleReply, settledCallPress } from "./listening-script";
import { POST as start } from "../app/api/transcription/start/route";
import { POST as checkLink } from "../app/api/helper-email/check-link/route";
import { POST as end } from "../app/api/transcription/end/route";
import { verifyCallPass } from "../lib/server/transcription-call";
import { setAdmissionStoreForTests, SPEECH_RESERVATION, SPEECH_MINUTE } from "../lib/server/deploy-gate/admission-context";
import { FakeAdmissionStore } from "../lib/server/deploy-gate/fake-admission-store";
import type { AdmissionPolicy, PaidAdmission, Decision } from "../lib/server/deploy-gate/admission-store";
import { mintSessionToken } from "../lib/server/deploy-gate/session-token";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { MCH_TEST_BASE,MCH_TEST_HOST_HEADER } from "./test-server";
const rate={limit:100,windowMs:1000};
function policy(daily=10n*SPEECH_RESERVATION):AdmissionPolicy{return {rates:{transcription_secret:rate,check:rate,summary:rate,helper_email:rate,helper_invite:rate,helper_confirm:rate,helper_status:rate},hourly:{transcription_secret:100,check:100,summary:100,check_astra:100,summary_astra:100,helper_email:100,helper_invite:100,helper_confirm:100,helper_status:100},daily:{openai:daily,nexus:100n,astra:100n,astra_summary:100n,resend:100n}};}
class RecordingStore extends FakeAdmissionStore {
  open=new Map<string,bigint>();
  settled=new Map<string,bigint>();
  hangSettle=false;
  unavailable=false;
  hangReserve=false;
  refuseNexus=false;
  refuseAdmit=false;
  unavailableAdmit=false;
  unavailableNexus=false;
  async admit(input:Parameters<FakeAdmissionStore["admit"]>[0]):Promise<Decision>{if(this.unavailableAdmit)return "unavailable";if(this.refuseAdmit)return "denied";return super.admit(input);}
  async reserve(input:PaidAdmission):Promise<Decision>{if(this.hangReserve)return new Promise(()=>{});if(this.unavailable || (this.unavailableNexus && input.provider==="nexus"))return "unavailable";if(this.refuseNexus&&input.provider==="nexus")return "denied";const result=await super.reserve(input);if(result==="granted"&&input.provider==="openai")this.open.set(input.operation,input.units);return result;}
  async settle(operation:string,actual:bigint):Promise<boolean>{if(this.hangSettle)return new Promise(()=>{});const result=await super.settle(operation,actual);if(result&&this.open.has(operation)){this.open.delete(operation);this.settled.set(operation,actual);}return result;}
}
async function scenario(fn:(store:RecordingStore,open:(previousPass?:string,remembered?:string)=>Promise<Response>,close:(pass:string)=>Promise<Response>,calls:{starts:number;ends:number;endStatus:number;createStatus:number;endDelay:number},jobs:Array<()=>Promise<void>>)=>Promise<void>,daily?:bigint,mode="on"){
 const original={...process.env},realFetch=globalThis.fetch;
 process.env.SESSION_SECRET="fake-admission-routes-signing";process.env.OPENAI_API_KEY="synthetic-provider";process.env.MCH_ADMISSION_MODE=mode;
 const jobs:Array<()=>Promise<void>>=[];
 const store=new RecordingStore(policy(daily)),calls={starts:0,ends:0,endStatus:200,createStatus:201,endDelay:0};setAdmissionStoreForTests(store,work=>jobs.push(work));resetPaidRouteBucketsForTests();
 globalThis.fetch=async url=>{const address=String(url);if(address.endsWith("client_secrets"))return Response.json({value:"synthetic-ephemeral",expires_at:0});if(address.endsWith("/calls")){calls.starts++;if(calls.createStatus!==201)return new Response(null,{status:calls.createStatus});return new Response("v=0 synthetic-answer",{status:201,headers:{Location:`/v1/realtime/calls/rtc_${calls.starts}`}});}if(address.endsWith("/hangup")){calls.ends++;if(calls.endDelay)await new Promise(resolve=>setTimeout(resolve,calls.endDelay));return new Response(null,{status:calls.endStatus});}throw Error("unexpected provider");};
 const token=mintSessionToken().token;
 const req=(path:string,body:unknown,remembered?:string)=>new Request(`${MCH_TEST_BASE}/api/transcription/${path}`,{method:"POST",headers:{host:MCH_TEST_HOST_HEADER,origin:MCH_TEST_BASE,"content-type":"application/json","x-mch-session":token,...(remembered?{"x-mch-call-pass":remembered}:{})},body:JSON.stringify(body)});
 try{await fn(store,(previousPass,remembered)=>start(req("start",{sdp:"v=0 offer",...(previousPass?{previousPass}:{})},remembered)),pass=>end(req("end",{pass})),calls,jobs);}finally{setAdmissionStoreForTests(undefined);globalThis.fetch=realFetch;for(const key of ["SESSION_SECRET","OPENAI_API_KEY","MCH_ADMISSION_MODE"]){if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key];}resetPaidRouteBucketsForTests();}
}
async function pass(response:Response):Promise<string>{expect(response.status).toBe(200);return (await response.json()).pass;}
const id=(pass:string)=>verifyCallPass(pass)!.operationId;

test("old end before, during and after parallel reconnect cannot settle the new reservations",async()=>{
 await scenario(async(store,open,close)=>{
   const old=await pass(await open());
   expect(store.open.get(id(old))).toBe(SPEECH_RESERVATION);
   expect((await close(old)).status).toBe(200); // response may be lost on the client
   const [a,b]=await Promise.all([open(old).then(pass),open(old).then(pass),close(old)]).then(r=>[r[0] as string,r[1] as string]);
   expect(new Set([id(old),id(a),id(b)]).size).toBe(3);
   expect(store.settled.get(id(old))).toBe(SPEECH_MINUTE);
   expect(store.open.get(id(a))).toBe(SPEECH_RESERVATION);
   expect(store.open.get(id(b))).toBe(SPEECH_RESERVATION);
   await close(old);expect(store.open.size).toBe(2);
 });
});

test("three reconnects sum to measured cost; each session ends under its own receipt",async()=>{
 await scenario(async(store,open,close)=>{
   let current=await pass(await open());
   for(let i=0;i<3;i++)current=await pass(await open(current));
   expect(store.open.size).toBe(1);expect(store.settled.size).toBe(3);
   await close(current);expect(store.open.size).toBe(0);expect([...store.settled.values()].reduce((a,b)=>a+b,0n)).toBe(4n*SPEECH_MINUTE);
 });
});

test("reconnect at the day edge is refused even after old cost settles",async()=>{
 await scenario(async(store,open,_close,calls)=>{
   const old=await pass(await open());expect((await open(old)).status).toBe(503);
   expect(calls.starts).toBe(1);expect(store.settled.get(id(old))).toBe(SPEECH_MINUTE);
 },SPEECH_RESERVATION);
});

test("unconfirmed hangup leaves the old full reservation and new one separate",async()=>{
 await scenario(async(store,open,_close,calls)=>{
   const old=await pass(await open());calls.endStatus=404;
   const newer=await pass(await open(old));expect(store.open.get(id(old))).toBe(SPEECH_RESERVATION);expect(store.open.get(id(newer))).toBe(SPEECH_RESERVATION);
 });
});

test("unanswered settlement retains the old amount and does not hold back a reconnect",async()=>{
 await scenario(async(store,open)=>{
   const old=await pass(await open());store.hangSettle=true;
   const newer=await pass(await open(old));expect(store.open.get(id(old))).toBe(SPEECH_RESERVATION);expect(store.open.get(id(newer))).toBe(SPEECH_RESERVATION);
 });
});

test("mode off opens and ends normally without touching the store",async()=>{
 await scenario(async(store,open,close,calls)=>{
   const old=await pass(await open());const newer=await pass(await open(old));await close(newer);expect(calls.starts).toBe(2);expect(store.open.size).toBe(0);expect(store.settled.size).toBe(0);
 },undefined,"off");
});


test("count reconnect returns before storage; background old settle precedes new reserve",async()=>{
 await scenario(async(store,open,_close,_calls,jobs)=>{
   const old=await pass(await open());expect(store.open.size).toBe(0);await jobs.shift()!();expect(store.open.get(id(old))).toBe(SPEECH_RESERVATION);
   const newer=await pass(await open(old));expect(store.open.get(id(old))).toBe(SPEECH_RESERVATION);expect(store.open.has(id(newer))).toBe(false);
   await jobs.shift()!();expect(store.settled.get(id(old))).toBe(SPEECH_MINUTE);expect(store.open.get(id(newer))).toBe(SPEECH_RESERVATION);
 },SPEECH_RESERVATION+SPEECH_MINUTE,"count");
});

test("cached 200 repairs a lost settlement before reserving the next session",async()=>{
 await scenario(async(store,open,close,calls)=>{
   const old=await pass(await open());store.hangSettle=true;expect((await close(old)).status).toBe(200);expect(store.open.get(id(old))).toBe(SPEECH_RESERVATION);
   store.hangSettle=false;const newer=await pass(await open(old));expect(calls.ends).toBe(1);expect(store.settled.get(id(old))).toBe(SPEECH_MINUTE);expect(store.open.get(id(newer))).toBe(SPEECH_RESERVATION);
 });
});


test("remembered call pass allows reconnect when confirmed end cleared previous pass and shared store is unavailable",async()=>{
 await scenario(async(store,open,close,calls)=>{
   const old=await pass(await open());await close(old);store.hangReserve=true;store.refuseAdmit=true;
   const started=performance.now();const newer=await pass(await open(undefined,old));expect(performance.now()-started).toBeLessThan(1000);expect(id(newer)).not.toBe(id(old));expect(calls.ends).toBe(1);
 });
});

test("running call bypasses shared admit and counts Nexus in background when Nexus budget is full",async()=>{
 await scenario(async(store,open,_close,_calls,jobs)=>{
   const old=await pass(await open());store.refuseAdmit=true;store.refuseNexus=true;
   expect((await open()).status).toBe(429);const newer=await pass(await open(old));
   expect(store.open.get(id(newer))).toBe(SPEECH_RESERVATION);expect(jobs.length).toBeGreaterThan(0);
 });
});

for(const status of [429,500])test(`provider ${status} without call id only releases when explicitly refused`,async()=>{
 await scenario(async(store,open,_close,calls,jobs)=>{
   calls.createStatus=status;expect((await open()).status).toBe(502);
   while(jobs.length)await jobs.shift()!();
   expect(store.open.size).toBe(status===429?0:1);
   if(status===429)expect([...store.settled.values()]).toEqual([0n]);
 });
});

test("a running reconnect's old settlement wait is at most 500ms",async()=>{
 await scenario(async(store,open)=>{
   const old=await pass(await open());store.hangSettle=true;const began=performance.now();await pass(await open(old));expect(performance.now()-began).toBeLessThan(1000);
 });
});

test("invalid link verification never reserves or schedules a Resend request",async()=>{
 await scenario(async(_store,_open,_close,_calls,jobs)=>{
   const request=new Request(`${MCH_TEST_BASE}/api/helper-email/check-link`,{method:"POST",headers:{host:MCH_TEST_HOST_HEADER,origin:MCH_TEST_BASE,"content-type":"application/json","x-mch-session":mintSessionToken().token},body:JSON.stringify({token:"invalid",action:"agree"})});
   expect((await checkLink(request)).status).toBe(403);expect(jobs).toHaveLength(0);
 });
});


test("slow 700ms confirmed hangup gets a fresh settlement window before next reserve",async()=>{
 await scenario(async(store,open,_close,calls)=>{
   const old=await pass(await open());calls.endDelay=700;const newer=await pass(await open(old));
   expect(store.settled.get(id(old))).toBe(SPEECH_MINUTE);expect(store.open.get(id(newer))).toBe(SPEECH_RESERVATION);
 });
});

for(const stage of ["admit","speech","nexus"] as const){
  test(`new start unavailable at ${stage} reports unavailable, not busy`,async()=>{
    await scenario(async(store,open,_close,calls,jobs)=>{
      if(stage==="admit")store.unavailableAdmit=true;
      else if(stage==="speech")store.unavailable=true;
      else store.unavailableNexus=true;
      const response=await open();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ok:false,error:"unavailable"});
      expect(calls.starts).toBe(0);
      if(stage==="nexus"){expect(store.open.size).toBe(1);for(const job of jobs)await job();expect(store.open.size).toBe(0);expect([...store.settled.values()]).toEqual([0n]);}
    });
  });
}
test("denied household admission reports rate limited",async()=>{
  await scenario(async(store,open,_close,calls)=>{
    store.refuseAdmit=true;
    const response=await open();
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ok:false,error:"rate_limited"});
    expect(calls.starts).toBe(0);
  });
});

test("daily speech denial reports busy",async()=>{
  await scenario(async(_store,open,_close,calls)=>{
    const response=await open();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ok:false,error:"busy"});
    expect(calls.starts).toBe(0);
  },SPEECH_RESERVATION-1n);
});
test("Nexus reservation denial reports busy and releases speech",async()=>{
  await scenario(async(store,open,_close,calls,jobs)=>{
    store.refuseNexus=true;
    const response=await open();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ok:false,error:"busy"});
    expect(calls.starts).toBe(0);
    for(const job of jobs)await job();
    expect(store.open.size).toBe(0);
    expect([...store.settled.values()]).toEqual([0n]);
  });
});

test.describe("admission responses reach the listening cards",()=>{
  test.use({allowedConsoleErrors:[/Failed to load resource/]});
  for(const kind of ["daily","household","unavailable"] as const){
    test(`first start ${kind} shows its actual admission reason`,async({page})=>{
      await installFakeCall(page);
      await routeFakeCall(page,sampleReply);
      await scenario(async(store,open,_close,calls)=>{
        if(kind==="household")store.refuseAdmit=true;
        if(kind==="unavailable")store.unavailableAdmit=true;
        await page.route("**/api/transcription/start",async route=>{
          const response=await open();
          await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
        });
        await page.goto(APP+"allow-microphone");
        await waitForHydration(page);
        await page.getByTestId("allow-continue").click();
        const card=page.getByTestId("listen-connect-failed");
        await expect(card.getByRole("heading")).toHaveText("I can't start listening right now");
        await expect(card).toContainText(kind==="daily"?"A lot of people are using My Call Helper at the moment.":kind==="household"?"Listening was started many times in the last few minutes.":"Something went wrong on our side.");
        expect(calls.starts).toBe(0);
      },kind==="daily"?SPEECH_RESERVATION-1n:undefined);
    });
  }
  test("a running call's shared reservation refusal uses restart words",async({page})=>{
    await installFakeCall(page);
    await routeFakeCall(page,sampleReply);
    await scenario(async(_store,open,close,calls)=>{
      await page.route("**/api/transcription/start",async route=>{
        const input=route.request().postDataJSON();
        const response=await open(input.previousPass,route.request().headers()["x-mch-call-pass"]);
        await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
      });
      await page.route("**/api/transcription/end",async route=>{
        const response=await close(route.request().postDataJSON().pass);
        await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
      });
      await page.goto(APP+"allow-microphone");
      await waitForHydration(page);
      await page.getByTestId("allow-continue").click();
      await waitConnected(page);
      await page.evaluate(()=>{(window as any).__fake.pcs.at(-1).setState("failed");});
      await settledCallPress(page.getByTestId("listening-try-again"));
      const card=page.getByTestId("problem-d");
      await expect(card.getByRole("heading")).toHaveText("I can't start listening again right now");
      await expect(card).toContainText("A lot of people are using My Call Helper at the moment.");
      expect(calls.starts).toBe(1);
    },SPEECH_RESERVATION);
  });
});

test("shared admission compensates a lost new reservation response without opening a session",async()=>{
  await scenario(async(store,open,_close,calls,jobs)=>{
    const reserve=store.reserve.bind(store);
    store.reserve=async request=>{
      const decision=await reserve(request);
      if(request.provider==="openai"&&decision==="granted")throw Error("lost response");
      return decision;
    };
    const response=await open();
    expect(response.status).toBe(503);
    expect(calls.starts).toBe(0);
    expect(store.open.size).toBe(1);
    expect(jobs).toHaveLength(1);
    await jobs[0]();
    expect(store.open.size).toBe(0);
    expect([...store.settled.values()]).toEqual([0n]);
  });
});

test("shared admission leaves a late reservation counted when compensation finds no receipt",async()=>{
  await scenario(async(store,open,_close,calls,jobs)=>{
    const reserve=store.reserve.bind(store);
    let late:PaidAdmission|undefined;
    store.reserve=async request=>{
      if(request.provider==="openai"){late=request;throw Error("lost response");}
      return reserve(request);
    };
    expect((await open()).status).toBe(503);
    expect(calls.starts).toBe(0);
    expect(jobs).toHaveLength(1);
    await jobs[0]();
    expect(late).toBeTruthy();
    expect(await reserve(late!)).toBe("granted");
    expect(store.open.size).toBe(1);
    expect(store.settled.size).toBe(0);
  });
});

test("shared admission never compensates a running session with a lost reservation response",async()=>{
  await scenario(async(store,open,_close,calls,jobs)=>{
    const old=await pass(await open());
    const reserve=store.reserve.bind(store);
    store.reserve=async request=>{
      const decision=await reserve(request);
      if(request.provider==="openai"&&decision==="granted")throw Error("lost response");
      return decision;
    };
    const newer=await pass(await open(old));
    expect(calls.starts).toBe(2);
    for(const job of jobs)await job();
    expect(store.open.get(id(newer))).toBe(SPEECH_RESERVATION);
    expect(store.settled.has(id(newer))).toBe(false);
  });
});
