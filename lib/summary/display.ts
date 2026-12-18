import type { CallRecord, Verdict } from "@/lib/db";
import { en, localeOf, type Messages } from "@/lib/i18n";

// The words are in lib/i18n/en.ts (summary). These names stay for the code and
// tests that use them; screens read the dictionary from context.
export const WRITING_SUMMARY = en.summary.writing;
export const SUMMARY_FAILED = en.summary.failed;
export const SHOW_EVERYTHING_SAID = en.summary.showEverythingSaid;
export const NOTHING_HEARD = en.summary.nothingHeard;

export type VerdictCopy = { heading: string; body: string; hungUpExtra?: string };

export const VERDICT_COPY: Record<Verdict, VerdictCopy> = en.summary.verdict;

export function formatCallFacts(startTime: string, lengthSeconds: number, t: Messages = en): string {
  const start = new Date(startTime);
  const time = start.toLocaleTimeString(localeOf(t), { hour: "numeric", minute: "2-digit" });
  const day =
    start.toDateString() === new Date().toDateString()
      ? t.time.today
      : start.toLocaleDateString(localeOf(t), { weekday: "short", month: "short", day: "numeric" });
  const minutes = Math.max(1, Math.round(lengthSeconds / 60));
  return t.time.callFacts(day, time, minutes);
}
/**
 * Packet §4.7: "Always, on a scam warning". Added by the app, never by the model.
 * Also the key its checkbox state is saved under, so it must stay the same text.
 */
export const BANK_TODO = en.summary.bankTodo;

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

/** The verdict card copy for the shown verdict, with the false-alarm heading swapped in. */
export function verdictCopy(call: ShownCall, t: Messages = en): VerdictCopy {
  const copy: VerdictCopy = t.summary.verdict[shownVerdict(call)];
  return call.falseAlarm && call.verdict !== "ok" ? { ...copy, heading: t.summary.falseAlarmHeading } : copy;
}

/**
 * "What to do next" (#75): the bank to-do first on a Scam warning, then at most
 * three generated items, without repeating the bank sentence. Derived when
 * shown, so failed summaries and calls saved before this fix get it too.
 */
export function todoItems(call: Pick<CallRecord, "verdict" | "falseAlarm" | "todoStates">, t: Messages = en): string[] {
  const bank = t.summary.bankTodo;
  const generated = Object.keys(call.todoStates ?? {})
    .filter((item) => item.trim() && item !== bank)
    .slice(0, MAX_GENERATED_TODOS);
  return shownVerdict(call) === "stop" ? [bank, ...generated] : generated;
}
