import { effectiveLevel, type Level } from "@/lib/server/scam-check/rules";
import type { Verdict } from "@/lib/db";

/** Stored verdict is the higher of in-call and summary levels (packet §5). */
export function mergeVerdict(inCall: Verdict, summary: Verdict): Verdict {
  return effectiveLevel(inCall as Level, summary as Level) as Verdict;
}