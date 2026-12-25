import type { CallRecord } from "@/lib/db";

/**
 * Issue 420: a call the app heard no words of (empty word-for-word text and no
 * notes). Worked out when shown, so old calls change too — including ones left
 * by Cancel, Go back, or the browser's Back button while connecting.
 */
export function heardNothing(call: Pick<CallRecord, "fullText" | "notes">): boolean {
  return !(call.fullText ?? "").trim() && (call.notes ?? []).length === 0;
}
