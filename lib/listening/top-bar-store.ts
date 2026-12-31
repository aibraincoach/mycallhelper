// What the shared top bar shows while listening. The top bar lives in the
// root layout, so the listening screen tells it what to show through this
// tiny store (useSyncExternalStore), not through props.
//
// Packet §3/§4.4: while listening, the left side is the listening pill
// ("Listening · 04:12", or the sound-wave and "04:12" on phones), the "My
// calls" button is hidden so nobody leaves a call by accident, and "Stop
// listening" sits before the readability controls.

import type { StartRefusal } from "@/lib/transcription/server-client";
import { en, type Messages } from "@/lib/i18n";

export type ListeningBar = {
  /** Epoch ms when listening started; the pill counts up from here. */
  startedAt: number;
  /** "Stop listening" pressed. */
  onStop: () => void;
  /** True while the call is being saved ("Saving…", packet §0 button states). */
  saving: boolean;
  /**
   * True while STOP shows: "I hung up" in the STOP panel replaces "Stop
   * listening" in the top bar, so there is only one way out (packet §4.6).
   */
  stopShowing?: boolean;
  /**
   * Issue 244: the bottom "Stop listening" button is the one shown (tall portrait layouts with
   * no problem card and no STOP); the top bar then hides its own Stop button.
   */
  bottomStop?: boolean;
  /** Slice 11: sample-call demo pill copy instead of "Listening". */
  sampleDemo?: boolean;
  /**
   * Designer connecting state (4:02Z): the session is not connected yet. No timer or pill is
   * shown; the bar says "Connecting…" and offers Cancel instead of Stop.
   */
  connecting?: boolean;
  /** A real connection or microphone recovery is currently in progress. */
  reconnecting?: boolean;
  /** True when the initial connection failed: clear the connecting bar so only the problem card shows. */
  connectFailed?: boolean;
  /** Cancel pressed while connecting: goes back to where the person came from. */
  onCancel?: () => void;
  /**
   * Slice 47 (issue 149): a listening problem (packet §4.8 c, d or f) is on, at any level. The
   * pill shows it ("Problem · 04:12"); the card itself only shows when the screen is calm.
   */
  problem?: "c" | "d" | "f" | null;
  startRefusal?: StartRefusal | null;
  refusalRestart?: boolean;
  /**
   * Issue 435: the app isn't hearing the call (microphone stopped, connection lost, listening
   * stopped itself). The pill says "Not listening". Not set when only the advice fails: the
   * words still come in then.
   */
  notHearing?: boolean;
  /** No first check has returned within the existing waiting limit. */
  notChecking?: boolean;
  /**
   * Slice 47: the text of the bar's hidden status line. Set to the problem's title when a
   * problem starts during Be careful or STOP (the card is not drawn then), and again when a
   * "Try again" fails; empty otherwise.
   */
  problemAnnouncement?: string;
  problemTitleAlreadySpoken?: boolean;
  /**
   * Slice 37 Part B (issue 225): listening stopped itself (45 minutes, 10 quiet minutes, or the
   * session closed). The pill is white with an ink edge, a still pause mark, "Stopped · 45:00",
   * and the time is frozen at stoppedElapsedMs.
   */
  stopped?: boolean;
  /** The person ended the call; the saved-call transition may still be running. */
  ended?: boolean;
  /** Navigation from the ended-call header waits for its final check and save. */
  onEndedNavigate?: (href: string) => void;
  stoppedElapsedMs?: number;
  /**
   * Issue 493: the warning level on the listening screen. Display closes when this rises.
   * Missing (other pages, or a bar set before the level is known) counts as ok.
   */
  level?: "ok" | "careful" | "stop";
};

let state: ListeningBar | null = null;
const listeners = new Set<() => void>();

export const listeningBarStore = {
  get: (): ListeningBar | null => state,
  set(next: ListeningBar | null) {
    state = next;
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

if (typeof window !== "undefined") {
  (window as unknown as { __mchListeningBarStore?: typeof listeningBarStore }).__mchListeningBarStore =
    listeningBarStore;
}

/** "04:12" for a duration in ms. Minutes keep counting past 59 ("75:03"). */
/**
 * Issue 242 designer: a note's time, without a leading zero on minutes ("0:42", "4:12",
 * "12:05"; past an hour "1:02:05") — "00:00" would read like a timer.
 */
export function formatNoteTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  // Designer 18:51Z: the timer reads "0:13", not "00:13" (minutes still count past 59).
  return `${m}:${String(s).padStart(2, "0")}`;
}

function spokenDuration(ms: number, prefix: string, t: Messages): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return t.time.spokenElapsed(prefix, Math.floor(total / 60), total % 60);
}

/** "Listening, 4 minutes 12 seconds" — the phone pill's accessible name. */
export function spokenElapsed(ms: number, t: Messages = en): string {
  return spokenDuration(ms, t.topBar.spokenListening, t);
}

/** Slice 37 Part B: "Stopped, 45 minutes 0 seconds" — the pill's name while stopped. */
export function spokenStoppedElapsed(ms: number, t: Messages = en): string {
  return spokenDuration(ms, t.topBar.spokenStopped, t);
}

/** Slice 47: "Problem, 4 minutes 12 seconds" — the pill's name while a problem is on. */
export function spokenProblemElapsed(ms: number, t: Messages = en): string {
  return spokenDuration(ms, t.topBar.spokenProblem, t);
}

/** Sample-call demo pill (artboard PhoneListenSample). */
export function spokenSampleElapsed(ms: number, t: Messages = en): string {
  return spokenDuration(ms, t.topBar.spokenSample, t);
}
