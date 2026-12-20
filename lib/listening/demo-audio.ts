// Production sample-call audio (#23, #248): same Web Audio → MediaStream graph
// as dev fixtures, plus a connection to AudioContext.destination so the demo
// plays out loud. Only the demo sample connects to the speakers: the real
// microphone path never touches an AudioContext (§1 rule 3).

import { AudioSourceError, type AudioSource } from "./audio-source";

export const DEMO_SAMPLE_WAV_PATH = "/mycallhelper/demo/sample-call.wav";

/**
 * #80: how long the sample's audio may take to start once the WAV is ready.
 * A browser keeps audio suspended until the person presses something; past
 * this the person gets the "Something went wrong on our side" screen (§4.8 d)
 * instead of an endless wait.
 */
export const DEMO_AUDIO_START_LIMIT_MS = 5_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * #80 Part B: the sample's AudioContext, created and resumed inside a press
 * (or on /demo when the browser allows audio without one), and kept for the
 * page session. It is never closed by a sample ending: each sample stops only
 * its own nodes, so React's double effect run in development and a second
 * sample can share it.
 */
let held: AudioContext | null = null;

/** Create (once) and resume the sample's audio. Call from a click handler or /demo. Synchronous. */
export function primeDemoAudio(): AudioContext {
  if (!held || held.state === "closed") held = new AudioContext();
  void held.resume().catch(() => {});
  return held;
}

/** The held context, if one was primed in this page session. */
export function heldDemoAudio(): AudioContext | null {
  return held && held.state !== "closed" ? held : null;
}

export async function openDemoSampleCall(): Promise<AudioSource> {
  const response = await fetch(DEMO_SAMPLE_WAV_PATH);
  if (!response.ok) throw new AudioSourceError("b", `Demo sample: HTTP ${response.status}`);
  // The context primed in /demo or in the press; never await resume() without a limit.
  const ctx = primeDemoAudio();
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
  const deadline = performance.now() + DEMO_AUDIO_START_LIMIT_MS;
  const timedOut = () => new AudioSourceError("d", "Demo sample: audio did not start in time");

  while (ctx.state !== "running") {
    if (performance.now() > deadline) throw timedOut();
    await sleep(25);
  }

  const dest = ctx.createMediaStreamDestination();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(dest);
  // #248: the demo sample IS the call — play it through the device speakers
  // too, in parallel with the notes pipeline above (same clock, same start).
  source.connect(ctx.destination);
  (window as unknown as { __demoAudible?: boolean }).__demoAudible = true;
  const when = ctx.currentTime + 0.25;
  source.start(when);
  let anchor = 0;
  for (;;) {
    const ts = ctx.getOutputTimestamp();
    if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.contextTime > when + 0.05) {
      anchor = ts.performanceTime - (ts.contextTime - when) * 1000;
      break;
    }
    if (performance.now() > deadline) {
      try {
        source.stop();
      } catch {
        // not started
      }
      throw timedOut();
    }
    await sleep(10);
  }
  (window as unknown as { __fixtureAnchor?: number }).__fixtureAnchor = anchor;
  return {
    stream: dest.stream,
    anchor,
    // Issue 144: the held context is suspended in the background too.
    resume: () => {
      if (ctx.state !== "closed") void ctx.resume().catch(() => {});
    },
    stop: () => {
      try {
        source.stop();
      } catch {
        // already ended
      }
      // Disconnects the notes pipeline and the speakers together, so the
      // sample stops out loud on call end, Hang up, STOP-and-leave and page
      // leave — every path that calls this ends here.
      source.disconnect();
    },
  };
}
