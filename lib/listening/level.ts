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
//   - Only falseAlarm() lowers it to "ok", and it adds the packet's note.
//   - After a false alarm (PM decision C, 02:37Z), a raised level counts only
//     if at least one of its reason quotes is found in the text spoken AFTER
//     the press; otherwise the level stays calm. A quote straddling the press
//     counts as old. The check still reads the whole running text for context.
//   - The false-alarm note is the app's own, not the model's: it is kept apart
//     and shown at the place it happened, so later replies (which replace the
//     model's notes) never erase it.

import type { Reason } from "@/lib/server/scam-check/contracts";
import { isQuoteInText } from "@/lib/server/scam-check/rules";
import { en } from "@/lib/i18n";
import { addReasons, alike, everyReason, findNote, NO_SIGNS, type Signs } from "./warning-signs";

export type Level = "ok" | "careful" | "stop";

/** Packet §4.6: the note a false alarm adds (lib/i18n/en.ts, listening.falseAlarmNote). It is saved with the call. */
export const FALSE_ALARM_NOTE = en.listening.falseAlarmNote;

const RANK: Record<Level, number> = { ok: 0, careful: 1, stop: 2 };

export function maxLevel(a: Level, b: Level): Level {
  return RANK[b] > RANK[a] ? b : a;
}

/** As in lib/db.ts (MAX_KEPT_REASONS), which needs a browser. */
const MOST_REASONS = 5;

export type LevelState = Signs & {
  level: Level;
  notes: string[];
  reasons: Reason[];
  highlight: number | null;
  /** The seq of the newest reply applied to notes/reasons. -1 = none yet. */
  notesSeq: number;
  /** Length of the finished text when the last answered check was sent. Missing until a check answers. */
  judgedLength?: number;
  /** Length of the running text when "This is a false alarm" was last pressed; null if never. */
  dismissedAt: number | null;
  /** App notes (the false-alarm note), each placed after the model note count at the time. */
  ownNotes: Array<{ after: number; text: string }>;
  /** The highest level ever shown, for the saved call's verdict. */
  highest: Level;
  /** The warning signs on screen at the last false-alarm press (#85): later replies may replace `reasons`. */
  reasonsAtDismiss: Reason[];
  /** After a reload in a new tab: how many reasons the saved call knows only by number. */
  uncounted?: number;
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
  dismissedAt: null,
  ownNotes: [],
  highest: "ok",
  reasonsAtDismiss: [],
  ...NO_SIGNS,
};

/**
 * Apply one check reply. Never lowers the level. `judgedText` is the running
 * text the reply was judged on (needed after a false alarm).
 */
export function applyReply(
  state: LevelState,
  reply: CheckReply,
  judgedText = "",
  seen: number | null = null,
  finishedLength?: number,
): LevelState {
  let replyLevel = reply.level;
  if (state.dismissedAt !== null && replyLevel !== "ok") {
    // PM decision C: only a warning sign spoken after the press may raise it again.
    const after = judgedText.slice(state.dismissedAt);
    const fresh = reply.reasons.some((r) => r.quote && isQuoteInText(r.quote, after));
    if (!fresh) replyLevel = "ok";
  }
  // Issue 384 (designer, 2026-12-26): a quote that is not in the text this check was given is
  // never shown or kept — the model's own words never become a quote. The reason and level stay.
  // A missing judged text keeps the quotes: blanking every quote would wipe real ones.
  const reasons = reply.reasons.map((r) => {
    if (!r.quote || !judgedText) return r;
    return isQuoteInText(r.quote, judgedText) ? r : { ...r, quote: "" };
  });
  const level = maxLevel(state.level, replyLevel);
  const next: LevelState = { ...state, level, highest: maxLevel(state.highest, level) };
  if (reply.seq > state.notesSeq) {
    // Quote-fill: after STOP with no quote, a later reply may fill only that quote.
    // Notes, the reason's words, the level and the highlight stay. An invented quote
    // was already blanked above, so it cannot fill.
    if (state.level === "stop" && state.reasons[0] && !state.reasons[0].quote) {
      const found = reasons.find((r) => r.quote && alike(r.why, state.reasons[0].why) >= 0.5);
      next.notesSeq = reply.seq;
      if (found) next.reasons = [{ ...state.reasons[0], quote: found.quote }, ...state.reasons.slice(1)];
    } else {
      next.notes = reply.notes;
      next.reasons = reasons;
      next.highlight = reply.highlight;
      next.notesSeq = reply.seq;
    }
    // The reach of this answered check: finished text only, never the live partial.
    // A stale reply (seq -1) never changes it. Callers that send only finished lines
    // may omit finishedLength; then the judged text is that finished text.
    next.judgedLength = finishedLength ?? judgedText.length;
  }
  // Issue 477: every reason heard while the warning is up, not only this reply's.
  if (level !== "ok") Object.assign(next, addReasons(state, replyLevel === "ok" ? { ...reply, reasons: [] } : { ...reply, reasons }, judgedText, state.dismissedAt ?? 0, seen));
  return next;
}

/**
 * "This is a false alarm": the only way the level falls. `textLength` is the
 * running text's length at the press; only words after it can raise it again.
 */
export function falseAlarm(state: LevelState, textLength = 0, note: string = FALSE_ALARM_NOTE): LevelState {
  return {
    ...state,
    level: "ok",
    dismissedAt: textLength,
    reasonsAtDismiss: state.reasons.length || state.signs.length ? everyReason(state.reasons, state.signs, state.level === "stop") : state.reasonsAtDismiss,
    ...NO_SIGNS,
    ownNotes: [...state.ownNotes, { after: state.notes.length, text: note }],
  };
}

/** The reason on the Be careful card (issue 477). */
export function cardReason(state: LevelState): Reason | undefined {
  return state.signs.find((s) => s.id === state.onCard)?.reason ?? state.reasons[0];
}

export type ShownNote = {
  text: string;
  own: boolean;
  modelIndex: number | null;
  /** Issue 477: tagged Be careful. */
  careful?: boolean;
  /** Issue 477: a reason that no note tells, in a line of its own; `seen` is when it came. */
  said?: { reason: Reason; seen: number | null };
};

/** The notes to show: the model's notes, with the app's own notes and lines at their place. */
export function shownNotes(state: LevelState): ShownNote[] {
  const out: ShownNote[] = [];
  const own: Array<{ after: number; note: ShownNote }> = state.ownNotes.map((n) => ({ after: n.after, note: { text: n.text, own: true, modelIndex: null } }));
  const tagged = new Set<number>();
  if (state.level === "careful") {
    if (state.highlight !== null) tagged.add(state.highlight);
    for (const sign of state.signs) {
      const at = sign.note === null ? -1 : findNote(state.notes, sign.note);
      if (at >= 0) tagged.add(at);
      else if (sign.id !== state.onCard)
        own.push({ after: sign.after, note: { text: sign.reason.quote, own: false, modelIndex: null, careful: true, said: { reason: sign.reason, seen: sign.seen } } });
    }
  }
  own.sort((a, b) => a.after - b.after);
  let k = 0;
  for (let i = 0; i <= state.notes.length; i += 1) {
    while (k < own.length && Math.min(own[k].after, state.notes.length) === i) {
      out.push(own[k].note);
      k += 1;
    }
    if (i < state.notes.length) out.push({ text: state.notes[i], own: false, modelIndex: i, ...(tagged.has(i) ? { careful: true } : {}) });
  }
  return out;
}

/**
 * What the saved call records at the end (#85). `falseAlarm` is true only if
 * the person pressed "This is a false alarm" and the level did not rise again
 * afterwards; the warning signs heard before the press are kept. The verdict
 * stays the highest level reached; screens show a false alarm as Be careful.
 */
export function callOutcome(state: LevelState): { verdict: Level; reasons: Reason[]; moreReasons?: number; falseAlarm: boolean; checked?: boolean; checkedUpTo?: number } {
  const dismissed = state.dismissedAt !== null && state.level === "ok";
  const all = dismissed && state.reasonsAtDismiss.length ? state.reasonsAtDismiss : everyReason(state.reasons, state.signs, state.level === "stop");
  return {
    verdict: state.highest,
    reasons: all.slice(0, MOST_REASONS),
    // How many didn't fit in the list (designer, PR 484); none: not set.
    moreReasons: Math.max(0, all.length - MOST_REASONS) + (state.uncounted ?? 0) || undefined,
    falseAlarm: dismissed,
    // Issue 378: remember that a check answered, so a saved "ok" is never shown for a call
    // that was never checked. Omitted when none answered, so an earlier true is kept.
    ...(state.notesSeq >= 0 ? { checked: true } : {}),
    // How far that answered check reached. Omitted when none answered, or after a reload
    // that rebuilt the level state, so the record keeps the reach it already stored.
    ...(state.notesSeq >= 0 && state.judgedLength !== undefined ? { checkedUpTo: state.judgedLength } : {}),
  };
}
