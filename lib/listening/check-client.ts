import { callPassHeaders } from "@/lib/transcription/call-pass-client";
// The browser side of the in-call check (#21, slice 07 wave B).
//
// Owns the trigger state (lib/listening/check-trigger.ts) and the one request
// in flight. The screen feeds it the running text; it decides when to POST the
// running text (completed turns plus the in-progress turn) to /api/check and
// applies each reply through lib/listening/level.ts.
//
// Rules (PM option C): at most one check every 2.5 s while new speech arrives,
// immediately on each completed line, nothing when there is no new text,
// nothing once the level is STOP unless the shown STOP reason has no quote
// (then at most 3 extra checks, only on finished lines, and a failed or slow
// one stays silent), at most one request in flight; if new text
// arrives during a request, the next request after the reply carries the
// latest text (never a queue of requests). A failed check shows §4.8 d but
// never pauses checking: the next tick retries, and a success clears it.
//
// Issue 147 (slice 42): a check that hangs must not hold back every later one.
// A completed line that arrives while a check has been in flight for at least
// SUPERSEDE_AFTER_MS sends a new check with the latest text (at most
// MAX_IN_FLIGHT at once). The older check's late reply may still raise the
// level (never lower it, and after a false alarm only on fresh words), but it
// no longer touches the notes, and its failure is not shown. Every check is
// aborted after CHECK_TIMEOUT_MS (just above the server's own worst case:
// Nexus 6 s, then Astra 15 s) and counts as a failed check.
//
// PR 152 review: d is also based on time. If text has waited CHECK_TIMEOUT_MS
// with no good reply, d shows, whichever check is in flight (when every check
// hangs, each is superseded before its own abort). A good reply clears it.

import { sessionFetch } from "@/lib/session/client";
import { decideCheck, MIN_CHECK_INTERVAL_MS } from "./check-trigger";
import { startAfterReply, startForSend } from "./check-segment";
import { applyReply, falseAlarm, INITIAL_LEVEL_STATE, type CheckReply, type LevelState } from "./level";
import { isQuoteInText } from "@/lib/server/scam-check/rules";

export const CHECK_ROUTE = "/api/check";
/** How often the trigger is evaluated while idle (the interval itself is 2.5 s). */
export const TICK_MS = 250;
/** Issue 147: a completed line supersedes a check in flight this long. */
export const SUPERSEDE_AFTER_MS = 4_000;
/** Issue 147: at most this many checks in flight (the stuck one and its successor). */
export const MAX_IN_FLIGHT = 2;
/** Issue 147: a check is aborted after this long and counts as failed (§4.8 d). */
export const CHECK_TIMEOUT_MS = 25_000;

export type CheckClientCallbacks = {
  /** The level state changed (new notes or a higher level). */
  onLevel(state: LevelState): void;
  onAnswered?(): void;
  /** A check failed (both providers down, or the network): show §4.8 d. Checking carries on. */
  onUnavailable(): void;
  /** A check succeeded after a failure: clear §4.8 d. */
  onRecovered?(): void;
};

export type CheckClient = {
  /** Feed the current running text (completed turns plus the in-progress turn).
   *  `finishedLength` is the finished text's length now; the reach of a check uses that, not the partial. */
  updateText(text: string, completedLine: boolean, finishedLength?: number): void;
  /** "Try again" on §4.8 d: send the current text now. */
  resume(): void;
  newConnection(): void;
  stop(): void;
  /** "This is a false alarm" (packet §4.6; PM decision C). */
  falseAlarm(note?: string): void;
  /**
   * Issue 380: after hang-up, await a check that already covers `text`, or send
   * one new check if the final text differs from the last one sent. Bound by
   * `boundMs`. Already at STOP, or no words: no check. A late reply after the
   * bound is not applied.
   */
  finishLast(text: string, finishedLength: number, boundMs: number): Promise<void>;
  readonly state: LevelState;
};

export function createCheckClient(
  callbacks: CheckClientCallbacks,
  options: {
    fetchImpl?: typeof fetch;
    callId?: string;
    now?: () => number;
    route?: string;
    /** Notes restored after a reload (#103): pinned if the call is cut before a reply replaces them. */
    restoredNotes?: string[];
    /** Issue 146: the level restored after a reload, so the first reply can't lower it. */
    initialState?: LevelState;
    /** Tests: the abort timeout (default CHECK_TIMEOUT_MS). */
    timeoutMs?: number;
    /** Slice 49 phase (c): the call's language. fr/es send it; en sends nothing (unchanged request). */
    lang?: "en" | "fr" | "es";
  } = {},
): CheckClient {
  const fetchImpl =
    options.fetchImpl ??
    ((input: RequestInfo | URL, init?: RequestInit) => sessionFetch(input, init));
  const now = options.now ?? (() => Date.now());
  const route = options.route ?? CHECK_ROUTE;

  const timeoutMs = options.timeoutMs ?? CHECK_TIMEOUT_MS;

  let state: LevelState = options.initialState ?? INITIAL_LEVEL_STATE;
  let text = "";
  /** Length of the finished text last fed in. A check records this at send, never the live partial. */
  let finished = 0;
  let completedPending = false;
  let inFlight = 0;
  const controllers = new Set<AbortController>();
  let lastSentText: string | null = null;
  let lastSentAt: number | null = null;
  let seq = 0;
  let connection = 0;
  let failing = false;
  // Slice 47: "Try again" was pressed; the next decided check reports either way.
  let retrying = false;
  let stopped = false;
  // Issue 380: hang-up is waiting on the last words; ticks send nothing extra.
  let ending = false;
  const idleWaiters: Array<() => void> = [];
  const slotWaiters: Array<() => void> = [];
  const notifyIdle = () => {
    // Drain a snapshot so a waiter that re-queues itself cannot spin this loop.
    for (const w of slotWaiters.splice(0)) w();
    if (inFlight !== 0 && !stopped) return;
    for (const w of idleWaiters.splice(0)) w();
  };
  // Issue 195: "Try again" sends now, even past a check still in flight (one send only).
  let forceNext = false;
  // PR 152 review: when the oldest text still without a good reply was sent (null: none waiting).
  let unansweredSince: number | null = null;
  // Quote-fill: extra checks sent after this STOP. Reset on a new client or a false alarm.
  let quoteChecks = 0;
  const extraSeqs = new Set<number>();
  const needsQuote = () =>
    state.level === "stop" && !!state.reasons[0] && !state.reasons[0].quote && quoteChecks < 3;
  const sentAt = new Map<number, number>();
  const showUnavailable = () => {
    if (failing) return;
    failing = true;
    callbacks.onUnavailable();
  };
  const watchdog = () => {
    if (stopped || unansweredSince === null) return;
    if (now() - unansweredSince >= timeoutMs) showUnavailable();
  };
  // #103: only the current segment of the call is sent (lib/listening/check-segment.ts).
  let segmentStart = 0;
  let pinned: string[] = [];
  // Only notes pinned at the immediately preceding cut can be overlap repeats.
  // Track every note returned by the preceding section, including suppressed copies.
  let previousSection = new Map<string, number>();
  let currentSection = new Map<string, number>();
  const normalizeNote = (note: string) => note.trim().replace(/\s+/g, " ").toLowerCase();
  let restored = options.restoredNotes ?? [];
  // The newest good reply's own notes on the current segment (not yet pinned).
  let segmentNotes: string[] = [];

  let stopRetryPending = false;
  const attempt = (completedLine: boolean) => {
    if (stopped || ending) return;
    if (state.level === "stop" && retrying) {
      if (stopRetryPending && inFlight < MAX_IN_FLIGHT && text.trim()) {
        stopRetryPending = false;
        void send(true);
      }
      return;
    }
    if (inFlight > 0) {
      // Issue 147: a new completed line does not wait behind a slow check.
      const slow = forceNext || (lastSentAt !== null && now() - lastSentAt >= SUPERSEDE_AFTER_MS);
      if (
        inFlight < MAX_IN_FLIGHT &&
        slow &&
        (completedLine || completedPending || forceNext) &&
        state.level !== "stop" &&
        text.trim() &&
        text !== lastSentText
      ) {
        void send();
      }
      return;
    }
    const decision = decideCheck({
      text,
      lastSentText,
      lastSentAt,
      inFlight: false,
      level: state.level,
      completedLine,
      now: now(),
      needsQuote: needsQuote(),
    });
    if (decision === "send") void send();
  };

  const send = async (explicitStopRetry = false) => {
    inFlight += 1;
    forceNext = false;
    completedPending = false;
    lastSentText = text;
    lastSentAt = now();
    seq += 1;
    const sentSeq = seq;
    const sentConnection = connection;
    const sentText = text;
    const extra = state.level === "stop" && !explicitStopRetry;
    if (extra) {
      quoteChecks += 1;
      extraSeqs.add(sentSeq);
    }
    const sentFinished = finished;
    sentAt.set(sentSeq, lastSentAt);
    // An extra check after STOP is silent: its wait must not raise the problem card.
    if (!extra && unansweredSince === null) unansweredSince = lastSentAt;
    const lastLevel = state.level;
    const start = startForSend(sentText, segmentStart);
    if (start !== segmentStart) {
      // R4 cut with no reply on the new end: keep what is on screen (the newest
      // reply's notes, or the notes restored after a reload) so notes never disappear.
      // Restored notes become eligible only when pinned by a forced cut.
      previousSection = restored.length
        ? new Map(restored.map((note, index) => [normalizeNote(note), pinned.length + index]))
        : currentSection;
      pinned = [...pinned, ...restored, ...segmentNotes];
      currentSection = new Map();
      restored = [];
      segmentNotes = [];
    }
    segmentStart = start;
    let ok = false;
    const controller = new AbortController();
    controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(route, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...callPassHeaders(options.callId) },
        body: JSON.stringify(
          options.lang && options.lang !== "en"
            ? { text: sentText.slice(start), lastLevel, seq: sentSeq, lang: options.lang }
            : { text: sentText.slice(start), lastLevel, seq: sentSeq },
        ),
        signal: controller.signal,
      });
      if (response.ok) {
        const reply = (await response.json()) as Partial<CheckReply> & { ok?: boolean };
        if (explicitStopRetry && reply.ok !== false && typeof reply.level === "string") {
          // A connection test after STOP reports success, but does not apply any new words or verdict to the warning.
          ok = true;
        } else if (sentSeq < seq && reply.ok !== false && typeof reply.level === "string") {
          // Issue 147: a newer check was sent while this one hung. Its reply may only
          // raise the level (applyReply keeps the false-alarm fresh-quote rule); the
          // notes and the cut bookkeeping belong to the newer check.
          const raised = applyReply(
            state,
            { seq: -1, level: reply.level, notes: [], reasons: reply.reasons ?? [], highlight: null },
            sentText,
            now(),
            sentFinished,
          );
          if (raised.level !== state.level) {
            // Issue 384: a late reply may raise the level, but a quote that is not in the
            // text this check was given stays blank. Putting the raw reply reasons back
            // would show the model's words as a quote.
            const lateReasons = (reply.reasons ?? []).map((r) =>
              r.quote && isQuoteInText(r.quote, sentText) ? r : { ...r, quote: "" },
            );
            state = { ...raised, reasons: lateReasons.length ? lateReasons : state.reasons };
            callbacks.onLevel(state);
          }
          ok = true;
        } else if (reply.ok !== false && typeof reply.level === "string") {
          const replyNotes: string[] = [];
          let highlight: number | null = null;
          // Compare only with the immediately preceding section, never older notes
          // or other notes in this same reply. Keep the first pinned copy's index.
          currentSection = new Map();
          for (const [index, note] of (reply.notes ?? []).entries()) {
            const key = normalizeNote(note);
            const match = previousSection.get(key);
            const shownIndex = match ?? pinned.length + replyNotes.length;
            if (reply.highlight === index) highlight = shownIndex;
            if (!currentSection.has(key)) currentSection.set(key, shownIndex);
            if (match === undefined) replyNotes.push(note);
          }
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
              highlight,
            },
            sentText,
            now(),
            sentFinished,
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
            previousSection = currentSection;
            pinned = [...pinned, ...replyNotes];
            currentSection = new Map();
            segmentNotes = [];
          }
          segmentStart = next.start;
          callbacks.onLevel(state);
          ok = true;
        }
      }
    } catch {
      ok = false;
    } finally {
      clearTimeout(timeout);
      controllers.delete(controller);
    }
    if (ok && sentConnection === connection && !stopped) callbacks.onAnswered?.();
    inFlight -= 1;
    sentAt.delete(sentSeq);
    const extraDone = extraSeqs.delete(sentSeq);
    if (ok) {
      // A good reply covers the text of every older check, so those no longer wait (PR 152
      // review: a stale hung check made d flash at 25 s while checking worked). The wait now
      // runs from the oldest newer check still in flight (none: nothing waits).
      for (const older of [...sentAt.keys()]) if (older < sentSeq) sentAt.delete(older);
      unansweredSince = sentAt.size ? Math.min(...sentAt.values()) : null;
    }
    notifyIdle();
    if (stopped) return;
    if (sentSeq < seq) {
      // Superseded: the newer check decides what the screen says about failures.
      if (inFlight === 0) attempt(completedPending);
      return;
    }
    if (!ok) {
      // A failed or slow extra check after STOP changes nothing on screen.
      if (extraDone) {
        if (inFlight === 0) attempt(completedPending);
        return;
      }
      // Both providers failed, or the network failed: §4.8 d stays on screen,
      // but checking does NOT pause (PM 02:14Z): one bad tick must not end
      // scam checking for the call. Forget what was sent so the same text is
      // retried on the next tick, which still respects the 2.5 s interval.
      lastSentText = null;
      retrying = false;
      stopRetryPending = false;
      showUnavailable();
      return;
    }
    if (!extraDone && (failing || retrying)) {
      failing = false;
      retrying = false;
      stopRetryPending = false;
      callbacks.onRecovered?.();
    }
    // A completed line that arrived during the request goes now; otherwise the
    // interval decides (the next request carries the latest text).
    attempt(completedPending);
  };

  const timer = setInterval(() => {
    if (ending) return;
    watchdog();
    attempt(false);
  }, TICK_MS);

  return {
    updateText(next: string, completedLine: boolean, finishedLength?: number) {
      text = next;
      if (finishedLength !== undefined) finished = finishedLength;
      else if (completedLine) finished = next.length;
      if (ending) return;
      if (completedLine) completedPending = true;
      watchdog();
      attempt(completedLine);
    },
    newConnection() {
      connection += 1;
    },
    resume() {
      if (stopped) return;
      // "Try again" on §4.8 d: send the current text again at once. Slice 47: the screen
      // keeps d up until this answers. A good reply calls onRecovered; a failure (or the
      // timeout) calls onUnavailable again, so the screen always hears back.
      failing = false;
      retrying = true;
      stopRetryPending = state.level === "stop";
      unansweredSince = sentAt.size ? now() : null;
      // Issue 205: with a check still in flight, lastSentAt stays so the 4 s supersede
      // for new lines keeps running from that send.
      if (inFlight === 0) lastSentAt = null;
      lastSentText = null;
      // Issue 195: a check still in flight (hung) must not hold the retry back. With
      // MAX_IN_FLIGHT already out, the retry waits for an answer or the limit, as before.
      forceNext = true;
      attempt(completedPending);
      forceNext = false;
      if (inFlight === 0) {
        // Nothing could be sent: the retry has failed.
        retrying = false;
        stopRetryPending = false;
        showUnavailable();
      }
    },
    stop() {
      stopped = true;
      ending = true;
      clearInterval(timer);
      for (const controller of controllers) controller.abort();
      notifyIdle();
    },
    async finishLast(next: string, finishedLength: number, boundMs: number) {
      if (stopped) return;
      ending = true;
      text = next;
      finished = finishedLength;
      const deadline = now() + Math.max(0, boundMs);
      const waitIdle = async () => {
        if (inFlight === 0) return;
        const left = deadline - now();
        if (left <= 0) return;
        await new Promise<void>((resolve) => {
          const timerId = setTimeout(resolve, left);
          idleWaiters.push(() => {
            clearTimeout(timerId);
            resolve();
          });
        });
      };
      const waitSlot = async () => {
        if (inFlight < MAX_IN_FLIGHT) return;
        const left = deadline - now();
        if (left <= 0) return;
        await new Promise<void>((resolve) => {
          const timerId = setTimeout(resolve, left);
          const wake = () => {
            if (stopped || inFlight < MAX_IN_FLIGHT || now() >= deadline) {
              clearTimeout(timerId);
              resolve();
            } else {
              slotWaiters.push(wake);
            }
          };
          slotWaiters.push(wake);
        });
      };
      if (!text.trim() || state.level === "stop") {
        await waitIdle();
        return;
      }
      if (lastSentText === text) {
        await waitIdle();
      } else {
        // Wait for a free slot (wake on every decrement), then send once if the
        // final text still differs. Past the deadline, do not send at all.
        await waitSlot();
        if (stopped) return;
        if (now() < deadline && text !== lastSentText && inFlight < MAX_IN_FLIGHT) void send();
        await waitIdle();
      }
      if (inFlight > 0 && now() >= deadline) {
        // Late: abort so a reply after the bound cannot raise the saved level.
        for (const controller of controllers) controller.abort();
      }
    },
    falseAlarm(note?: string) {
      stopRetryPending = false;
      // Back to calm; checking resumes (it stopped at STOP), judging only new words for a raise.
      state = falseAlarm(state, text.length, note);
      quoteChecks = 0;
      callbacks.onLevel(state);
      attempt(false);
    },
    get state() {
      return state;
    },
  };
}

export { MIN_CHECK_INTERVAL_MS };
