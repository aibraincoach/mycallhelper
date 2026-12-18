// Packet §4.8, verbatim. a, b and e happen before listening; c and d happen
// while listening, and keep the text and the timer (§4.8: "In state c or d,
// keep the notes made so far, and keep the timer running if the microphone is
// still on").

// The words are in lib/i18n/en.ts (problems).
import { en, type Messages } from "@/lib/i18n";
import type { ProblemKind } from "./audio-source";

export type ProblemCopy = { title: string; text: string; tryAgain: boolean };

const TRY_AGAIN: Record<ProblemKind, boolean> = { a: true, b: true, c: true, d: true, e: false };

export function problemsCopy(t: Messages = en): Record<ProblemKind, ProblemCopy> {
  const copy = (kind: ProblemKind): ProblemCopy => ({ title: t.problems[kind].title, text: t.problems[kind].text, tryAgain: TRY_AGAIN[kind] });
  return { a: copy("a"), b: copy("b"), c: copy("c"), d: copy("d"), e: copy("e") };
}

export const PROBLEMS: Record<ProblemKind, ProblemCopy> = problemsCopy(en);

export function isProblemKind(value: string | null): value is ProblemKind {
  return value === "a" || value === "b" || value === "c" || value === "d" || value === "e";
}

/**
 * Slice 31 (#91, boards *ProblemXL): the last fit step for c and d during listening keeps
 * only the second sentence of their text, verbatim.
 */
export const PROBLEM_TEXT_SHORT = en.problems.textShort;
