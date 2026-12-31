import type { CallRecord, Verdict } from "@/lib/db";
import { en, LANGS, localeOf, messages, type Messages } from "@/lib/i18n";
import { heardNothing, lostCallWords } from "@/lib/calls/heard-nothing";
import { formatClockTime } from "@/lib/time/clock";
import { dayHeading } from "@/lib/calls/group-by-day";

// The words are in lib/i18n/en.ts (summary). These names stay for the code and
// tests that use them; screens read the dictionary from context.
export const WRITING_SUMMARY = en.summary.writing;
/** #77 R4 (design/failed-summary): the words are on the Everything-said tab, never on the Summary tab. */
export const SUMMARY_FAILED = en.summary.failed;
export const SHOW_EVERYTHING_SAID = en.summary.showEverythingSaid;
/**
 * Slice 59 (issue 180): the Summary's name editor. "Save changes" is Welcome's wording;
 * "Cancel" and the error line are PM rulings (Q1, Q2); all are in the dictionary.
 */
export const SAVE_CHANGES = en.welcome.saveChanges;
export const CANCEL_RENAME = en.summary.cancelRename;
export const RENAME_FAILED = en.summary.renameFailed;
/**
 * Slice 52 F11: the Summary tab that shows the whole transcript. One name on Listening
 * and Summary, "Everything said" (large-print SPEC, Summary), from the dictionary.
 */
export const EVERYTHING_SAID_TAB = en.listening.notes.tabEverything;
/** Slice 52 F12: a failed to-do tick or delete on the Summary (the same words as Welcome's SAVE_ERROR). */
export const SAVE_FAILED = en.welcome.saveError;
/** #77: a call where nothing was heard has no summary and nothing saved below (PM decision A). */
export const NOTHING_HEARD = en.summary.nothingHeard;

export type VerdictCopy = { heading: string; body: string; hungUpExtra?: string };

export const VERDICT_COPY: Record<Verdict, VerdictCopy> = en.summary.verdict;

export function formatCallFacts(startTime: string, lengthSeconds: number, t: Messages = en): string {
  const start = new Date(startTime);
  const time = formatClockTime(start, localeOf(t));
  const day = dayHeading(start, new Date(), t);
  const minutes = Math.max(1, Math.round(lengthSeconds / 60));
  return t.time.callFacts(day, time, minutes);
}
/**
 * Packet §4.7: "Always, on a scam warning". Added by the app, never by the model.
 * Older calls used the displayed sentence as the checkbox key.
 */
export const BANK_TODO = en.summary.bankTodo;
const BANK_TODO_KEY = "summary.bankTodo";
const LEGACY_BANK_TODOS = LANGS.map((lang) => messages(lang).summary.bankTodo);

export function todoKey(item: string): string {
  return LEGACY_BANK_TODOS.includes(item) ? BANK_TODO_KEY : item;
}

export function todoChecked(states: CallRecord["todoStates"], item: string): boolean {
  const key = todoKey(item);
  return states[key] ?? (key === BANK_TODO_KEY && LEGACY_BANK_TODOS.some((legacy) => states[legacy]));
}

/** Packet §4.6: the heading a call dismissed as a false alarm shows (PM decision, #85). */
export const FALSE_ALARM_HEADING = en.summary.falseAlarmHeading;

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

/**
 * Issue 378: a call that heard words but that neither a check nor the summary answered never
 * shows the green "No warning signs". A call the app heard nothing of is #420's card instead.
 * Old records with summaryFailed === false (the summary answered) keep today's words; so do
 * calls a check answered (checked). Old calls with no summary and verdict ok show as unchecked.
 */
export function uncheckedCall(
  call: Pick<CallRecord, "verdict" | "falseAlarm" | "summaryFailed" | "checked" | "checkedUpTo" | "fullText" | "notes" | "endingPending" | "endingHeardWords">,
  writing = false,
): boolean {
  // The summary is still being written: no verdict card yet, only the writing state.
  if (writing) return false;
  if (shownVerdict(call) !== "ok") return false;
  if (lostCallWords(call)) return true;
  if (heardNothing(call)) return false;
  if (call.checked === true) return false;
  return !!call.endingPending || call.summaryFailed !== false;
}

/**
 * A check answered, then later words were never checked, and the summary did not answer.
 * The white card says the call was not checked all the way through. A Be careful or STOP
 * verdict stays: this never downgrades a warning. An old record with checked and no reach
 * stays fully checked, because that reach was never recorded.
 */
export function partlyChecked(
  call: Pick<CallRecord, "verdict" | "falseAlarm" | "summaryFailed" | "checked" | "checkedUpTo" | "fullText" | "notes" | "endingPending" | "endingHeardWords">,
  writing = false,
): boolean {
  if (writing) return false;
  if (shownVerdict(call) !== "ok") return false;
  if (heardNothing(call)) return false;
  if (call.checked !== true) return false;
  if (call.endingPending || (call.endingHeardWords && call.summaryFailed === true)) return true;
  if (call.summaryFailed === false) return false;
  if (call.checkedUpTo === undefined || call.checkedUpTo >= call.fullText.length) return false;
  return true;
}

/** The verdict card copy for the shown verdict, with the false-alarm heading swapped in. */
export function verdictCopy(
  call: ShownCall & { reasons?: CallRecord["reasons"] },
  t: Messages = en,
  hasListedReasons = !!call.reasons?.length,
): VerdictCopy {
  const shown = shownVerdict(call);
  const copy: VerdictCopy = t.summary.verdict[shown];
  const body = shown === "careful" && hasListedReasons ? `${copy.body} ${t.summary.carefulSeeBelow}` : copy.body;
  return { ...copy, body, heading: call.falseAlarm && call.verdict !== "ok" ? t.summary.falseAlarmHeading : copy.heading };
}

/**
 * "What to do now" (#75): the bank to-do first on a Scam warning, then at most
 * three generated items, without repeating the bank sentence. Derived when
 * shown, so failed summaries and calls saved before this fix get it too.
 */
export function todoItems(call: Pick<CallRecord, "verdict" | "falseAlarm" | "todoStates">, t: Messages = en): string[] {
  const bank = t.summary.bankTodo;
  const generated = Object.keys(call.todoStates ?? {})
    .filter((item) => item.trim() && todoKey(item) !== BANK_TODO_KEY)
    .slice(0, MAX_GENERATED_TODOS);
  return shownVerdict(call) === "stop" ? [bank, ...generated] : generated;
}
