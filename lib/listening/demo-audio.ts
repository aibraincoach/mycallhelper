// Production sample-call audio (#23): same Web Audio → MediaStream graph as
// dev fixtures, without connecting to AudioContext.destination (§1 rule 3).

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

export async function openDemoSampleCall(): Promise<AudioSource> {
  const response = await fetch(DEMO_SAMPLE_WAV_PATH);
  if (!response.ok) throw new AudioSourceError("b", `Demo sample: HTTP ${response.status}`);
  const ctx = new AudioContext();
  // Never await resume() without a limit: it may not settle before a press.
  void ctx.resume().catch(() => {});
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
  const deadline = performance.now() + DEMO_AUDIO_START_LIMIT_MS;
  const timedOut = () => {
    void ctx.close().catch(() => {});
    return new AudioSourceError("d", "Demo sample: audio did not start in time");
  };

  while (ctx.state !== "running") {
    if (performance.now() > deadline) throw timedOut();
    await sleep(25);
  }

  const dest = ctx.createMediaStreamDestination();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(dest);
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
    stop: () => {
      try {
        source.stop();
      } catch {
        // already ended
      }
      void ctx.close();
    },
  };
}
