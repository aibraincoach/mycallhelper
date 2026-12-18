import type { CallRecord } from "@/lib/db";
import { en, localeOf, type Messages } from "@/lib/i18n";

export type CallDayGroup = {
  heading: string;
  calls: CallRecord[];
};

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Packet §4.2 headings: Today, Yesterday, then weekday + day + month. */
export function dayHeading(date: Date, now: Date, t: Messages = en): string {
  const dayMs = 86_400_000;
  const diff = Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / dayMs);
  if (diff === 0) return t.time.today;
  if (diff === 1) return t.time.yesterday;
  return date.toLocaleDateString(localeOf(t) || "en-US", { weekday: "long", day: "numeric", month: "long" });
}

/** Newest-first groups; newest call first inside each group. */
export function groupCallsByDay(calls: CallRecord[], now = new Date(), t: Messages = en): CallDayGroup[] {
  const buckets = new Map<string, CallRecord[]>();
  const headings = new Map<string, string>();
  for (const call of calls) {
    const date = new Date(call.startTime);
    const key = String(startOfLocalDay(date));
    const heading = dayHeading(date, now, t);
    headings.set(key, heading);
    const list = buckets.get(key) ?? [];
    list.push(call);
    buckets.set(key, list);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => Number(b) - Number(a))
    .map(([key, groupCalls]) => ({
      heading: headings.get(key) ?? t.time.today,
      calls: groupCalls.sort((a, b) => b.startTime.localeCompare(a.startTime)),
    }));
}