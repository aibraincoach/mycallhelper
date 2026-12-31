// Server-only alarm observations; no alarm email, provider call or response wait.
import { after } from "next/server";
import { alarmOperations, createAlarmRecorder, type AlarmKind, type AlarmOperation, type AlarmProvider, type AlarmStore } from "./alarm-recorder";
export type { AlarmKind, AlarmOperation } from "./alarm-recorder";

if (typeof window !== "undefined") throw new Error("Alarm recorder is server-only.");

const fired = new Map<AlarmKind, string>();
let pending = Promise.resolve();
let recorder: ReturnType<typeof createAlarmRecorder> | undefined;
let schedule = (job: () => Promise<void>) => after(job);

function defer(job: () => Promise<void>, kind: string, at: number) {
  try {
    schedule(async () => {
      const run = pending.then(job);
      pending = run.catch(() => {});
      try { await run; }
      catch { console.error(JSON.stringify({ event: "ALARM_STORAGE", kind, t: new Date(at).toISOString() })); }
    });
  } catch {
    // No request scope: the structured alarm log still records the event.
  }
}

export function raiseAlarm(input: { kind: AlarmKind; operation?: AlarmOperation; at?: number; logOnly?: boolean }): boolean {
  const at = input.at ?? Date.now();
  const day = new Date(at).toISOString().slice(0, 10);
  const first = fired.get(input.kind) !== day;
  if (first) {
    fired.set(input.kind, day);
    console.error(JSON.stringify({ event: "ALARM", kind: input.kind, t: new Date(at).toISOString() }));
  }
  const current = recorder;
  const operation = input.operation ?? alarmOperations[input.kind][0];
  if (!input.logOnly && current) {
    defer(() => current.alarm(input.kind, operation, at), input.kind, at);
  }
  return first;
}

export function alarmRecordingEnabled(): boolean { return recorder !== undefined; }

export function recordAlarmSuccess(operation: AlarmOperation, provider: AlarmProvider, at = Date.now()): void {
  const current = recorder;
  if (current) defer(() => current.success(operation, provider, at), operation, at);
}

// Step A: only the fake can install a store, and never on a deployment.
export function installAlarmStoreForTests(store: AlarmStore, enqueue: (job: () => Promise<void>) => void): void {
  if (process.env.VERCEL_ENV || process.env.VERCEL) throw new Error("Fake alarm storage is local only.");
  recorder = createAlarmRecorder(store);
  schedule = enqueue;
}
export function resetAlarmsForTests(): void {
  fired.clear();
  pending = Promise.resolve();
  recorder = undefined;
  schedule = job => after(job);
}
