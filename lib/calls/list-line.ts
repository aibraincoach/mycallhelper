import type { CallRecord } from "@/lib/db";

const LEGACY_SNIPPET = 80;

/** One-line summary for a list row (packet §4.2). */
export function listLine(call: CallRecord & { about?: string[] }): string {
  const about = call.about ?? [];
  const first = about.find((line) => line.trim());
  if (first) return first;
  const text = call.fullText.trim();
  if (!text) return "";
  return text.length <= LEGACY_SNIPPET ? text : `${text.slice(0, LEGACY_SNIPPET)}…`;
}

/** Row title; legacy placeholder-only calls use "Call" (slice 09 PLAN). */
export function listTitle(call: CallRecord): string {
  if (call.demo) return "Sample call";
  return call.title.trim() || "Call";
}