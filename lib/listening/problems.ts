// Packet §4.8, verbatim. a, b and e happen before listening; c and d happen
// while listening, and keep the text and the timer (§4.8: "In state c or d,
// keep the notes made so far, and keep the timer running if the microphone is
// still on").

import type { ProblemKind } from "./audio-source";

export type ProblemCopy = { title: string; text: string; tryAgain: boolean };

export const PROBLEMS: Record<ProblemKind, ProblemCopy> = {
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
};

export function isProblemKind(value: string | null): value is ProblemKind {
  return value === "a" || value === "b" || value === "c" || value === "d" || value === "e";
}

/**
 * Slice 31 (#91, boards *ProblemXL): the last fit step for c and d during listening keeps
 * only the second sentence of their text, verbatim.
 */
export const PROBLEM_TEXT_SHORT = "If you're not sure about this call, hang up and call back on a number you trust.";
