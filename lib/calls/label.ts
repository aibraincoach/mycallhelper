import type { Verdict } from "@/lib/db";

export type VerdictLabel = {
  text: string;
  icon: string;
  className: string;
};

/** Packet §4.2 — icon + word, never colour alone. */
export const VERDICT_LABELS: Record<Verdict, VerdictLabel> = {
  ok: { text: "No warning signs", icon: "✓", className: "verdict-ok" },
  careful: { text: "Be careful", icon: "⚠", className: "verdict-careful" },
  stop: { text: "Scam warning", icon: "⛔", className: "verdict-stop" },
};

export function verdictLabel(verdict: Verdict | undefined): VerdictLabel {
  return VERDICT_LABELS[verdict ?? "ok"];
}