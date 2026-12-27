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
//   recovered()      — the connection came back by itself (issue 144)
//   micStopped()     — the phone cut the microphone off (issue 144, state f)
// window.__myCallHelperScriptStale.recovered() sends a late "recovered" from every session
// already closed (a superseded session's event after its close; the screen must ignore it).
// It is its own global because the bridge goes when the last open session closes.
//
// Issue 195: every open scripted session hears the bridge (like a microphone feeding two
// sessions), so a leaked session shows as doubled text. window.__myCallHelperScriptOpen
// counts the open sessions, and a test may set window.__myCallHelperScriptConnect: each
// connect awaits it first, so a test can hold a connect or make it fail.
//   closed()         — the session closed by itself (slice 37 Part B)
// and, before a session opens, window.__myCallHelperScriptStart (optional): awaited before the
// scripted session opens, so a test can hold the opening or make it fail (slice 37 "Start again").

import type { Hearing } from "./hearing";
import type { ListenCallbacks, Listening } from "./listen";

export type ScriptBridge = {
  completed(text: string): void;
  partial(text: string): void;
  hearing(state: Hearing): void;
  problem(kind: "c" | "d"): void;
  recovered(): void;
  micStopped(): void;
  closed(): void;
};

declare global {
  interface Window {
    __myCallHelperScript?: ScriptBridge;
    __myCallHelperScriptOpen?: number;
    __myCallHelperScriptConnect?: () => Promise<void>;
    __myCallHelperScriptStale?: { recovered(): void };
    __myCallHelperScriptStart?: () => Promise<void>;
    __myCallHelperScriptFinish?: () => Promise<void>;
  }
}

const openSessions = new Set<ListenCallbacks>();
const closedSessions = new Set<ListenCallbacks>();

export function isScriptedSource(search: string): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return new URLSearchParams(search).get("audioSource") === "script";
}

export async function startScriptedListening(callbacks: ListenCallbacks): Promise<Listening> {
  if (process.env.NODE_ENV === "production") throw new Error("No scripted listening in production.");
  // Tests: hold this connect, or make it fail (it rejects).
  if (window.__myCallHelperScriptConnect) await window.__myCallHelperScriptConnect();
  await window.__myCallHelperScriptStart?.();
  let n = 0;
  openSessions.add(callbacks);
  window.__myCallHelperScriptStale = { recovered: () => [...closedSessions].forEach((c) => c.onRecovered?.()) };
  window.__myCallHelperScriptOpen = openSessions.size;
  const each = (fn: (c: ListenCallbacks) => void) => [...openSessions].forEach(fn);
  window.__myCallHelperScript = {
    completed: (text) => {
      n += 1;
      each((c) => c.onCompleted(`script-${n}`, text));
    },
    partial: (text) => each((c) => c.onPartial(`script-${n + 1}`, text)),
    hearing: (state) => each((c) => c.onHearing(state)),
    problem: (kind) => each((c) => c.onProblem(kind)),
    recovered: () => each((c) => c.onRecovered?.()),
    micStopped: () => each((c) => c.onMicStopped?.()),
    closed: () => each((c) => c.onEnded?.()),
  };
  return {
    finish: async () => {
      await window.__myCallHelperScriptFinish?.();
    },
    resume: () => {},
    close: () => {
      if (!openSessions.delete(callbacks)) return;
      closedSessions.add(callbacks);
      window.__myCallHelperScriptOpen = openSessions.size;
      if (openSessions.size === 0) delete window.__myCallHelperScript;
    },
  };
}

/** A silent stand-in "microphone" for the scripted source: nothing is captured. */
export function scriptedStream(): MediaStream {
  return new MediaStream();
}
