// The hearing line (packet §4.4), as a pure rule fed audio levels.
//
//   "I can hear the call."  — sound in the last 10 seconds
//   "I can't hear the call. Turn up your phone's speaker or move the phone
//    closer."  — no sound for 10 seconds; shown in amber
//
// "Sound" uses the same threshold as the commit policy, so the two agree on
// what silence is.

import { SILENCE_RMS } from "@/lib/transcription/commit-policy";

export const QUIET_AFTER_MS = 10_000;

export const HEARING_COPY = {
  hearing: "I can hear the call.",
  quiet: "I can't hear the call. Turn up your phone's speaker or move the phone closer.",
} as const;

/**
 * Slice 57 (issue 178), the designer's words: in calm, while quiet, the status card says this
 * instead of "No warning signs". Phones use the same short heading.
 */
const QUIET_FIX = "Turn up your phone's speaker or move the phone closer.";
const QUIET_WHY = "I can't check for warning signs until I can hear it.";
export const QUIET_CARD = {
  title: "I can't hear the call",
  /**
   * The two sentences apart, so the fit (lib/listening/fit.ts) can let the second ("why") go
   * and keep the first, the action ("Turn up..."); the whole text goes only as a last resort.
   */
  fix: QUIET_FIX,
  why: QUIET_WHY,
  text: `${QUIET_FIX} ${QUIET_WHY}`,
} as const;

export type Hearing = "hearing" | "quiet";

export function createHearingMonitor(
  startMs: number,
  options: { quietAfterMs?: number; threshold?: number; pinHearing?: boolean; initial?: Hearing } = {},
) {
  const quietAfter = options.quietAfterMs ?? QUIET_AFTER_MS;
  const threshold = options.threshold ?? SILENCE_RMS;
  // Issue 197: a monitor made for a reconnect starts from the state the screen shows. Seeded
  // "quiet", it stays quiet until sound comes in (never a flash of "I can hear the call" in a
  // silent room); the first sound then reports "hearing" as a change.
  let lastSound = options.initial === "quiet" ? startMs - quietAfter : startMs;
  let last: Hearing = options.initial ?? "hearing";
  const step = (rms: number, nowMs: number): Hearing => {
    if (options.pinHearing) return "hearing";
    if (rms >= threshold) lastSound = nowMs;
    return nowMs - lastSound >= quietAfter ? "quiet" : "hearing";
  };
  return {
    /** Feed one level reading; returns the hearing line's state now. */
    step,
    /** Feed one level reading; returns the new state only when it differs from the last one. */
    change(rms: number, nowMs: number): Hearing | null {
      const now = step(rms, nowMs);
      if (now === last) return null;
      last = now;
      return now;
    },
  };
}
