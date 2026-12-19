// Server-side alarms the team can see (#21, PM decision D2).
//
// Wave B's sink is a structured log line. In production the first Nexus 429 or
// 402 (#245) also sends one Resend email to ALARM_EMAIL (set at deploy; no
// address in the repo). An alarm fires once per server process per kind.

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/alarm.ts is server-only.");
}

export type AlarmKind =
  | "nexus_429"
  // #245: a Nexus usage-cap refusal (402) is a hard billing/plan cap, not a
  // transient rate limit — its own kind so a prior 429 never swallows it.
  | "nexus_402"
  // #82: a paid route reached its hourly ceiling on this instance.
  | "breaker_check"
  // Slice 37: the Astra fallback reached its hourly ceiling on this instance.
  | "breaker_check_astra"
  | "breaker_transcription_secret"
  | "breaker_summary"
  // Slice 50: the summary's Astra calls reached their hourly ceiling.
  | "breaker_summary_astra"
  | "breaker_helper_email";

const fired = new Set<AlarmKind>();

/** Returns true if this call fired the alarm (false if it had already fired). */
export function raiseAlarm(input: { kind: AlarmKind }): boolean {
  if (fired.has(input.kind)) return false;
  fired.add(input.kind);
  console.error(JSON.stringify({ event: "ALARM", kind: input.kind, t: new Date().toISOString() }));
  return true;
}

/** Tests only: forget which alarms fired. */
export function resetAlarmsForTests(): void {
  fired.clear();
}
