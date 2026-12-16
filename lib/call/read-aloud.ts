import type { CallRecord } from "@/lib/db";
import { VERDICT_COPY } from "@/lib/summary/display";

/** Plain text for speechSynthesis on the summary tab (packet §4.7). */
export function summarySpeechText(call: CallRecord): string {
  const parts: string[] = [];
  if (call.title.trim()) parts.push(call.title.trim());
  const verdict = VERDICT_COPY[call.verdict];
  parts.push(verdict.heading, verdict.body);
  if (call.verdict === "stop" && call.hungUp && verdict.hungUpExtra) parts.push(verdict.hungUpExtra);
  for (const line of call.about) if (line.trim()) parts.push(line.trim());
  for (const item of Object.keys(call.todoStates)) if (item.trim()) parts.push(item.trim());
  return parts.join(". ");
}

export type SpeechSynth = Pick<
  SpeechSynthesis,
  "speak" | "cancel" | "getVoices" | "paused" | "pending" | "speaking"
>;

export function readSummaryAloud(call: CallRecord, synth: SpeechSynth = window.speechSynthesis): () => void {
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(summarySpeechText(call));
  synth.speak(utterance);
  return () => synth.cancel();
}