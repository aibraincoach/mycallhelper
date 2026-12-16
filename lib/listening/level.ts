// The client-side level state for the in-call check (#21, slice 07 wave B).
// Pure: no I/O, no timers.
//
// Packet §5: "The level can rise on its own. It only falls when the person
// presses 'This is a false alarm'."
//
//   - A reply's notes, reasons and highlight are applied only if its seq is
//     newer than the last applied (replies can arrive out of order).
//   - The level is always max(current, reply), so a late or out-of-order reply
//     can never lower it.
//   - Only falseAlarm() lowers it to "ok", and it appends the packet's note.

import type { Reason } from "@/lib/server/scam-check/contracts";

export type Level = "ok" | "careful" | "stop";

/** Packet §4.6: the note a false alarm adds. */
export const FALSE_ALARM_NOTE = "You said this warning was a false alarm.";

const RANK: Record<Level, number> = { ok: 0, careful: 1, stop: 2 };

export function maxLevel(a: Level, b: Level): Level {
  return RANK[b] > RANK[a] ? b : a;
}

export type LevelState = {
  level: Level;
  notes: string[];
  reasons: Reason[];
  highlight: number | null;
  /** The seq of the newest reply applied to notes/reasons. -1 = none yet. */
  notesSeq: number;
};

export type CheckReply = {
  seq: number;
  level: Level;
  notes: string[];
  reasons: Reason[];
  highlight: number | null;
};

export const INITIAL_LEVEL_STATE: LevelState = {
  level: "ok",
  notes: [],
  reasons: [],
  highlight: null,
  notesSeq: -1,
};

/** Apply one check reply. Never lowers the level. */
export function applyReply(state: LevelState, reply: CheckReply): LevelState {
  const next: LevelState = { ...state, level: maxLevel(state.level, reply.level) };
  if (reply.seq > state.notesSeq) {
    next.notes = reply.notes;
    next.reasons = reply.reasons;
    next.highlight = reply.highlight;
    next.notesSeq = reply.seq;
  }
  return next;
}

/** "This is a false alarm": the only way the level falls. */
export function falseAlarm(state: LevelState): LevelState {
  return { ...state, level: "ok", notes: [...state.notes, FALSE_ALARM_NOTE] };
}
