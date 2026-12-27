// Stopping a call in the right order: wait for in-flight DB writes before length.

export type PendingWrites = {
  track(write: Promise<unknown>, onSaved?: (saved: boolean) => void): Promise<unknown>;
  settle(): Promise<void>;
  readonly size: number;
};

export function createPendingWrites(): PendingWrites {
  const pending = new Set<Promise<unknown>>();
  return {
    track(write, onSaved) {
      const p = write.then(
        (value) => {
          onSaved?.(true);
          return value;
        },
        () => {
          onSaved?.(false);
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