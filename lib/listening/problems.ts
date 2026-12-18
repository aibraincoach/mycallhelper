// Packet §4.8, verbatim. a, b and e happen before listening; c, d and f happen
// while listening, and keep the text and the timer (§4.8: "In state c, d or f,
// keep the notes made so far, and keep the timer running if the microphone is
// still on"). f (issue 144, PM ruling 1): the phone cut the microphone off.

import type { ProblemKind } from "./audio-source";

export type ProblemCopy = { title: string; text: string; tryAgain: boolean };

/** A problem shown on the listening screen itself (the card at calm, the pill otherwise). */
export type ListeningProblemKind = "c" | "d" | "f";

export const PROBLEMS: Record<ProblemKind | "f", ProblemCopy> = {
  a: {
    title: "I can't use the microphone",
    text: "Your browser is blocking the microphone. Click the small icon to the left of the web address, choose Allow for Microphone, then press Try again.",
    tryAgain: true,
  },
  b: {
    title: "I can't find a microphone",
    text: "This computer doesn't seem to have a microphone. A laptop or tablet usually has one built in.",
    tryAgain: true,
  },
  c: {
    title: "I've lost the internet connection",
    text: "I can't give advice right now. If you're not sure about this call, hang up and call back on a number you trust.",
    tryAgain: true,
  },
  d: {
    title: "Something went wrong on our side",
    text: "I can't give advice right now. If you're not sure about this call, hang up and call back on a number you trust.",
    tryAgain: true,
  },
  e: {
    title: "This browser can't listen",
    text: "Please open this page in Chrome, Edge or Safari.",
    tryAgain: false,
  },
  f: {
    title: "The microphone stopped",
    text: "It stopped when the screen locked or you switched to another app. Press Try again to keep listening.",
    tryAgain: true,
  },
};

export function isProblemKind(value: string | null): value is ProblemKind {
  return value === "a" || value === "b" || value === "c" || value === "d" || value === "e";
}

/**
 * Slice 31 (#91, boards *ProblemXL): the last fit step for c and d during listening keeps
 * only the second sentence of their text, verbatim. Not for f: it isn't true there, so f's
 * text has no short form (slice 48 plan) and that step is skipped for it.
 */
export const PROBLEM_TEXT_SHORT = "If you're not sure about this call, hang up and call back on a number you trust.";
