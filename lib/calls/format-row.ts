import { dayHeading } from "./group-by-day";

/** Row meta line, e.g. "Today 11:30 · 6 min" (canvas PadLHome). */
export function formatRowMeta(startTime: string, lengthSeconds: number, now = new Date()): string {
  const date = new Date(startTime);
  const heading = dayHeading(date, now);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const minutes = Math.max(1, Math.round(lengthSeconds / 60));
  const dayPrefix = heading === "Today" || heading === "Yesterday" ? `${heading} ` : "";
  return `${dayPrefix}${time} · ${minutes} min`;
}