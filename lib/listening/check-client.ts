// The browser side of the in-call check (#21, slice 07 wave B).
//
// Owns the trigger state (lib/listening/check-trigger.ts) and the one request
// in flight. The screen feeds it the running text; it decides when to POST the
// running text (completed turns plus the in-progress turn) to /api/check and
// applies each reply through lib/listening/level.ts.
//
// Rules (PM option C): at most one check every 2.5 s while new speech arrives,
// immediately on each completed line, nothing when there is no new text,
// nothing once the level is STOP, at most one request in flight; if new text
// arrives during a request, the next request after the reply carries the
// latest text (never a queue of requests). A failed check shows §4.8 d but
// never pauses checking: the next tick retries, and a success clears it.

import { sessionFetch } from "@/lib/session/client";
import { decideCheck, MIN_CHECK_INTERVAL_MS } from "./check-trigger";
import { startAfterReply, startForSend } from "./check-segment";
import { applyReply, falseAlarm, INITIAL_LEVEL_STATE, type CheckReply, type LevelState } from "./level";

export const CHECK_ROUTE = "/mycallhelper/api/check";
/** How often the trigger is evaluated while idle (the interval itself is 2.5 s). */
export const TICK_MS = 250;

export type CheckClientCallbacks = {
  /** The level state changed (new notes or a higher level). */
  onLevel(state: LevelState): void;
  /** A check failed (both providers down, or the network): show §4.8 d. Checking carries on. */
  onUnavailable(): void;
  /** A check succeeded after a failure: clear §4.8 d. */
  onRecovered?(): void;
};

export type CheckClient = {
  /** Feed the current running text (completed turns plus the in-progress turn). */
  updateText(text: string, completedLine: boolean): void;
  /** "Try again" on §4.8 d: send the current text now. */
  resume(): void;
  stop(): void;
  /** "This is a false alarm" (packet §4.6; PM decision C). */
  falseAlarm(): void;
  readonly state: LevelState;
};

export function createCheckClient(
  callbacks: CheckClientCallbacks,
  options: {
    fetchImpl?: typeof fetch;
    now?: () => number;
    route?: string;
    /** Notes restored after a reload (#103): pinned if the call is cut before a reply replaces them. */
    restoredNotes?: string[];
  } = {},
): CheckClient {
  const fetchImpl =
    options.fetchImpl ??
    ((input: RequestInfo | URL, init?: RequestInit) => sessionFetch(input, init));
  const now = options.now ?? (() => Date.now());
  const route = options.route ?? CHECK_ROUTE;

  let state: LevelState = INITIAL_LEVEL_STATE;
  let text = "";
  let completedPending = false;
  let inFlight = false;
  let lastSentText: string | null = null;
  let lastSentAt: number | null = null;
  let seq = 0;
  let failing = false;
  let stopped = false;
  // #103: only the current segment of the call is sent (lib/listening/check-segment.ts).
  let segmentStart = 0;
  let pinned: string[] = [];
  let restored = options.restoredNotes ?? [];
  // The newest good reply's own notes on the current segment (not yet pinned).
  let segmentNotes: string[] = [];

  const attempt = (completedLine: boolean) => {
    if (stopped) return;
    const decision = decideCheck({
      text,
      lastSentText,
      lastSentAt,
      inFlight,
      level: state.level,
      completedLine,
      now: now(),
    });
    if (decision === "send") void send();
  };

  const send = async () => {
    inFlight = true;
    completedPending = false;
    lastSentText = text;
    lastSentAt = now();
    seq += 1;
    const sentSeq = seq;
    const sentText = text;
    const lastLevel = state.level;
    const start = startForSend(sentText, segmentStart);
    if (start !== segmentStart) {
      // R4 cut with no reply on the new end: keep what is on screen (the newest
      // reply's notes, or the notes restored after a reload) so notes never disappear.
      pinned = [...pinned, ...restored, ...segmentNotes];
      restored = [];
      segmentNotes = [];
    }
    segmentStart = start;
    let ok = false;
    try {
      const response = await fetchImpl(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sentText.slice(start), lastLevel, seq: sentSeq }),
      });
      if (response.ok) {
        const reply = (await response.json()) as Partial<CheckReply> & { ok?: boolean };
        if (reply.ok !== false && typeof reply.level === "string") {
          const replyNotes = reply.notes ?? [];
          const highlight = reply.highlight ?? null;
          // R3: pinned notes first, then this reply's; the highlight shifts past the pinned ones.
          // R5: the full running text is still what the level rules judge positions in.
          const before = state;
          state = applyReply(
            state,
            {
              seq: typeof reply.seq === "number" ? reply.seq : sentSeq,
              level: reply.level,
              notes: [...pinned, ...replyNotes],
              reasons: reply.reasons ?? [],
              highlight: highlight === null ? null : highlight + pinned.length,
            },
            sentText,
          );
          // After a cut the model no longer sees the quote that raised the level, so a
          // reply on a cut segment brings no reasons. Keep the warning signs on screen (and
          // in the saved call) while the level stands; a real new set still replaces them,
          // and nothing carries once the level is calm.
          if (start > 0 && !(reply.reasons ?? []).length && state.level !== "ok" && before.reasons.length) {
            state = { ...state, reasons: before.reasons };
          }
          restored = [];
          segmentNotes = replyNotes;
          const next = startAfterReply(sentText, start, sentText.length);
          if (next.pin) {
            pinned = [...pinned, ...replyNotes];
            segmentNotes = [];
          }
          segmentStart = next.start;
          callbacks.onLevel(state);
          ok = true;
        }
      }
    } catch {
      ok = false;
    }
    inFlight = false;
    if (stopped) return;
    if (!ok) {
      // Both providers failed, or the network failed: §4.8 d stays on screen,
      // but checking does NOT pause (PM 02:14Z): one bad tick must not end
      // scam checking for the call. Forget what was sent so the same text is
      // retried on the next tick, which still respects the 2.5 s interval.
      lastSentText = null;
      if (!failing) {
        failing = true;
        callbacks.onUnavailable();
      }
      return;
    }
    if (failing) {
      failing = false;
      callbacks.onRecovered?.();
    }
    // A completed line that arrived during the request goes now; otherwise the
    // interval decides (the next request carries the latest text).
    attempt(completedPending);
  };

  const timer = setInterval(() => attempt(false), TICK_MS);

  return {
    updateText(next: string, completedLine: boolean) {
      text = next;
      if (completedLine) completedPending = true;
      attempt(completedLine);
    },
    resume() {
      if (stopped) return;
      // "Try again" on §4.8 d: send the current text again at once.
      lastSentAt = null;
      lastSentText = null;
      attempt(completedPending);
    },
    stop() {
      stopped = true;
      clearInterval(timer);
    },
    falseAlarm() {
      // Back to calm; checking resumes (it stopped at STOP), judging only new words for a raise.
      state = falseAlarm(state, text.length);
      callbacks.onLevel(state);
      attempt(false);
    },
    get state() {
      return state;
    },
  };
}

export { MIN_CHECK_INTERVAL_MS };
