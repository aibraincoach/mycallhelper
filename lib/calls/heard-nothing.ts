import type { CallRecord } from "@/lib/db";

/**
 * Issue 420: a call the app heard no words of (empty word-for-word text and no
 * notes). Worked out when shown, so old calls change too — including ones left
 * by Cancel, Go back, or the browser's Back button while connecting.
 */
export function heardNothing(call: Pick<CallRecord, "fullText" | "notes" | "endingHeardWords">): boolean {
  return !call.endingHeardWords && !(call.fullText ?? "").trim() && (call.notes ?? []).length === 0;
}

/** Only a failed transcript write records this exact triple. Missing checked
 * on older unchecked or truly silent calls must not be mistaken for lost words.
 * If the metadata write itself fails, the evidence lasts only in page memory
 * (#587). No separate stored field is needed.
 */
export function lostCallWords(call: Pick<CallRecord, "checked" | "checkedUpTo" | "summaryFailed">): boolean {
  return call.checked === false && call.checkedUpTo === 0 && call.summaryFailed === true;
}
