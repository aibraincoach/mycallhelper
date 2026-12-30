import type { CallRecord } from "@/lib/db";
import { en, localeOf, messages, type Messages } from "@/lib/i18n";
import { heardNothing, lostCallWords } from "@/lib/calls/heard-nothing";
import { isQuoteInText } from "@/lib/server/scam-check/rules";
import { partlyChecked, shownVerdict, todoItems, uncheckedCall, verdictCopy } from "@/lib/summary/display";

/**
 * Plain text for speechSynthesis on the summary tab (packet §4.7), in screen
 * order: title, verdict, what the call was about, warning signs (quote and
 * reason), what to do next. Uses the same shown verdict as the screen (#85).
 */
export function summarySpeechText(call: CallRecord, t: Messages = en): string {
  if (lostCallWords(call)) return "";
  const parts: string[] = [];
  const shown = shownVerdict(call);
  if (call.title.trim()) parts.push(call.title.trim());
  // Issue 420: a call with no words reads the new heading and line, not the verdict.
  if (shown === "ok" && heardNothing(call)) {
    parts.push(t.summary.noWords.heading, t.summary.noWords.line, t.summary.noWords.tip);
    return parts.join(". ");
  }
  // Issue 378: words heard but never checked: the heading and line, never "No warning signs".
  if (uncheckedCall(call)) {
    parts.push(t.summary.unchecked.heading, t.summary.unchecked.line);
    return parts.join(". ");
  }
  // A check answered, then later words were not checked: say that, never "No warning signs".
  if (partlyChecked(call)) {
    parts.push(t.summary.uncheckedPartly.heading, t.summary.uncheckedPartly.line);
    return parts.join(". ");
  }
  const verdict = verdictCopy(call, t, (call.reasons ?? []).some(reason => !!reason.why.trim()));
  parts.push(verdict.heading, verdict.body);
  if (shown === "stop" && call.hungUp && verdict.hungUpExtra) parts.push(verdict.hungUpExtra);
  for (const line of call.about) if (line.trim()) parts.push(line.trim());
  if (shown !== "ok")
    // Issue 384: a quote not in the call's words is never read out; the reason still is.
    for (const r of call.reasons ?? []) {
      const quote = r.quote.trim() && isQuoteInText(r.quote, call.fullText) ? `${r.quote.trim()}: ` : "";
      if (r.why.trim()) parts.push(`${quote}${r.why.trim()}`);
    }
  for (const item of todoItems(call, t)) parts.push(item);
  return parts.join(". ");
}

export type SpeechSynth = Pick<
  SpeechSynthesis,
  "speak" | "cancel" | "getVoices" | "paused" | "pending" | "speaking"
>;

/**
 * Speak the summary. `onDone` runs once when speech ends, fails or is
 * cancelled (#76), so the button can return to "Read aloud". The returned
 * function stops speech.
 */
export function readSummaryAloud(
  call: CallRecord,
  onDone: () => void = () => {},
  synth: SpeechSynth = window.speechSynthesis,
  screenT: Messages = en,
): () => void {
  if (lostCallWords(call)) {
    queueMicrotask(onDone);
    return () => {};
  }
  const t = messages(call.lang ?? "en");
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(summarySpeechText(call, t));
  // Use the call language; explicitly select English when the page is in another language.
  const locale = localeOf(t) ?? (localeOf(screenT) ? "en" : undefined);
  if (locale) utterance.lang = locale;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onDone();
  };
  utterance.addEventListener("end", finish);
  utterance.addEventListener("error", finish);
  synth.speak(utterance);
  return () => {
    synth.cancel();
    finish();
  };
}
