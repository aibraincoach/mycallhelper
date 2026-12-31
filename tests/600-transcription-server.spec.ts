import { expect, test } from "./fixtures";
import { POST as start } from "../app/api/transcription/start/route";
import { POST as end } from "../app/api/transcription/end/route";
import { mintCallPass, verifyCallPass } from "../lib/server/transcription-call";
import { mintSessionToken } from "../lib/server/deploy-gate/session-token";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

const SECRET = "synthetic-session-signing-key";
const PROVIDER_KEY = "synthetic-provider-key";
const CALL_ID = "rtc_synthetic";
function request(path: string, body: unknown, token?: string, signal?: AbortSignal) {
  return new Request(`${MCH_TEST_BASE}/api/transcription/${path}`, {
    method: "POST", headers: { host:MCH_TEST_HOST_HEADER,origin:MCH_TEST_BASE,"content-type":"application/json",...(token?{"x-mch-session":token}:{}) },
    body:JSON.stringify(body),signal,
  });
}

async function keyless<T>(fn: (token: string) => Promise<T>): Promise<T> {
  const oldKey=process.env.OPENAI_API_KEY, oldSecret=process.env.SESSION_SECRET, realFetch=globalThis.fetch;
  process.env.OPENAI_API_KEY=PROVIDER_KEY;
  process.env.SESSION_SECRET=SECRET;
  resetPaidRouteBucketsForTests();
  try { return await fn(mintSessionToken().token); }
  finally {
    globalThis.fetch=realFetch;
    if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;
    if(oldSecret===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=oldSecret;
    resetPaidRouteBucketsForTests();
  }
}

test("server opens exactly one transcription with the ephemeral secret, returns only answer and signed pass, and hangs up", async ()=>{
  await keyless(async token=>{
    const seen:string[]=[];
    globalThis.fetch=async (url,init)=>{
      const address=String(url);seen.push(address);
      const headers=new Headers(init?.headers);
      if(address.endsWith("/client_secrets")){
        expect(headers.get("Authorization")).toBe("Bearer "+PROVIDER_KEY);
        expect(JSON.parse(String(init?.body))).toMatchObject({session:{type:"transcription",audio:{input:{transcription:{model:"gpt-live-transcribe",languages:["fr"]}}}}});
        return Response.json({value:"synthetic-ephemeral",expires_at:0});
      }
      if(address.endsWith("/calls")){
        expect(headers.get("Authorization")).toBe("Bearer synthetic-ephemeral");
        expect(init?.body).toBe("v=0 synthetic-offer");
        return new Response("v=0 synthetic-answer",{status:201,headers:{Location:"/v1/realtime/calls/"+CALL_ID}});
      }
      expect(address.endsWith("/"+CALL_ID+"/hangup")).toBe(true);
      expect(headers.get("Authorization")).toBe("Bearer "+PROVIDER_KEY);
      return new Response(null,{status:200});
    };
    const res=await start(request("start",{sdp:"v=0 synthetic-offer",lang:"fr"},token));
    expect(res.status).toBe(200);
    const body=await res.json();
    expect(Object.keys(body).sort()).toEqual(["pass","sdp"]);
    expect(body.sdp).toBe("v=0 synthetic-answer");
    expect(JSON.stringify(body)).not.toContain("synthetic-ephemeral");
    expect(JSON.stringify(body)).not.toContain(PROVIDER_KEY);
    expect(verifyCallPass(body.pass)).toMatchObject({callId:CALL_ID});
    expect(seen.map(url=>url.split("/").at(-1))).toEqual(["client_secrets","calls"]);
    const closed=await end(request("end",{pass:body.pass}));
    expect(closed.status).toBe(200);
    expect(seen.map(url=>url.split("/").at(-1))).toEqual(["client_secrets","calls","hangup"]);
  });
});

for(const failure of ["invalid SDP","client departed"] as const) test(`a created session is hung up on ${failure}`,async()=>{
  await keyless(async token=>{
    const controller=new AbortController();
    const seen:string[]=[];
    globalThis.fetch=async url=>{
      const address=String(url); seen.push(address);
      if(address.endsWith("client_secrets"))return Response.json({value:"synthetic-ephemeral",expires_at:0});
      if(address.endsWith("/calls")){
        if(failure==="client departed")controller.abort();
        return new Response(failure==="invalid SDP"?"invalid":"v=0 answer",{status:201,headers:{Location:"/v1/realtime/calls/"+CALL_ID}});
      }
      expect(address.endsWith("/"+CALL_ID+"/hangup")).toBe(true);
      return new Response(null,{status:200});
    };
    expect((await start(request("start",{sdp:"v=0 offer"},token,controller.signal))).status).toBe(502);
    expect(seen.map(url=>url.split("/").at(-1))).toEqual(["client_secrets","calls","hangup"]);
  });
});

test("an old pass is ended before a reconnect creates another session; tampered or expired passes never reach provider",async()=>{
  await keyless(async token=>{
    const seen:string[]=[];
    globalThis.fetch=async url=>{
      const address=String(url);seen.push(address);
      if(address.endsWith("client_secrets"))return Response.json({value:"synthetic-ephemeral",expires_at:0});
      if(address.endsWith("/calls"))return new Response("v=0 answer",{status:201,headers:{Location:"/v1/realtime/calls/rtc_new"}});
      return new Response(null,{status:200});
    };
    const old=mintCallPass(CALL_ID);
    const expired=mintCallPass(CALL_ID,Date.now()-3600000);
    for(const pass of [expired, old.slice(0,-1)+(old.endsWith("a")?"b":"a")]){
      expect((await end(request("end",{pass}))).status).toBe(400);
      expect((await start(request("start",{sdp:"v=0 offer",previousPass:pass},token))).status).toBe(400);
    }
    expect(seen).toEqual([]);
    const res=await start(request("start",{sdp:"v=0 offer",previousPass:old},token));
    expect(res.status).toBe(200);
    expect(seen.map(url=>url.split("/").at(-1))).toEqual(["hangup","client_secrets","calls"]);
    expect(verifyCallPass((await res.json()).pass)).toMatchObject({callId:"rtc_new"});
  });
});

test("end refuses a forged origin and keeps failed hangup distinct from confirmed end", async()=>{
  await keyless(async()=>{
    const pass=mintCallPass(CALL_ID);
    let calls=0,status=404;
    globalThis.fetch=async()=>{calls++;return new Response(null,{status});};
    const forged=new Request(`${MCH_TEST_BASE}/api/transcription/end`,{method:"POST",headers:{origin:"https://invalid.example",host:MCH_TEST_HOST_HEADER},body:JSON.stringify({pass})});
    expect((await end(forged)).status).toBe(403);
    expect(calls).toBe(0);
    expect((await end(request("end",{pass}))).status).toBe(404);
    status=500;
    expect((await end(request("end",{pass}))).status).toBe(502);
    expect(calls).toBe(2);
  });
});
