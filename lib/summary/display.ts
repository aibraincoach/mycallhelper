import type { Verdict } from "@/lib/db";

export const WRITING_SUMMARY = "Writing your summary…";
export const SUMMARY_FAILED =
  "I couldn't write a summary, but everything that was said is saved below.";

export const VERDICT_COPY: Record<
  Verdict,
  { heading: string; body: string; hungUpExtra?: string }
> = {
  ok: { heading: "No warning signs.", body: "Nothing in this call looked like a scam." },
  careful: {
    heading: "Be careful.",
    body: "Some things in this call were warning signs. See below.",
  },
  stop: {
    heading: "Scam warning.",
    body: "This call sounded like a scam.",
    hungUpExtra: "You hung up. Well done.",
  },
};

export function formatCallFacts(startTime: string, lengthSeconds: number): string {
  const start = new Date(startTime);
  const time = start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day =
    start.toDateString() === new Date().toDateString()
      ? "Today"
      : start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const minutes = Math.max(1, Math.round(lengthSeconds / 60));
  return `${day}, ${time} · ${minutes} minute${minutes === 1 ? "" : "s"}`;
}