// When an active call may be resumed after a reload (issue 148, slice 42).
//
// A reload mid-call resumes the same call (sessionStorage "mch.activeCall").
// A call nobody has touched for a while is over, however its tab survived:
// resume only if something was heard or noted in the last RESUME_IDLE_MS.
// Records written before lastActiveAt existed fall back to their start time,
// with the longest a listening session can run (slice 37B).

import { MAX_LISTEN_MS } from "./session-limit";

/** Resume an active call only if it was last active this recently. */
export const RESUME_IDLE_MS = 10 * 60 * 1000;
/** Fallback for records without lastActiveAt: the longest a listening session runs (one constant, slice 37B). */
export { MAX_LISTEN_MS };

export function canResumeCall(call: { startTime: string; lastActiveAt?: string }, now: number): boolean {
  const last = call.lastActiveAt ? Date.parse(call.lastActiveAt) : NaN;
  if (Number.isFinite(last)) return now - last < RESUME_IDLE_MS;
  const start = Date.parse(call.startTime);
  return Number.isFinite(start) && now - start < MAX_LISTEN_MS;
}
