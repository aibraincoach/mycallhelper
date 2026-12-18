// What the shared top bar shows while listening. The top bar lives in the
// root layout, so the listening screen tells it what to show through this
// tiny store (useSyncExternalStore), not through props.
//
// Packet §3/§4.4: while listening, the left side is the listening pill
// ("Listening · 04:12", or the sound-wave and "04:12" on phones), the "My
// calls" button is hidden so nobody leaves a call by accident, and "Stop
// listening" sits before the readability controls.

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
  /** Slice 11: sample-call demo pill copy instead of "Listening". */
  sampleDemo?: boolean;
  /**
   * Slice 47 (issue 149): a listening problem (packet §4.8 c, d or f) is on, at any level. The
   * pill shows it ("Problem · 04:12"); the card itself only shows when the screen is calm.
   */
  problem?: "c" | "d" | "f" | null;
  /**
   * Slice 47: the text of the bar's hidden status line. Set to the problem's title when a
   * problem starts during Be careful or STOP (the card is not drawn then), and again when a
   * "Try again" fails; empty otherwise.
   */
  problemAnnouncement?: string;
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
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function spokenDuration(ms: number, prefix: string): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return `${prefix}, ${m ? `${part(m, "minute")} ` : ""}${part(s, "second")}`;
}

/** "Listening, 4 minutes 12 seconds" — the phone pill's accessible name. */
export function spokenElapsed(ms: number): string {
  return spokenDuration(ms, "Listening");
}

/** Slice 47: "Problem, 4 minutes 12 seconds" — the pill's name while a problem is on. */
export function spokenProblemElapsed(ms: number): string {
  return spokenDuration(ms, "Problem");
}

/** Sample-call demo pill (artboard PhoneListenSample). */
export function spokenSampleElapsed(ms: number): string {
  return spokenDuration(ms, "Sample call");
}
