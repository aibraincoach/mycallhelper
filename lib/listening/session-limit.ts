// Slice 37 Part B (B1, B2): a listening session ends itself, as a pure rule fed the clock and
// the hearing line (lib/listening/hearing.ts). The browser enforces it: the server only hands out
// a secret and never sees the session (B4 finding: slices/37-spend-ceilings/review/FINDINGS-B4.md).
//
//   "max"    — 45 minutes after the session started (B1)
//   "quiet"  — the hearing line has said "I can't hear the call" without a break for 10 minutes (B2)
//   "closed" — the session closed by itself (PM decision: e.g. OpenAI's own 60-minute cap); shown
//              as stopped, never a hang. Not a rule here: lib/transcription/session.ts reports it.

import type { Hearing } from "@/lib/listening/hearing";

export const MAX_LISTEN_MS = 45 * 60_000;
export const QUIET_STOP_MS = 10 * 60_000;
/** B2 is switchable (PM decision 04:18Z: kept). false = only the 45 minutes apply. */
export const QUIET_STOP_ON = true;

export type SessionEnd = "max" | "quiet" | "closed";

/** B3, the PLAN's words verbatim (the designer signs them at merge). */
export const STOPPED_TITLE = "I've stopped listening";
export const START_AGAIN = "Start again";
const MAX_TEXT =
  "I listen for 45 minutes at a time. Press Start again to keep going. If you're not sure about this call, hang up and call back on a number you trust.";
const QUIET_TEXT = "I couldn't hear a call for 10 minutes. Press Start again when you're on a call.";
/**
 * "closed" has no words of its own in the PLAN; it shows the 45-minute card's words (reported
 * to the PM for the designer).
 */
export const STOPPED_TEXT: Record<SessionEnd, string> = { max: MAX_TEXT, quiet: QUIET_TEXT, closed: MAX_TEXT };

export function createSessionLimit(startMs: number, options: { maxMs?: number; quietMs?: number; quietStop?: boolean } = {}) {
  const maxMs = options.maxMs ?? MAX_LISTEN_MS;
  const quietMs = options.quietMs ?? QUIET_STOP_MS;
  const quietStop = options.quietStop ?? QUIET_STOP_ON;
  let quietSince: number | null = null;
  let ended: Exclude<SessionEnd, "closed"> | null = null;
  return {
    /** Feed the hearing line's state now; returns why the session must end, or null. Once ended, stays ended. */
    step(hearing: Hearing, nowMs: number): Exclude<SessionEnd, "closed"> | null {
      if (ended) return ended;
      if (hearing === "quiet") quietSince ??= nowMs;
      else quietSince = null;
      if (nowMs - startMs >= maxMs) ended = "max";
      else if (quietStop && quietSince !== null && nowMs - quietSince >= quietMs) ended = "quiet";
      return ended;
    },
  };
}
