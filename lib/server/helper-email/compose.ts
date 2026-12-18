import type { CallReason, Verdict } from "@/lib/db";
import { en, localeOf, type Messages } from "@/lib/i18n";

export type HelperEmailComposeInput = {
  startTime: string;
  verdict: Verdict;
  reasons: CallReason[];
  /** The person's IANA time zone, already validated; anything else is shown in UTC. */
  timeZone?: string;
};

// The subject, opening and closing line are in lib/i18n/en.ts (email); the verdict
// sentence is the summary screen's (summary.verdict).

/** True when the runtime knows this IANA zone. */
export function validTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * "Dec 16, 2026, 8:32 PM GMT+8" in the person's zone (fixed locale), or in UTC labelled "UTC".
 * Slice 49 (issue 14): French and Spanish use their own locale's date (`locale`, from the
 * dictionary); English keeps this exact format.
 */
export function formatCallTime(startTime: string, timeZone?: string, locale?: string): string {
  const zone = validTimeZone(timeZone) ? timeZone : "UTC";
  if (locale) {
    return new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(new Date(startTime));
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).formatToParts(new Date(startTime));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  const zoneName = zone === "UTC" ? "UTC" : get("timeZoneName");
  return `${get("month")} ${get("day")}, ${get("year")}, ${get("hour")}:${get("minute")} ${get("dayPeriod")} ${zoneName}`;
}

/**
 * Packet §6 (subject and opening per the PM's decision on #74): plain language
 * only; no transcript or notes; the helper's own name never appears.
 */
export function composeHelperEmail(input: HelperEmailComposeInput, t: Messages = en): { subject: string; text: string } {
  const verdict = t.summary.verdict[input.verdict];
  const lines = [
    t.email.opening[input.verdict],
    "",
    t.email.callTime(formatCallTime(input.startTime, input.timeZone, localeOf(t))),
    "",
    `${verdict.heading} ${verdict.body}`,
    "",
  ];
  if (input.verdict !== "ok") {
    for (const reason of input.reasons) {
      lines.push(t.email.quote(reason.quote));
      lines.push(reason.why);
      lines.push("");
    }
    lines.push(t.email.mayWantToCall);
  }
  return { subject: t.email.subject[input.verdict], text: lines.join("\n").trim() };
}
