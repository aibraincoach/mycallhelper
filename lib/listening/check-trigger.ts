// When to send the running text to the in-call check (#21, slice 07 wave B,
// PM option C: STOP never waits for a commit).
//
// Pure: inputs are the current text, the text last sent, the time, the level
// and whether a request is in flight; returns "send" or "skip". The screen
// owns the timers and the request.
//
// Rules (PM decision 23:34Z):
//   - at most once per MIN_CHECK_INTERVAL_MS (2.5 s) while new speech arrives;
//   - immediately on each completed transcript line;
//   - skip when there is no new text since the last request;
//   - stop checking once the level is STOP, unless the shown STOP reason still
//     has no quote and this call is a finished line (quote-fill, at most 3);
//   - at most one request in flight. If new text arrives during a request, the
//     next call after the reply sends ONE request with the latest text (the
//     interval still applies, so a slow stream of deltas cannot queue up
//     requests).

export const MIN_CHECK_INTERVAL_MS = 2500;

export type Level = "ok" | "careful" | "stop";

export type TriggerInput = {
  /** The running text now: completed turns plus the in-progress turn. */
  text: string;
  /** The text included in the last request sent, or null if none sent yet. */
  lastSentText: string | null;
  /** When the last request was sent (ms), or null. */
  lastSentAt: number | null;
  /** A request is in flight: nothing is sent until its reply arrives. */
  inFlight: boolean;
  /** The current effective level. */
  level: Level;
  /** True when this call is caused by a completed transcript line. */
  completedLine: boolean;
  now: number;
  /** After STOP, extra checks may go, only on a finished line, while the shown reason has no quote. */
  needsQuote?: boolean;
};

export type TriggerDecision = "send" | "skip";

export function decideCheck(input: TriggerInput): TriggerDecision {
  if (input.level === "stop" && (!input.needsQuote || !input.completedLine)) return "skip";
  if (input.inFlight) return "skip";
  if (!input.text.trim()) return "skip";
  const newText = input.lastSentText === null || input.text !== input.lastSentText;
  if (!newText) return "skip";
  if (input.completedLine) return "send";
  if (input.lastSentAt === null || input.now - input.lastSentAt >= MIN_CHECK_INTERVAL_MS) return "send";
  return "skip";
}
