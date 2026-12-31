import { fork } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { type AdmissionPolicy, type AdmissionStore, type FreeAdmission, type PaidAdmission, opaqueAdmissionKey, reserveNonUrgent, selectAdmissionStore } from "../lib/server/deploy-gate/admission-store";
import { FakeAdmissionStore } from "../lib/server/deploy-gate/fake-admission-store";

const RATE = { limit: 2, windowMs: 1000 };
const POLICY: AdmissionPolicy = {
  rates: { check: RATE, summary: RATE, transcription_secret: RATE, helper_email: RATE, helper_invite: RATE, helper_confirm: RATE, helper_status: RATE },
  hourly: { check: 3, check_astra: 3, summary: 3, summary_astra: 3, transcription_secret: 3, helper_email: 3, helper_invite: 3, helper_confirm: 3, helper_status: 3 },
  daily: { nexus: 10n, astra: 10n, astra_summary: 10n, openai: 10n, resend: 10n }
};
const key = (name: string) => createHash("sha256").update(name).digest("hex");
const paid = (name: string, units = 1n): PaidAdmission => ({operation:key(name), kind:"check", provider:"nexus", units});

async function startServer(store?: AdmissionStore) {
  const child = fork(path.join(__dirname, "fixtures/admission-legacy-server.cjs"), [], {
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: { PATH: process.env.PATH, NODE_ENV: "test", MCH_ADMISSION_MODE: store ? "shared" : "legacy" }
  });
  const port = await new Promise<number>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Server did not start")), 5000);
    child.once("message", value => { clearTimeout(timeout); resolve(Number(value)); });
    child.once("error", reject);
    child.once("exit", code => { clearTimeout(timeout); reject(new Error(`Server exited ${code}`)); });
  });
  if (store) child.on("message", async (message: {operation:string}) => {
    const decision = await store.reserve({operation:message.operation,kind:"check",provider:"nexus",units:1n});
    child.send({operation:message.operation, decision});
  });
  return { child, url: `http://127.0.0.1:${port}` };
}

async function twoServers(store?: AdmissionStore) {
  const left = await startServer(store);
  try {
    const right = await startServer(store);
    try {
      const requests = await Promise.all([left, right].flatMap(server =>
        Array.from({ length: 3 }, () => fetch(server.url))));
      return requests.map(r => r.status);
    } finally { right.child.kill(); }
  } finally { left.child.kill(); }
}

test("legacy process ceiling does not form a shared ceiling", async () => {
  // Red-first regression: a shared ceiling of three was expected, but both processes granted three.
  expect(await twoServers()).toEqual(Array(6).fill(200));
});

test("two independently started servers share one fake-store ceiling", async () => {
  const statuses = await twoServers(new FakeAdmissionStore(POLICY));
  expect(statuses.filter(status => status === 200)).toHaveLength(3);
  expect(statuses.filter(status => status === 503)).toHaveLength(3);
});

test("simultaneous operations reserve exactly once and settle only confirmed amounts", async () => {
  const store = new FakeAdmissionStore(POLICY);
  const outcomes = await Promise.all(Array.from({length:8},()=>store.reserve(paid("same",4n))));
  expect(outcomes.filter(outcome=>outcome==="granted")).toHaveLength(1);
  expect(outcomes.filter(outcome=>outcome==="duplicate")).toHaveLength(7);
  expect(await store.reserve(paid("too-expensive",7n))).toBe("denied");
  expect(await store.settle(key("same"),5n)).toBe(false);
  expect(await store.settle(key("same"),2n)).toBe(true);
  expect(await store.settle(key("same"),0n)).toBe(false);
  expect(await store.reserve(paid("now-fits",8n))).toBe("granted");
  expect(await store.reserve(paid("over",1n))).toBe("denied");
  expect(await store.reserve(paid("zero",0n))).toBe("granted");
  expect(await store.reserve(paid("hour",0n))).toBe("denied");
});

test("token and IP rolling limits apply atomically; denied requests do not spend the other bucket", async () => {
  let now = 0;
  const store = new FakeAdmissionStore(POLICY,()=>now);
  const request = (operation:string,ip:string,token:string) => store.admit({route:"check",operation:key(operation),ip:key(ip),token:key(token)});
  expect(await request("a","ip1","token1")).toBe("granted");
  expect(await request("b","ip1","token2")).toBe("granted");
  expect(await request("c","ip1","token3")).toBe("denied");
  expect(await request("d","ip2","token3")).toBe("granted");
  expect(await request("e","ip3","token3")).toBe("granted");
  expect(await request("f","ip4","token3")).toBe("denied");
  now += RATE.windowMs;
  expect(await request("g","ip1","token3")).toBe("granted");
  expect(await request("a","ip1","token1")).toBe("duplicate");
});

test("hour and day roll independently; fallback provider budget is independent", async () => {
  let now = Date.UTC(2026,0,1,23);
  const store = new FakeAdmissionStore(POLICY,()=>now);
  expect(await store.reserve(paid("a",10n))).toBe("granted");
  expect(await store.reserve(paid("b",1n))).toBe("denied");
  expect(await store.reserve({...paid("fallback",10n),kind:"check_astra",provider:"astra"})).toBe("granted");
  now += 3600000;
  expect(await store.reserve(paid("next-day",10n))).toBe("granted");
  expect(await store.reserve(paid("a",10n))).toBe("duplicate");
  expect(await store.reserve({...paid("wrong"),provider:"resend"})).toBe("denied");
});

test("disabled configuration never uses store; enabled requires private daily policy; STOP bypasses a hung store", async () => {
  const store = new FakeAdmissionStore(POLICY);
  expect(selectAdmissionStore(false,undefined,undefined)).toBeUndefined();
  expect(()=>selectAdmissionStore(true,undefined,store)).toThrow();
  expect(()=>selectAdmissionStore(true,{...POLICY,daily:{} as AdmissionPolicy["daily"]},store)).toThrow();
  expect(selectAdmissionStore(true,POLICY,store)).toBe(store);
  let attempts=0;
  const hung: AdmissionStore = {policy:store.policy,admit:store.admit.bind(store),settle:store.settle.bind(store),reserve:()=>{attempts++;return new Promise(()=>{});}};
  expect(await reserveNonUrgent(hung,{...paid("stop"),kind:"helper_email",provider:"resend"},"stop",20)).toBe("granted");
  expect(attempts).toBe(0);
  expect(await reserveNonUrgent(hung,paid("not-stop"),"stop",20)).toBe("denied");
  expect(attempts).toBe(0);
  expect(await reserveNonUrgent(hung,paid("ordinary"),"ordinary",20)).toBe("unavailable");
  expect(attempts).toBe(1);
});

test("opaque keys use distinct purposes; unknown and late reservations cannot authorize retry", async () => {
  const a = opaqueAdmissionKey("synthetic-secret", "ip", "synthetic-identity");
  expect(a).toMatch(/^[0-9a-f]{64}$/);
  expect(a).not.toBe(opaqueAdmissionKey("synthetic-secret", "token", "synthetic-identity"));
  expect(a).not.toBe(opaqueAdmissionKey("other-secret", "ip", "synthetic-identity"));
  const store = new FakeAdmissionStore(POLICY);
  const delayed: AdmissionStore = {policy:store.policy,admit:store.admit.bind(store),settle:store.settle.bind(store),
    reserve:async request=>{await store.reserve(request); return new Promise(()=>{});}};
  expect(await reserveNonUrgent(delayed,paid("ambiguous"),"ordinary",10)).toBe("unavailable");
  expect(await store.reserve(paid("ambiguous"))).toBe("duplicate");
});

test("malformed runtime free route and key deny", async () => {
  const store = new FakeAdmissionStore(POLICY);
  const input = {operation:key("op"),ip:key("ip"),token:key("token"),route:"check"} as FreeAdmission;
  expect(await store.admit({...input,route:"toString"} as unknown as FreeAdmission)).toBe("denied");
  expect(await store.admit({...input,ip:{toString:()=>key("ip")}} as unknown as FreeAdmission)).toBe("denied");
});

test("selecting a store cannot validate an unrelated narrower policy", async () => {
  const loose = {...POLICY,daily:{...POLICY.daily,nexus:100n}};
  expect(()=>selectAdmissionStore(true,POLICY,new FakeAdmissionStore(loose))).toThrow("Admission policy mismatch");
});


test("summary Astra budget is independent of the running-call backup budget",async()=>{
 const store=new FakeAdmissionStore(POLICY);
 expect(await store.reserve({operation:key("check-astra"),kind:"check_astra",provider:"astra",units:10n})).toBe("granted");
 expect(await store.reserve({operation:key("summary-astra"),kind:"summary_astra",provider:"astra_summary",units:10n})).toBe("granted");
 expect(await store.reserve({operation:key("wrong-summary"),kind:"summary_astra",provider:"astra",units:0n})).toBe("denied");
});

test("session usage accounting records confirmed additional usage once",async()=>{
  const store=new FakeAdmissionStore({...POLICY,daily:{...POLICY.daily,openai:10n}});
  const operation=key("session");
  const request={operation,kind:"transcription_secret" as const,provider:"openai" as const,units:10n};
  expect(await store.reserve(request)).toBe("granted");
  expect(await store.settle(operation,31n)).toBe(false);
  const settlements = await Promise.all(Array.from({length:8},()=>store.settle(operation,30n)));
  expect(settlements.filter(Boolean)).toHaveLength(1);
  expect(await store.settle(operation,0n)).toBe(false);
  expect(await store.reserve({...request,operation:key("another"),units:1n})).toBe("denied");
});
