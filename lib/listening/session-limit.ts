// Slice 37 Part B (B1, B2): a listening session ends itself, as a pure rule fed the clock and
// the hearing line (lib/listening/hearing.ts). The browser enforces it: the server only hands out
// a secret and never sees the session (B4 finding: slices/37-spend-ceilings/review/FINDINGS-B4.md).
//
//   "max"   — 45 minutes after the session started (B1)
//   "quiet" — the hearing line has said "I can't hear the call" without a break for 10 minutes (B2)
//
// DRAFT: B2 is the PM's to keep or strike; B3 (what the person sees) waits for slice 31.

import type { Hearing } from "@/lib/listening/hearing";

export const MAX_LISTEN_MS = 45 * 60_000;
export const QUIET_STOP_MS = 10 * 60_000;

export type SessionEnd = "max" | "quiet";

export function createSessionLimit(startMs: number, options: { maxMs?: number; quietMs?: number; quietStop?: boolean } = {}) {
  const maxMs = options.maxMs ?? MAX_LISTEN_MS;
  const quietMs = options.quietMs ?? QUIET_STOP_MS;
  const quietStop = options.quietStop ?? true;
  let quietSince: number | null = null;
  let ended: SessionEnd | null = null;
  return {
    /** Feed the hearing line's state now; returns why the session must end, or null. Once ended, stays ended. */
    step(hearing: Hearing, nowMs: number): SessionEnd | null {
      if (ended) return ended;
      if (hearing === "quiet") quietSince ??= nowMs;
      else quietSince = null;
      if (nowMs - startMs >= maxMs) ended = "max";
      else if (quietStop && quietSince !== null && nowMs - quietSince >= quietMs) ended = "quiet";
      return ended;
    },
  };
}
