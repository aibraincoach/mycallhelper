import http from "node:http";
import { MCH_TEST_BASE } from "./test-server";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { hear, installFakeCall, routeFakeCall, waitConnected, setConnection } from "./73-real-path";
import { sampleReply, SAMPLE_LINES, settledCallPress } from "./listening-script";

test.use({ allowedConsoleErrors: [/Failed to load resource|Failed to fetch|net::ERR_/] });

async function open(page: import("@playwright/test").Page, base = APP) {
  await page.goto(base+"allow-microphone");
  await waitForHydration(page);
  await page.getByTestId("allow-continue").click();
  await waitConnected(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible();
}

test("Stop ends the microphone immediately and closes the RTC within two seconds of a hung end request", async ({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,sampleReply);
  let endSeen=false;
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/api/transcription/end",async route=>{
    endSeen=true;
    await pending;
    await route.fulfill({json:{ok:true}}).catch(()=>{});
  });
  try {
    await open(page);
    await page.getByTestId("stop-listening").click();
    await expect.poll(()=>page.evaluate(()=>(window as any).__fake.tracks.every((track:MediaStreamTrack)=>track.readyState==="ended")),{timeout:1000}).toBe(true);
    await expect.poll(()=>endSeen,{timeout:5000}).toBe(true);
    await expect.poll(()=>page.evaluate(()=>(window as any).__fake.pcs.every((pc:any)=>pc.closed)),{timeout:2500,intervals:[50,100,100]}).toBe(true);
  } finally { release(); }
});

test("I hung up sends the pass of the established warning session once", async ({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,sampleReply);
  await page.route("**/api/transcription/start",route=>route.fulfill({json:{sdp:"v=0 fake-answer",pass:"hangup-pass"}}));
  const ends:unknown[]=[];
  await page.route("**/api/transcription/end",route=>{
    ends.push(route.request().postDataJSON());
    return route.fulfill({json:{ok:true}});
  });
  await open(page);
  for(const line of SAMPLE_LINES) await hear(page,line);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await settledCallPress(page.getByTestId("i-hung-up"));
  await expect.poll(()=>ends,{timeout:10000}).toEqual([{pass:"hangup-pass"}]);
  await expect.poll(()=>page.evaluate(()=>(window as any).__fake.tracks.every((track:MediaStreamTrack)=>track.readyState==="ended"))).toBe(true);
});

/** A real same-origin HTTP receiver proves the keepalive reached the server
 * on document exit. Browser interception can disappear along with the page.
 */
async function endReceiver(page: import("@playwright/test").Page, ends: unknown[], holdFirst?: Promise<void>) {
  await page.unroute("**/api/transcription/end");
  await page.context().unroute("**/api/transcription/end");
  const upstream = new URL(MCH_TEST_BASE);
  const server = http.createServer((req,res)=>{
    if(req.url==="/api/transcription/end" && req.method==="POST"){
      let body="";
      req.on("data",chunk=>{body+=chunk;});
      req.on("end",async()=>{
        ends.push(JSON.parse(body));
        if(ends.length===1 && holdFirst) await holdFirst;
        res.writeHead(200,{"Content-Type":"application/json"});res.end('{"ok":true}');
      });
      return;
    }
    const proxy=http.request({hostname:upstream.hostname,port:upstream.port,path:req.url,method:req.method,headers:req.headers},response=>{
      res.writeHead(response.statusCode??502,response.headers);response.pipe(res);
    });
    proxy.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});
    req.pipe(proxy);
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address() as import("node:net").AddressInfo;
  return {base:`http://127.0.0.1:${address.port}/`,close:()=>{server.closeAllConnections();server.close();}};
}

test("leaving the document sends the signed pass with keepalive",async({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,sampleReply);
  await page.route("**/api/transcription/start",route=>route.fulfill({json:{sdp:"v=0 fake-answer",pass:"exit-pass"}}));
  const ends:unknown[]=[];
  const receiver=await endReceiver(page,ends);
  try {
    await open(page,receiver.base);
    await page.goto(receiver.base+"my-calls");
    await expect.poll(()=>ends).toEqual([{pass:"exit-pass"}]);
  } finally { receiver.close(); }
});

test("reload ends the old pass, passes it to the next start when end is unconfirmed, and preserves the new pass",async({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,sampleReply);
  const starts:any[]=[];
  const ends:unknown[]=[];
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/api/transcription/start",route=>{
    starts.push(route.request().postDataJSON());
    return route.fulfill({json:{sdp:"v=0 fake-answer",pass:`reload-pass-${starts.length}`}});
  });
  const receiver=await endReceiver(page,ends,pending);
  try {
    await open(page,receiver.base);
    await page.reload();
    await expect.poll(()=>ends).toContainEqual({pass:"reload-pass-1"});
    await expect.poll(()=>starts.length,{timeout:20000}).toBe(2);
    expect(starts[1].previousPass).toBe("reload-pass-1");
    await waitConnected(page);
    release();
    await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem("mch.transcriptionPass"))).toBe("reload-pass-2");
    await page.getByTestId("stop-listening").click();
    await expect.poll(()=>ends).toContainEqual({pass:"reload-pass-2"});
  } finally { release();receiver.close(); }
});

test("an allocated call whose browser SDP application fails is ended",async({page})=>{
  await installFakeCall(page);
  await page.addInitScript(()=>{
    RTCPeerConnection.prototype.setRemoteDescription=async()=>{throw new Error("synthetic set answer failure")};
  });
  await routeFakeCall(page,sampleReply);
  await page.route("**/api/transcription/start",route=>route.fulfill({json:{sdp:"v=0 fake-answer",pass:"failed-pass"}}));
  const ends:unknown[]=[];
  await page.route("**/api/transcription/end",route=>{
    ends.push(route.request().postDataJSON());
    return route.fulfill({json:{ok:true}});
  });
  await page.goto(APP+"allow-microphone");
  await waitForHydration(page);
  await page.getByTestId("allow-continue").click();
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible();
  await expect.poll(()=>ends).toEqual([{pass:"failed-pass"}]);
  await expect.poll(()=>page.evaluate(()=>(window as any).__fake.pcs.every((pc:any)=>pc.closed))).toBe(true);
});

for (const old of ["expired", "wrong-signature", "garbage"]) test(`unusable ${old} previous pass permits first press`, async ({page}) => {
  await installFakeCall(page);
  await routeFakeCall(page,sampleReply);
  await page.addInitScript(value=>{sessionStorage.setItem("mch.transcriptionPass",value);sessionStorage.setItem("mch.transcriptionEndedPass",value);},old);
  let starts=0;
  await page.route("**/api/transcription/start",async route=>{
    starts++;
    // Execute the real route contract using its unit-test result (no upstream network).
    const {previousPass}=route.request().postDataJSON();
    expect(previousPass).toBe(old);
    await route.fulfill({json:{sdp:"v=0 fake-answer",pass:"new-pass"}});
  });
  await open(page);
  expect(starts).toBe(1);
  expect(await page.evaluate(()=>sessionStorage.getItem("mch.transcriptionPass"))).toBe("new-pass");
});

test("a copied active pass cannot hang up the original tab's live call",async({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,sampleReply);
  await page.addInitScript(()=>sessionStorage.setItem("mch.transcriptionPass","copied-active-pass"));
  await page.route("**/api/transcription/start",async route=>{
    expect(route.request().postDataJSON().previousPass).toBeUndefined();
    await route.fulfill({json:{sdp:"v=0 fake-answer",pass:"new-tab-pass"}});
  });
  await open(page);
});

test("call pass reaches the check and the saved call's summary even after confirmed end",async({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,sampleReply);
  const pass="synthetic-call-admission-pass";
  await page.route("**/api/transcription/start",route=>route.fulfill({json:{sdp:"v=0 fake-answer",pass}}));
  const checks:string[]=[];const summaries:string[]=[];
  await page.route("**/api/check",route=>{checks.push(route.request().headers()["x-mch-call-pass"]??"");return route.fallback();});
  await page.route("**/api/summary",route=>{summaries.push(route.request().headers()["x-mch-call-pass"]??"");return route.fulfill({json:{ok:true,title:"Synthetic result",about:[],verdict:"ok",reasons:[],todo:[]}});});
  await open(page);
  await hear(page,SAMPLE_LINES[0]);
  await expect.poll(()=>checks).toContain(pass);
  await settledCallPress(page.getByTestId("stop-listening"));
  await expect.poll(()=>summaries,{timeout:20000}).toEqual([pass]);
});


test("reconnect sends the remembered call pass separately from the old hangup pass",async({page})=>{
  await installFakeCall(page);await routeFakeCall(page,sampleReply);
  const headers:string[]=[];let starts=0;
  await page.route("**/api/transcription/start",route=>{headers.push(route.request().headers()["x-mch-call-pass"]??"");return route.fulfill({json:{sdp:"v=0 fake-answer",pass:`reconnect-pass-${++starts}`}});});
  await open(page);await setConnection(page,"failed");await expect(page.getByTestId("problem-d")).toBeVisible();
  await settledCallPress(page.getByTestId("listening-try-again"));await waitConnected(page,2);
  expect(headers).toEqual(["","reconnect-pass-1"]);
});
