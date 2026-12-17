// Development only: a scripted stand-in for the transcription session, so
// browser tests can drive the listening screen (completed lines, the
// in-progress turn, the hearing line) without any paid call. Enabled by
// `?audioSource=script` on the listening URL, like wave A's fixture switch;
// production builds strip it (the caller checks NODE_ENV first).
//
// Tests drive it through window.__myCallHelperScript:
//   completed(text)  — one finished piece of the word-for-word text
//   partial(text)    — the turn still being spoken
//   hearing(state)   — "hearing" | "quiet"
//   problem(kind)    — the session reports §4.8 c or d (issue 150: a dropped session)

import type { Hearing } from "./hearing";
import type { ListenCallbacks, Listening } from "./listen";

export type ScriptBridge = {
  completed(text: string): void;
  partial(text: string): void;
  hearing(state: Hearing): void;
  problem(kind: "c" | "d"): void;
};

declare global {
  interface Window {
    __myCallHelperScript?: ScriptBridge;
  }
}

export function isScriptedSource(search: string): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return new URLSearchParams(search).get("audioSource") === "script";
}

export function startScriptedListening(callbacks: ListenCallbacks): Listening {
  if (process.env.NODE_ENV === "production") throw new Error("No scripted listening in production.");
  let n = 0;
  window.__myCallHelperScript = {
    completed: (text) => callbacks.onCompleted(`script-${(n += 1)}`, text),
    partial: (text) => callbacks.onPartial(`script-${n + 1}`, text),
    hearing: (state) => callbacks.onHearing(state),
    problem: (kind) => callbacks.onProblem(kind),
  };
  return {
    finish: async () => {},
    close: () => {
      delete window.__myCallHelperScript;
    },
  };
}

/** A silent stand-in "microphone" for the scripted source: nothing is captured. */
export function scriptedStream(): MediaStream {
  return new MediaStream();
}
