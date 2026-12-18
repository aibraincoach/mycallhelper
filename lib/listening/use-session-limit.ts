"use client";

// Slice 37 Part B: runs the session limit (session-limit.ts) for the open session. Steps once a
// second and whenever the hearing line changes; calls onEnd once when the session must end.
// `startedAt` is null while no session is open (stopped, or not yet connected).

import { useEffect, useRef } from "react";
import type { Hearing } from "./hearing";
import { createSessionLimit, QUIET_STOP_ON, type SessionEnd } from "./session-limit";

const TICK_MS = 1_000;

export function useSessionLimit(startedAt: number | null, hearing: Hearing, onEnd: (why: SessionEnd) => void): void {
  const hearingRef = useRef(hearing);
  hearingRef.current = hearing;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const tickRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (startedAt === null) return;
    const limit = createSessionLimit(startedAt, { quietStop: QUIET_STOP_ON });
    let done = false;
    const tick = () => {
      if (done) return;
      const why = limit.step(hearingRef.current, Date.now());
      if (!why) return;
      done = true;
      clearInterval(timer);
      onEndRef.current(why);
    };
    const timer = setInterval(tick, TICK_MS);
    tickRef.current = tick;
    tick();
    return () => {
      done = true;
      clearInterval(timer);
      tickRef.current = null;
    };
  }, [startedAt]);

  useEffect(() => {
    tickRef.current?.();
  }, [hearing]);
}
