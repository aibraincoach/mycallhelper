// End-of-listening orchestration (#22): teardown, persist hungUp, navigate to summary.

import { finishEndingCall, setHungUp } from "@/lib/db";
import { createPendingWrites, finishCall, type PendingWrites } from "@/lib/listening/finish-call";

export type EndCallRouter = { push: (url: string) => void };

/** The summary address a person opens after hang-up. */
export function summaryUrl(callId: string): string {
  return `/call?id=${encodeURIComponent(callId)}&writing=1`;
}

export type EndCallListen = {
  callId: string;
  startedAt: number;
  endedAt?: number;
  finish: () => Promise<void>;
  close: () => void;
  stopSource: () => void;
  clearBar: () => void;
  pending: PendingWrites;
  outcome: () => Parameters<typeof finishEndingCall>[2];
};

/**
 * Stop listening (or "I hung up" in slice 07C): finish transcription, flush
 * writes, set length and hungUp, then open the call route in "writing" mode.
 */
export async function endCall(input: {
  hungUp: boolean;
  listen: EndCallListen;
  router: EndCallRouter;
  clearActiveSession: () => void;
  /** V4-5: when given, the screen decides when to navigate (after-call countdown). */
  navigate?: (callId: string) => void;
}): Promise<void> {
  const { listen, hungUp, router, clearActiveSession, navigate } = input;
  // The transcription must finish independently of storage. Track the
  // hang-up write alongside the final transcript writes rather than waiting
  // on it before committing the last words.
  void listen.pending.track(setHungUp(listen.callId, hungUp));
  await finishCall({
    finish: async () => {
      try { await listen.finish(); } finally {
        listen.close();
        listen.stopSource();
      }
    },
    pending: listen.pending,
    setLength: async () => {
      await finishEndingCall(listen.callId, ((listen.endedAt ?? Date.now()) - listen.startedAt) / 1000, listen.outcome());
    },
  });
  clearActiveSession();
  if (navigate) {
    navigate(listen.callId);
    return;
  }
  listen.clearBar();
  router.push(summaryUrl(listen.callId));
}

/** Fresh pending-write tracker for a listening session. */
export function newListeningWrites(): PendingWrites {
  return createPendingWrites();
}