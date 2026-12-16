import type { CallReason, Verdict } from "@/lib/db";
import { VERDICT_COPY } from "@/lib/summary/display";

export type HelperEmailComposeInput = {
  startTime: string;
  verdict: Verdict;
  reasons: CallReason[];
  /** The person's IANA time zone, already validated; anything else is shown in UTC. */
  timeZone?: string;
};

const OPENING: Record<Verdict, string> = {
  stop: "The person who added you as their helper on My Call Helper had a phone call that sounded like a scam.",
  careful: "The person who added you as their helper on My Call Helper had a phone call with some warning signs.",
  ok: "The person who added you as their helper on My Call Helper shared a call summary.",
};

const SUBJECT: Record<Verdict, string> = {
  stop: "A possible scam call. Please check in.",
  careful: "A possible scam call. Please check in.",
  ok: "A call summary from My Call Helper",
};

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

/** "Dec 16, 2026, 8:32 PM GMT+8" in the person's zone (fixed locale), or in UTC labelled "UTC". */
export function formatCallTime(startTime: string, timeZone?: string): string {
  const zone = validTimeZone(timeZone) ? timeZone : "UTC";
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
export function composeHelperEmail(input: HelperEmailComposeInput): { subject: string; text: string } {
  const verdict = VERDICT_COPY[input.verdict];
  const lines = [
    OPENING[input.verdict],
    "",
    `Call time: ${formatCallTime(input.startTime, input.timeZone)}`,
    "",
    `${verdict.heading} ${verdict.body}`,
    "",
  ];
  if (input.verdict !== "ok") {
    for (const reason of input.reasons) {
      lines.push(`"${reason.quote}"`);
      lines.push(reason.why);
      lines.push("");
    }
    lines.push("You may want to call them.");
  }
  return { subject: SUBJECT[input.verdict], text: lines.join("\n").trim() };
}
