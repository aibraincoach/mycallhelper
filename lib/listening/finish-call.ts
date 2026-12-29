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
  await steps.setLength().catch(() => {});
}

// In-page only. Retain a real transcript failure and its live verdict while
// moving between the ending screen, My calls and the saved call.
type EndingOutcome = ReturnType<typeof callOutcome>;
export type EndingSaveResult = { status: "pending" | "saved" } | { status: "words-failed"; outcome: EndingOutcome };
const SAVED: EndingSaveResult = { status: "saved" };
const PENDING: EndingSaveResult = { status: "pending" };
const endingSaves = new Map<string, { result: EndingSaveResult; promise: Promise<EndingSaveResult> }>();
const listeners = new Set<() => void>();

export function getEndingSave(callId: string | null): EndingSaveResult {
  return (callId && endingSaves.get(callId)?.result) || SAVED;
}

export function subscribeEndingSaves(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function trackEndingSave(callId: string, save: Promise<void>, failedWords: () => EndingOutcome | null): void {
  const settle = (): EndingSaveResult => {
    const outcome = failedWords();
    return outcome ? { status: "words-failed", outcome } : SAVED;
  };
  const tracked = { result: PENDING, promise: save.then(settle, settle) };
  endingSaves.set(callId, tracked);
  for (const listener of listeners) listener();
  void tracked.promise.then(result => {
    if (endingSaves.get(callId) !== tracked) return;
    tracked.result = result;
    if (result.status === "saved") endingSaves.delete(callId);
    for (const listener of listeners) listener();
  });
}

export async function waitForEndingSave(callId: string, waitMs = 10_000): Promise<EndingSaveResult> {
  const tracked = endingSaves.get(callId);
  if (!tracked) return SAVED;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([tracked.promise, new Promise<EndingSaveResult>(resolve => { timer = setTimeout(() => resolve(PENDING), waitMs); })]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
