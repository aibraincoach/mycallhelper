import type { CallRecord, Verdict } from "@/lib/db";

export const WRITING_SUMMARY = "Writing your summary…";
/** #77 R4 (design/failed-summary): the words are on the Everything-said tab, never on the Summary tab. */
export const SUMMARY_FAILED = "I couldn't write a summary of this call. Everything that was said is saved.";
export const SHOW_EVERYTHING_SAID = "Show everything that was said";
/**
 * Slice 59 (issue 180): the Summary's name editor. These move into slice 49a's dictionary
 * (lib/i18n/en.ts) when it lands. "Save changes" is Welcome's existing wording; "Cancel" and the
 * error line are PM rulings (Q1, Q2), and the designer may change the words at merge.
 */
export const SAVE_CHANGES = "Save changes";
export const CANCEL_RENAME = "Cancel";
export const RENAME_FAILED = "I couldn't save the new name. Try again.";
/**
 * Slice 52 F11: the Summary tab that shows the whole transcript. PM ruling: one name on Listening
 * and Summary, "Everything said" (large-print SPEC, Summary). Slice 49a's dictionary (lib/i18n/en.ts)
 * takes this string over at merge; the designer may change the wording then.
 */
export const EVERYTHING_SAID_TAB = "Everything said";
/** Slice 52 F12: a failed to-do tick or delete on the Summary (the same words as Welcome's SAVE_ERROR). */
export const SAVE_FAILED = "Couldn't save. Try again";
/** #77: a call where nothing was heard has no summary and nothing saved below (PM decision A). */
export const NOTHING_HEARD = "I didn't hear anything on this call.";

export const VERDICT_COPY: Record<
  Verdict,
  { heading: string; body: string; hungUpExtra?: string }
> = {
  ok: { heading: "No warning signs.", body: "Nothing in this call looked like a scam." },
  careful: {
    heading: "Be careful.",
    body: "Some things in this call were warning signs. See below.",
  },
  stop: {
    heading: "Scam warning.",
    body: "This call sounded like a scam.",
    hungUpExtra: "You hung up. Well done.",
  },
};

export function formatCallFacts(startTime: string, lengthSeconds: number): string {
  const start = new Date(startTime);
  const time = start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day =
    start.toDateString() === new Date().toDateString()
      ? "Today"
      : start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const minutes = Math.max(1, Math.round(lengthSeconds / 60));
  return `${day}, ${time} · ${minutes} minute${minutes === 1 ? "" : "s"}`;
}
/** Packet §4.7: "Always, on a scam warning". Added by the app, never by the model. */
export const BANK_TODO = "If you gave out any information, call your bank using the number on your card.";

/** Packet §4.6: the heading a call dismissed as a false alarm shows (PM decision, #85). */
export const FALSE_ALARM_HEADING = "You said this warning was a false alarm.";

/** The most generated to-dos shown after the bank to-do (packet §4.7). */
export const MAX_GENERATED_TODOS = 3;

type ShownCall = Pick<CallRecord, "verdict" | "falseAlarm">;

/**
 * The verdict every screen shows (#85). A call the person dismissed as a false
 * alarm is shown as Be careful: the app did hear warning signs, and the stored
 * verdict is kept as it was, so nothing is lost and old records need no migration.
 */
export function shownVerdict(call: ShownCall): Verdict {
  return call.falseAlarm && call.verdict !== "ok" ? "careful" : call.verdict;
}

/** The verdict card copy for the shown verdict, with the false-alarm heading swapped in. */
export function verdictCopy(call: ShownCall): { heading: string; body: string; hungUpExtra?: string } {
  const copy = VERDICT_COPY[shownVerdict(call)];
  return call.falseAlarm && call.verdict !== "ok" ? { ...copy, heading: FALSE_ALARM_HEADING } : copy;
}

/**
 * "What to do next" (#75): the bank to-do first on a Scam warning, then at most
 * three generated items, without repeating the bank sentence. Derived when
 * shown, so failed summaries and calls saved before this fix get it too.
 */
export function todoItems(call: Pick<CallRecord, "verdict" | "falseAlarm" | "todoStates">): string[] {
  const generated = Object.keys(call.todoStates ?? {})
    .filter((item) => item.trim() && item !== BANK_TODO)
    .slice(0, MAX_GENERATED_TODOS);
  return shownVerdict(call) === "stop" ? [BANK_TODO, ...generated] : generated;
}
