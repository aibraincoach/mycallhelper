import { en, localeOf, type Messages } from "@/lib/i18n";
import { dayHeading } from "./group-by-day";
import { formatClockTime } from "@/lib/time/clock";

/** Row meta line, e.g. "Today 11:30 · 6 min" (canvas PadLHome). */
export function formatRowMeta(startTime: string, lengthSeconds: number, now = new Date(), t: Messages = en): string {
  const date = new Date(startTime);
  const heading = dayHeading(date, now, t);
  const time = formatClockTime(date, localeOf(t));
  const minutes = Math.max(1, Math.round(lengthSeconds / 60));
  const dayPrefix = heading === t.time.today || heading === t.time.yesterday ? `${heading} ` : "";
  return t.time.rowMeta(dayPrefix, time, minutes);
}