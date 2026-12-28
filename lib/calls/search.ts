import type { CallRecord } from "@/lib/db";

function haystack(call: CallRecord): string {
  return [call.title, ...(call.about ?? []), ...(call.notes ?? []), call.fullText ?? ""].join("\n").toLowerCase();
}

/** Client-side filter across title, about lines, notes, and fullText (packet §4.2). */
export function searchCalls(calls: CallRecord[], query: string): CallRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return calls;
  return calls.filter((call) => haystack(call).includes(q));
}