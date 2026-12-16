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

export type Hearing = "hearing" | "quiet";

export function createHearingMonitor(
  startMs: number,
  options: { quietAfterMs?: number; threshold?: number; pinHearing?: boolean } = {},
) {
  const quietAfter = options.quietAfterMs ?? QUIET_AFTER_MS;
  const threshold = options.threshold ?? SILENCE_RMS;
  let lastSound = startMs;
  return {
    /** Feed one level reading; returns the hearing line's state now. */
    step(rms: number, nowMs: number): Hearing {
      if (options.pinHearing) return "hearing";
      if (rms >= threshold) lastSound = nowMs;
      return nowMs - lastSound >= quietAfter ? "quiet" : "hearing";
    },
  };
}
