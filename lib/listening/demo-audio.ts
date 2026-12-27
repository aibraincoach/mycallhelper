// Production sample-call audio (#23, #248): same Web Audio → MediaStream graph
// as dev fixtures, plus a connection to AudioContext.destination so the demo
// plays out loud. Only the demo sample connects to the speakers: the real
// microphone path never touches an AudioContext (§1 rule 3).

import { AudioSourceError, type AudioSource } from "./audio-source";

export const DEMO_SAMPLE_WAV_PATH = "/demo/sample-call.wav";

/**
 * #80: how long the sample's audio may take to start once the WAV is ready.
 * A browser keeps audio suspended until the person presses something; past
 * this the person gets the "Something went wrong on our side" screen (§4.8 d)
 * instead of an endless wait.
 */
export const DEMO_AUDIO_START_LIMIT_MS = 5_000;

/** Extra wait after the recording's length before the clock backstop closes a sample whose ended event never came. */
export const DEMO_END_MARGIN_MS = 15_000;
/** How many times the backstop may wait again for a paused recording. */
export const DEMO_END_REARMS = 2;

/**
 * Backstop delay. `leftSeconds` is time still left on the audio clock.
 * Null means close now. A paused recording gets the time left plus the margin, twice at most.
 */
export function nextBackstopMs(leftSeconds: number, rearms: number): number | null {
  if (leftSeconds > 0.05 && rearms < DEMO_END_REARMS) return leftSeconds * 1000 + DEMO_END_MARGIN_MS;
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * #80 Part B: the sample's AudioContext, created and resumed inside a press
 * (or on /demo when the browser allows audio without one), and kept for the
 * page session. It is never closed by a sample ending: each sample stops only
 * its own nodes, so React's double effect run in development and a second
 * sample can share it.
 */
let held: AudioContext | null = null;

/** The demo source still wired to the speakers, if any: a newer sample (or a
 *  cancel) stops and disconnects it first, so two samples never play at once. */
let active: AudioBufferSourceNode | null = null;

function forget(source: AudioBufferSourceNode): void {
  // Stopping or replacing a sample is not the recording's natural end.
  source.onended = null;
  try {
    source.stop();
  } catch {
    // already ended
  }
  source.disconnect();
  if (active === source) active = null;
}

/** iOS 17+: Web Audio obeys the mute switch unless the session is playback. */
function requestPlaybackSession(): void {
  try {
    const session = (navigator as unknown as { audioSession?: { type?: string } }).audioSession;
    if (session) session.type = "playback";
  } catch {
    // Not supported here; the default session stands.
  }
}

/** Create (once) and resume the sample's audio. Call from a click handler or /demo. Synchronous. */
export function primeDemoAudio(): AudioContext {
  if (!held || held.state === "closed") held = new AudioContext();
  requestPlaybackSession();
  void held.resume().catch(() => {});
  return held;
}

/** The held context, if one was primed in this page session. */
export function heldDemoAudio(): AudioContext | null {
  return held && held.state !== "closed" ? held : null;
}

/**
 * Open the demo sample. The caller's AbortSignal (the screen effect's cleanup)
 * cancels a mid-open sample: an aborted open never connects or starts, so a
 * React double-run or a navigation mid-fetch stays silent.
 */
export async function openDemoSampleCall(input: { signal?: AbortSignal } = {}): Promise<AudioSource> {
  const signal = input.signal;
  const aborted = () => signal?.aborted === true;
  const response = await fetch(DEMO_SAMPLE_WAV_PATH);
  if (!response.ok) throw new AudioSourceError("b", `Demo sample: HTTP ${response.status}`);
  if (aborted()) throw new AudioSourceError("b", "Demo sample: cancelled before opening");
  // The context primed in /demo or in the press; never await resume() without a limit.
  const ctx = primeDemoAudio();
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
  if (aborted()) throw new AudioSourceError("b", "Demo sample: cancelled before opening");
  const deadline = performance.now() + DEMO_AUDIO_START_LIMIT_MS;
  const timedOut = () => new AudioSourceError("d", "Demo sample: audio did not start in time");

  while (ctx.state !== "running") {
    if (performance.now() > deadline || aborted()) {
      if (aborted()) throw new AudioSourceError("b", "Demo sample: cancelled before opening");
      throw timedOut();
    }
    await sleep(25);
  }
  if (aborted()) throw new AudioSourceError("b", "Demo sample: cancelled before opening");

  // A newer sample replaces the active one: stop and disconnect it first, so
  // two samples never play out loud at once.
  if (active) forget(active);
  const dest = ctx.createMediaStreamDestination();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(dest);
  // The demo sample IS the call — play it through the device speakers too, in
  // parallel with the notes pipeline above (same clock, same start). Only this
  // module connects to ctx.destination; the microphone and fixtures never do.
  source.connect(ctx.destination);
  active = source;
  let resolveEnded!: () => void;
  const ended = new Promise<void>((resolve) => {
    resolveEnded = resolve;
  });
  let endedSettled = false;
  const markEnded = () => {
    if (endedSettled) return;
    endedSettled = true;
    resolveEnded();
  };
  source.onended = () => {
    if (active === source) markEnded();
  };
  const when = ctx.currentTime + 0.25;
  source.start(when);
  let anchor = 0;
  for (;;) {
    const ts = ctx.getOutputTimestamp();
    if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.contextTime > when + 0.05) {
      anchor = ts.performanceTime - (ts.contextTime - when) * 1000;
      break;
    }
    if (performance.now() > deadline || aborted()) {
      forget(source);
      if (aborted()) throw new AudioSourceError("b", "Demo sample: cancelled before opening");
      throw timedOut();
    }
    await sleep(10);
  }
  (window as unknown as { __fixtureAnchor?: number }).__fixtureAnchor = anchor;
  // The ended event never comes while the context is suspended. Read the audio clock.
  const endAt = when + buffer.duration;
  let rearms = 0;
  let endTimer: ReturnType<typeof setTimeout>;
  const onTimer = () => {
    const wait = nextBackstopMs(endAt - ctx.currentTime, rearms);
    if (wait !== null) {
      rearms += 1;
      endTimer = setTimeout(onTimer, wait);
      return;
    }
    markEnded();
  };
  endTimer = setTimeout(onTimer, buffer.duration * 1000 + DEMO_END_MARGIN_MS);
  return {
    stream: dest.stream,
    anchor,
    ended,
    // Issue 144: the held context is suspended in the background too.
    resume: () => {
      if (ctx.state !== "closed") void ctx.resume().catch(() => {});
    },
    stop: () => {
      clearTimeout(endTimer);
      forget(source);
    },
  };
}
