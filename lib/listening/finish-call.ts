// Stopping a call in the right order: wait for in-flight DB writes before length.

export type PendingWrites = {
  track(write: Promise<unknown>, onSaved?: (saved: boolean) => void): Promise<unknown>;
  settle(): Promise<void>;
  readonly size: number;
};

export function createPendingWrites(): PendingWrites {
  const pending = new Set<Promise<unknown>>();
  let nextWrite = 0;
  let lastReported = 0;
  return {
    track(write, onSaved) {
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

// In-page only: a summary opened before its ending write settles must read
// the final saved words, not the earlier database snapshot.
const endingSaves = new Map<string, Promise<boolean>>();

export function trackEndingSave(callId: string, save: Promise<void>): void {
  const tracked = save.then(() => true, () => false);
  endingSaves.set(callId, tracked);
  void tracked.then(ok => {
    if (ok && endingSaves.get(callId) === tracked) endingSaves.delete(callId);
  });
}

export async function waitForEndingSave(callId: string, waitMs = 10_000): Promise<boolean> {
  const save = endingSaves.get(callId);
  if (!save) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([save, new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), waitMs); })]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
