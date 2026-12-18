import type { Verdict } from "@/lib/db";
import { en, type Messages } from "@/lib/i18n";

export type VerdictLabel = {
  text: string;
  icon: string;
  className: string;
};

const ICONS: Record<Verdict, Omit<VerdictLabel, "text">> = {
  ok: { icon: "✓", className: "verdict-ok" },
  careful: { icon: "⚠", className: "verdict-careful" },
  stop: { icon: "⛔", className: "verdict-stop" },
};

/** Packet §4.2 — icon + word, never colour alone. The words are in the dictionary (myCalls.verdict). */
export function verdictLabels(t: Messages = en): Record<Verdict, VerdictLabel> {
  return {
    ok: { text: t.myCalls.verdict.ok, ...ICONS.ok },
    careful: { text: t.myCalls.verdict.careful, ...ICONS.careful },
    stop: { text: t.myCalls.verdict.stop, ...ICONS.stop },
  };
}

export const VERDICT_LABELS: Record<Verdict, VerdictLabel> = verdictLabels(en);

export function verdictLabel(verdict: Verdict | undefined, t: Messages = en): VerdictLabel {
  return verdictLabels(t)[verdict ?? "ok"];
}