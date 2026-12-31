import type { callOutcome } from "./level";

// Stopping a call in the right order: wait for in-flight DB writes before length.

export type PendingWrites = {
  track(write: Promise<unknown>, onSaved?: (saved: boolean) => void, kind?: "words"): Promise<unknown>;
  settle(): Promise<void>;
  readonly size: number;
  readonly wordsFailed: boolean;
};

export function createPendingWrites(): PendingWrites {
  const pending = new Set<Promise<unknown>>();
  let nextWrite = 0;
  let lastReported = 0;
  let wordsFailed = false;
  return {
    track(write, onSaved, kind) {
      const order = ++nextWrite;
      const report = (saved: boolean) => {
        if (!onSaved || order < lastReported) return;
        lastReported = order;
        onSaved(saved);
      };
      // The note status has a deadline, but the write itself remains pending
      // for finishCall. Its eventual success may still clear its own warning.
      const timer = onSaved ? setTimeout(() => report(false), 5000) : undefined;
      const settled = (saved: boolean) => {
        if (timer !== undefined) clearTimeout(timer);
        report(saved);
      };
      const p = write.then(
        (value) => {
          settled(true);
          return value;
        },
        () => {
          if (kind === "words") wordsFailed = true;
          settled(false);
          return undefined;
        },
      ).catch(() => undefined);
      pending.add(p);
      void p.finally(() => pending.delete(p));
      return p;
    },
    async settle() {
      while (pending.size) await Promise.allSettled([...pending]);
    },
    get size() {
      return pending.size;
    },
    get wordsFailed() {
      return wordsFailed;
    },
  };
}

export async function finishCall(steps: {
  finish: () => Promise<void>;
  pending: PendingWrites;
  setLength: () => Promise<void>;
}): Promise<void> {
  try {
    await steps.finish();
  } catch {
    // Save what we have.
  }
  await steps.pending.settle();
  await steps.setLength();
}

// In-page only. Retain a real transcript failure and its live verdict while
// moving between the ending screen, My calls and the saved call.
type EndingOutcome = ReturnType<typeof callOutcome>;
type SummaryState = "none" | "owed" | "writing" | "done";
export type EndingSaveResult =
  | { status: "pending"; outcome: EndingOutcome; summary: SummaryState }
  | { status: "saved"; summary: SummaryState; outcome?: EndingOutcome; metadataFailed?: boolean }
  | { status: "words-failed"; outcome: EndingOutcome; summary: "none" };
const SAVED: EndingSaveResult = { status: "saved", summary: "none" };
const endingSaves = new Map<string, { result: EndingSaveResult; promise: Promise<EndingSaveResult> }>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function getEndingSave(callId: string | null): EndingSaveResult {
  return (callId && endingSaves.get(callId)?.result) || SAVED;
}

export function hasEndingSave(callId: string): boolean {
  return endingSaves.has(callId);
}

export function forgetEndingSave(callId: string): void {
  if (endingSaves.delete(callId)) notify();
}

export function subscribeEndingSaves(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function trackEndingSave(
  callId: string, save: Promise<void>, outcome: EndingOutcome, owesSummary: boolean,
  failedWords: () => EndingOutcome | null,
): void {
  const summary = owesSummary ? "owed" : "none";
  const pending: EndingSaveResult = { status: "pending", outcome, summary };
  const settle = (): EndingSaveResult => {
    if (endingSaves.get(callId) !== tracked) return SAVED;
    const failure = failedWords();
    return failure ? { status: "words-failed", outcome: failure, summary: "none" } : { status: "saved", summary };
  };
  const tracked: { result: EndingSaveResult; promise: Promise<EndingSaveResult> } = { result: pending, promise: save.then(settle, () => {
    const result = settle();
    if (result.status === "words-failed" || endingSaves.get(callId) !== tracked) return result;
    return { status: "saved", summary: "none", outcome: tracked.result.status === "pending" ? tracked.result.outcome : outcome, metadataFailed: true } as EndingSaveResult;
  }) };
  endingSaves.set(callId, tracked);
  notify();
  void tracked.promise.then(result => {
    if (endingSaves.get(callId) !== tracked) return;
    tracked.result = result;
    if (result.status === "saved" && result.summary === "none" && !result.metadataFailed) endingSaves.delete(callId);
    notify();
  });
}

/** A final check may raise the warning while its words are still being saved. */
export function updateEndingOutcome(callId: string, outcome: EndingOutcome): void {
  const tracked = endingSaves.get(callId);
  if (tracked?.result.status !== "pending") return;
  tracked.result = { ...tracked.result, outcome };
  notify();
}

/** Claim before sending a request, even when two views open the same call. */
export function claimEndingSummary(callId: string, explicit = false): boolean {
  const tracked = endingSaves.get(callId);
  if (!tracked) {
    // A sample or an older explicit writing route may have no owed-summary
    // entry. A normal saved-call opening must never create one.
    if (!explicit) return false;
    const result: EndingSaveResult = { status: "saved", summary: "writing" };
    endingSaves.set(callId, { result, promise: Promise.resolve(result) });
  } else {
    if (tracked.result.status !== "saved" || (tracked.result.summary !== "owed" && !(explicit && tracked.result.metadataFailed))) return false;
    tracked.result = { status: "saved", summary: "writing" };
  }
  notify();
  return true;
}

export function finishEndingSummary(callId: string): void {
  const tracked = endingSaves.get(callId);
  if (tracked?.result.status !== "saved" || tracked.result.summary !== "writing") return;
  tracked.result = { status: "saved", summary: "done" };
  notify();
}

export async function waitForEndingSave(callId: string, waitMs = 10_000): Promise<EndingSaveResult> {
  const tracked = endingSaves.get(callId);
  if (!tracked || tracked.result.status !== "pending") return getEndingSave(callId);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([tracked.promise, new Promise<void>(resolve => { timer = setTimeout(resolve, waitMs); })]);
    return getEndingSave(callId);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
