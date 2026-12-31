import { expect, test } from "@playwright/test";
import { createUsageCounter } from "../lib/server/session-usage/counter";
import { watchSession, type SessionSocket } from "../lib/server/session-usage/watcher";

const completed = (id: string, seconds: unknown) => ({
  type: "conversation.item.input_audio_transcription.completed",
  item_id: id,
  usage: { type: "duration", seconds },
});

test("session usage measurement counts each item once without rounding", () => {
  const counter = createUsageCounter();
  counter.record(completed("b", 1.25));
  counter.record(completed("a", 0.125));
  counter.record(completed("b", 1.25));
  expect(counter.totalSeconds).toBe(1.375);
  expect(counter.unknown).toBe(0);
});

test("session usage measurement records unknown usage without guessing", () => {
  const counter = createUsageCounter();
  for (const [index,usage] of [undefined,{type:"tokens",seconds:2},{type:"duration",seconds:-1},{type:"duration",seconds:NaN},{type:"duration",seconds:"2"}].entries()) {
    counter.record({...completed(String(index),0),usage});
  }
  counter.record({type:"conversation.item.input_audio_transcription.delta",delta:"sample"});
  expect(counter.totalSeconds).toBe(0);
  expect(counter.unknown).toBe(5);
});

class FakeSocket extends EventTarget implements SessionSocket {
  sent: string[] = [];
  closed = false;
  send(message: string) { this.sent.push(message); }
  close() { this.closed = true; }
  event(value: unknown) { this.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(value)})); }
  open() { this.dispatchEvent(new Event("open")); }
}

test("session usage measurement closes on connection failure", async () => {
  const socket = new FakeSocket();
  let hangs = 0;
  const result = watchSession({callId:"test",until:Date.now()+1000,connect:()=>socket,hangup:async()=>{hangs++;return 200;},probeCommit:false});
  socket.dispatchEvent(new Event("error"));
  expect((await result).connected).toBe(false);
  expect(hangs).toBe(1);
  expect(socket.closed).toBe(true);
});

test("session usage measurement receives final events and excludes message contents", async () => {
  const socket = new FakeSocket();
  let hangs = 0;
  const result = watchSession({callId:"test",until:Date.now()+30,connect:()=>socket,hangup:async()=>{
    hangs++;
    socket.event({...completed("private-item",1.5),transcript:"private marked sentence"});
    socket.dispatchEvent(new Event("close"));
    return 200;
  },probeCommit:false});
  socket.open();
  socket.event({type:"conversation.item.input_audio_transcription.delta",delta:"private marked sentence"});
  const answer = await result;
  expect(answer.connected).toBe(true);
  expect(answer.totalSeconds).toBe(1.5);
  expect(hangs).toBe(1);
  expect(socket.closed).toBe(true);
  expect(JSON.stringify(answer)).not.toContain("private");
  expect(socket.sent).toEqual([]);
});

import { createHash } from "node:crypto";
import { checkPermit, setPermitForTests } from "../lib/server/session-usage/permit";
import { handleMeasurement } from "../lib/server/session-usage/route-handler";
import { mintCallPass } from "../lib/server/transcription-call";

const testPermit = "a".repeat(64);
const testHash = createHash("sha256").update(testPermit).digest("hex");
function measureRequest(permit: string | undefined, pass: string, signal?: AbortSignal) {
  return new Request("http://localhost/api/transcription/measure", {
    method:"POST",headers:{host:"localhost",origin:"http://localhost",...(permit ? {"x-mch-measure":permit} : {})},
    body:JSON.stringify({pass}),signal,
  });
}

test("session usage measurement permit is closed by default and checks exact expiry", () => {
  expect(checkPermit(testPermit,0)).toBe(false);
  const restore = setPermitForTests(testHash,100);
  try {
    expect(checkPermit(testPermit,99)).toBe(true);
    expect(checkPermit(testPermit,100)).toBe(false);
    expect(checkPermit("b".repeat(64),0)).toBe(false);
    expect(checkPermit(testPermit.slice(1),0)).toBe(false);
  } finally {restore();}
});

test("session usage measurement rejects invalid permits before reading the request", async () => {
  const restore = setPermitForTests(testHash,Date.now()+60000);
  let reads = 0;
  let watches = 0;
  try {
    for (const permit of [undefined,"wrong","b".repeat(64)]) {
      const req = measureRequest(permit,"invalid");
      Object.defineProperty(req,"body",{get(){reads++;throw Error("body read");}});
      const result = await handleMeasurement(req,async()=>{watches++;throw Error("unexpected watch");});
      expect(result.status).toBe(404);
      expect(await result.text()).toBe("");
    }
    expect(reads).toBe(0);
    expect(watches).toBe(0);
  } finally {restore();}
});

test("session usage measurement accepts one concurrent request after pass validation", async () => {
  const restore = setPermitForTests(testHash,Date.now()+60000);
  const secret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET="test-session-secret";
  let watches = 0;
  const watch = async () => {
    watches++;
    return {connected:true,reason:"closed",nodeMajor:24,totalSeconds:1,unknown:0,probeSent:false,hangupStatus:200,sinceStartMs:1,events:[],extraEvents:0};
  };
  try {
    for (const pass of ["damaged",mintCallPass("test",Date.now(),"foreign-secret"),mintCallPass("test",Date.now()-21000)]) {
      expect((await handleMeasurement(measureRequest(testPermit,pass),watch)).status).toBe(400);
    }
    const pass=mintCallPass("test");
    const results=await Promise.all([handleMeasurement(measureRequest(testPermit,pass),watch),handleMeasurement(measureRequest(testPermit,pass),watch)]);
    expect(results.map(r=>r.status).sort()).toEqual([200,404]);
    expect(watches).toBe(1);
    const answer=await results.find(r=>r.status===200)!.text();
    expect(answer).not.toContain(testPermit);
    expect(answer).not.toContain(pass);
  } finally {
    restore();
    if(secret===undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET=secret;
  }
});

function fakeClock() {
  let now = 0;
  let nextId = 0;
  const jobs = new Map<number,{at:number;callback:()=>void}>();
  const schedule = ((callback:()=>void, delay=0) => {
    jobs.set(++nextId,{at:now+delay,callback});
    return nextId;
  }) as unknown as typeof setTimeout;
  const cancel = ((id:number) => {jobs.delete(id);}) as unknown as typeof clearTimeout;
  const advance = async (delta:number) => {
    const target=now+delta;
    for (;;) {
      const next=[...jobs.entries()].sort((a,b)=>a[1].at-b[1].at)[0];
      if(!next || next[1].at>target) break;
      now=next[1].at;
      jobs.delete(next[0]);
      next[1].callback();
      await Promise.resolve();
    }
    now=target;
    await Promise.resolve();
  };
  return {now:()=>now,schedule,cancel,advance,jobs};
}

for(const probeCommit of [true,false]) {
  test(`session usage measurement probe option ${probeCommit}`, async()=>{
    const clock=fakeClock();
    const socket=new FakeSocket();
    let hangs=0;
    const answer=watchSession({callId:"test",until:55000,connect:()=>socket,
      hangup:async()=>{hangs++;return 200;},probeCommit,...clock});
    socket.open();
    for(let i=0;i<6;i++){
      socket.event({type:"input_audio_buffer.committed",item_id:String(i)});
      await clock.advance(1000);
    }
    await clock.advance(6999);
    expect(socket.sent).toEqual([]);
    await clock.advance(1);
    expect(socket.sent).toEqual(probeCommit?['{"type":"input_audio_buffer.commit"}']:[]);
    if(probeCommit){
      socket.event({type:"input_audio_buffer.committed",item_id:"probe"});
      socket.event(completed("probe",2.5));
      await clock.advance(3000);
    }else{
      await clock.advance(42000);
      await clock.advance(3000);
    }
    const result=await answer;
    expect(result.probeSent).toBe(probeCommit);
    expect(hangs).toBe(1);
    expect(socket.closed).toBe(true);
    expect(clock.jobs.size).toBe(0);
  });
}

for(const fault of ["never_open","close","invalid_event"] as const){
  test(`session usage measurement ends on ${fault}`,async()=>{
    const clock=fakeClock();
    const socket=new FakeSocket();
    let hangs=0;
    const answer=watchSession({callId:"test",until:55000,connect:()=>socket,hangup:async()=>{hangs++;return 200;},probeCommit:true,...clock});
    if(fault==="never_open") await clock.advance(5000);
    else {
      socket.open();
      if(fault==="close")socket.dispatchEvent(new Event("close"));
      else socket.dispatchEvent(new MessageEvent("message",{data:"broken JSON"}));
      await clock.advance(3000);
    }
    const result=await answer;
    expect(result.reason).toBe(fault==="never_open"?"connect_timeout":fault==="close"?"closed":"invalid_event");
    expect(hangs).toBe(1);
    expect(socket.closed).toBe(true);
    expect(clock.jobs.size).toBe(0);
  });
}

test("session usage measurement stops at deadline even while events continue",async()=>{
  const clock=fakeClock();
  const socket=new FakeSocket();
  let hangs=0;
  const answer=watchSession({callId:"test",until:10000,connect:()=>socket,hangup:async()=>{hangs++;return 200;},probeCommit:false,...clock});
  socket.open();
  for(let i=0;i<410;i++) socket.event({type:"session.updated"});
  await clock.advance(10000);
  expect(hangs).toBe(1);
  socket.event(completed("final",0.125));
  await clock.advance(3000);
  socket.event(completed("late",20));
  const result=await answer;
  expect(result.totalSeconds).toBe(0.125);
  expect(result.events).toHaveLength(400);
  expect(result.extraEvents).toBe(11);
  expect(result.reason).toBe("timeout");
  expect(clock.jobs.size).toBe(0);
});

test("session usage measurement completes independently of a departing requester",async()=>{
  const restore=setPermitForTests(testHash,Date.now()+60000);
  const secret=process.env.SESSION_SECRET;
  process.env.SESSION_SECRET="test-session-secret";
  const controller=new AbortController();
  const socket=new FakeSocket();
  const clock=fakeClock();
  let hangs=0;
  try{
    const pass=mintCallPass("private-call-id");
    const response=handleMeasurement(measureRequest(testPermit,pass,controller.signal),async options=>{
      expect(options.signal).toBeUndefined();
      expect(options.until).toBeLessThanOrEqual(Date.now()+55000);
      const result=watchSession({...options,until:1000,connect:()=>socket,hangup:async()=>{hangs++;return 200;},...clock});
      socket.open();
      controller.abort();
      socket.event({...completed("private-item-id",0.25),transcript:"private marked sentence"});
      await clock.advance(1000);
      await clock.advance(3000);
      return result;
    });
    const answer=await response;
    expect(answer.status).toBe(200);
    expect(hangs).toBe(1);
    const raw=await answer.text();
    for(const forbidden of ["private-call-id","private-item-id","private marked sentence",testPermit,pass])expect(raw).not.toContain(forbidden);
    expect(JSON.parse(raw).totalSeconds).toBe(0.25);
  }finally{
    restore();
    if(secret===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=secret;
  }
});

test("session usage measurement exposes only a safe error code",async()=>{
  const clock=fakeClock();
  const socket=new FakeSocket();
  const answer=watchSession({callId:"test",until:1000,connect:()=>socket,hangup:async()=>200,probeCommit:false,...clock});
  socket.open();
  for(const code of ["invalid_request_error","Private Code","CAPITAL","x".repeat(81)]){
    socket.event({type:"error",error:{code,message:"private words",param:"private param",event_id:"private event"}});
  }
  await clock.advance(4000);
  const result=await answer;
  expect(result.events.map(event=>event.code)).toEqual(["invalid_request_error",undefined,undefined,undefined]);
  expect(JSON.stringify(result)).not.toContain("private");
});
