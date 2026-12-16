import type { CallReason, Verdict } from "@/lib/db";
import { VERDICT_COPY } from "@/lib/summary/display";

export type HelperEmailComposeInput = {
  helperName: string;
  startTime: string;
  verdict: Verdict;
  reasons: CallReason[];
};

/** Packet §6 — plain language only; no transcript or notes. */
export function composeHelperEmail(input: HelperEmailComposeInput): { subject: string; text: string } {
  const subject = `${input.helperName.trim()} may have had a scam call`;
  const when = new Date(input.startTime).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const verdict = VERDICT_COPY[input.verdict];
  const lines = [
    `Call time: ${when}`,
    "",
    `${verdict.heading} ${verdict.body}`,
    "",
  ];
  for (const reason of input.reasons) {
    lines.push(`"${reason.quote}"`);
    lines.push(reason.why);
    lines.push("");
  }
  lines.push("You may want to call them.");
  return { subject, text: lines.join("\n").trim() };
}