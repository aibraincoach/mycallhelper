// Packet §4.8, verbatim. a, b and e happen before listening; c, d and f happen
// while listening, and keep the text and the timer (§4.8: "In state c, d or f,
// keep the notes made so far, and keep the timer running if the microphone is
// still on"). f (issue 144, PM ruling 1): the phone cut the microphone off.

// The words are in lib/i18n/en.ts (problems).
import { en, type Messages } from "@/lib/i18n";
import type { ProblemKind } from "./audio-source";

export type ProblemCopy = { title: string; text: string; tryAgain: boolean };

/** A problem shown on the listening screen itself (the card at calm, the pill otherwise). */
export type ListeningProblemKind = "c" | "d" | "f";

const TRY_AGAIN: Record<ProblemKind | "f", boolean> = { a: true, b: true, c: true, d: true, e: false, f: true };

export function problemsCopy(t: Messages = en): Record<ProblemKind | "f", ProblemCopy> {
  const copy = (kind: ProblemKind | "f"): ProblemCopy => ({
    title: t.problems[kind].title,
    text: t.problems[kind].text,
    tryAgain: TRY_AGAIN[kind],
  });
  return { a: copy("a"), b: copy("b"), c: copy("c"), d: copy("d"), e: copy("e"), f: copy("f") };
}

export const PROBLEMS: Record<ProblemKind | "f", ProblemCopy> = problemsCopy(en);

export function isProblemKind(value: string | null): value is ProblemKind {
  return value === "a" || value === "b" || value === "c" || value === "d" || value === "e";
}

/**
 * Slice 31 (#91, boards *ProblemXL): the last fit step for c and d during listening keeps
 * only the second sentence of their text, verbatim. Not for f: it isn't true there, so f's
 * text has no short form (slice 48 plan) and that step is skipped for it.
 */
export const PROBLEM_TEXT_SHORT = en.problems.textShort;
