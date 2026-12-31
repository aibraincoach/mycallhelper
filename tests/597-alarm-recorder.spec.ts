import { test, expect } from "@playwright/test";
import { createAlarmRecorder, alarmRows, type AlarmStore, type AlarmRecord } from "../lib/server/scam-check/alarm-recorder";

function fakeStore() {
  const records = new Map<string, { version: number; record: AlarmRecord }>();
  let writes = 0;
  let started: number | null = null;
  const store: AlarmStore = {
    async readStart() { return started; },
    async createStart(at) { if (started !== null) return false; started = at; return true; },
    async read(key) { return records.get(key) ?? null; },
    async compareAndSet(key, version, record) {
      if ((records.get(key)?.version ?? null) !== version) return false;
      records.set(key, { version: (version ?? 0) + 1, record });
      writes++;
      return true;
    },
    async list() { return [...records.values()].map(entry => entry.record); },
  };
  return { store, records, writes: () => writes };
}

test("597 separate operations, matching providers, newer failures and no ordinary success writes", async () => {
  const { store, writes } = fakeStore();
  const recorder = createAlarmRecorder(store);
  const t = Date.UTC(2026, 11, 31);
  await recorder.success("check", "nexus", t);
  expect(writes()).toBe(0);
  await recorder.alarm("nexus_429", "check", t);
  await recorder.alarm("nexus_429", "summary", t + 1);
  await recorder.success("check", "astra", t + 2);
  let rows = alarmRows(await store.list(), t + 2);
  expect(rows.find(row => row.operation === "check")?.state).toBe("backup");
  expect(rows.find(row => row.operation === "summary")?.state).toBe("unknown");
  await recorder.success("check", "nexus", t + 3);
  rows = alarmRows(await store.list(), t + 3);
  expect(rows.find(row => row.operation === "check")?.state).toBe("works");
  const count = writes();
  await recorder.success("check", "nexus", t + 4);
  expect(writes()).toBe(count);
  await recorder.alarm("nexus_429", "check", t + 5);
  expect(alarmRows(await store.list(), t + 5).find(row => row.operation === "check")?.state).toBe("unknown");
});

test("597 fixed fields and capped count, ignored old evidence and expiry", async () => {
  const { store } = fakeStore();
  const recorder = createAlarmRecorder(store);
  const t = Date.UTC(2026, 11, 31);
  await recorder.alarm("breaker_check_astra", "check", t);
  await recorder.success("check", "nexus", t + 1);
  expect(alarmRows(await store.list(), t + 1)[0].state).toBe("unknown");
  await recorder.success("check", "astra", t - 1);
  expect(alarmRows(await store.list(), t + 1)[0].state).toBe("unknown");
  await recorder.success("check", "astra", t + 2);
  expect(alarmRows(await store.list(), t + 2)[0].state).toBe("works");
  expect(Object.keys((await store.list())[0]).sort()).toEqual(["backupAt", "count", "firstAt", "kind", "lastAt", "operation", "successAt"].sort());
  expect(alarmRows(await store.list(), t + 31 * 86400000)).toEqual([]);
});

test("597 all kinds require their actual operation and valid provider", async () => {
  const { alarmOperations } = await import("../lib/server/scam-check/alarm-recorder");
  const { store } = fakeStore();
  const recorder = createAlarmRecorder(store);
  const t = Date.UTC(2026, 11, 31, 12);
  for (const [kind, operations] of Object.entries(alarmOperations)) {
    for (const operation of operations) await recorder.alarm(kind as keyof typeof alarmOperations, operation, t);
  }
  expect(alarmRows(await store.list(), t)).toHaveLength(15);
  await recorder.success("helper_email_stop", "resend", t + 1);
  await recorder.success("helper_link", "local", t + 2);
  await recorder.success("check", "nexus", t + 3);
  const rows = alarmRows(await store.list(), t + 3);
  expect(rows.find(row => row.operation === "helper_email_stop")?.state).toBe("works");
  expect(rows.find(row => row.operation === "helper_email_summary")?.state).toBe("unknown");
  expect(rows.find(row => row.operation === "helper_link")?.state).toBe("works");
  expect(rows.find(row => row.operation === "helper_status")?.state).toBe("unknown");
  expect(rows.find(row => row.kind === "breaker_check_astra")?.state).toBe("unknown");
  expect(rows.find(row => row.kind === "breaker_check")?.state).toBe("works");
});

test("597 recurrence across UTC midnight, concurrent CAS, caps and bounded fields", async () => {
  const { store, records } = fakeStore();
  const first = createAlarmRecorder(store);
  const second = createAlarmRecorder(store);
  const t = Date.UTC(2026, 11, 30, 23, 59, 59);
  await Promise.all([first.alarm("nexus_402", "check", t), second.alarm("nexus_402", "check", t + 1)]);
  await first.success("check", "nexus", t + 2);
  await second.alarm("nexus_402", "check", t + 2000);
  const rows = alarmRows(await store.list(), t + 2000);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ firstAt: t, lastAt: t + 2000, count: 3, state: "unknown" });
  const entry = [...records.values()][0];
  entry.record.count = 999;
  (entry.record as AlarmRecord & { privateText?: string }).privateText = "secret";
  const capped = alarmRows(await store.list(), t + 2000);
  expect(capped[0].count).toBe(999);
  expect(JSON.stringify(capped)).not.toContain("secret");
});

test("597 alarm I/O is only scheduled after response, no normal writes and safe absent/failed store", async () => {
  const { installAlarmStoreForTests, resetAlarmsForTests, raiseAlarm, recordAlarmSuccess } = await import("../lib/server/scam-check/alarm");
  const { store, writes } = fakeStore();
  const jobs: Array<() => Promise<void>> = [];
  resetAlarmsForTests();
  try {
    installAlarmStoreForTests(store, job => jobs.push(job));
    const t = Date.UTC(2026, 11, 31);
    raiseAlarm({ kind: "nexus_402", operation: "check", at: t });
    recordAlarmSuccess("check", "astra", t + 1);
    expect(writes()).toBe(0);
    await Promise.all(jobs.splice(0).map(job => job()));
    expect(alarmRows(await store.list(), t + 1)[0].state).toBe("backup");
    recordAlarmSuccess("check", "nexus", t + 2);
    await Promise.all(jobs.splice(0).map(job => job()));
    expect(alarmRows(await store.list(), t + 2)[0].state).toBe("works");
    const count = writes();
    recordAlarmSuccess("check", "nexus", t + 3);
    await Promise.all(jobs.splice(0).map(job => job()));
    expect(writes()).toBe(count);
  } finally { resetAlarmsForTests(); }
});

test("597 recording start object is created once and access checks precede every store read", async () => {
  const { readAlarmPanel } = await import("../lib/server/scam-check/alarm-panel-read");
  const { store } = fakeStore();
  const recorder = createAlarmRecorder(store);
  const t = Date.UTC(2026, 11, 30);
  expect(await recorder.start(t)).toBe(t);
  expect(await recorder.start(t + 1000)).toBe(t);
  let reads = 0;
  const originalList = store.list;
  store.list = async () => { reads++; return originalList(); };
  const env = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "ops-alarms", VERCEL_BRANCH_URL: "test-ops.vercel.app" };
  expect(await readAlarmPanel(store, { env: { ...env, VERCEL_ENV: "production" }, now: t + 1 })).toBeNull();
  expect(await readAlarmPanel(store, { env, fetcher: async () => new Response(null, { status: 204 }), now: t + 1 })).toBeNull();
  expect(reads).toBe(0);
  const fetcher: typeof fetch = async input => new Response(null, { status: 302, headers: { location: "https://vercel.com/sso-api?url=" + encodeURIComponent(String(input)) } });
  expect(await readAlarmPanel(store, { env, fetcher, now: t + 1000 })).toEqual({ ok: true, rows: [], startedAt: t, updatedAt: t + 1000 });
  expect(reads).toBe(1);
  store.list = async () => { throw new Error("unavailable"); };
  expect(await readAlarmPanel(store, { env, fetcher, now: t + 2000 })).toEqual({ ok: false });
});
