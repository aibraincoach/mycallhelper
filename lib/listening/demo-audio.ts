// Production sample-call audio (#23): same Web Audio → MediaStream graph as
// dev fixtures, without connecting to AudioContext.destination (§1 rule 3).

import { AudioSourceError, type AudioSource } from "./audio-source";

export const DEMO_SAMPLE_WAV_PATH = "/mycallhelper/demo/sample-call.wav";

export async function openDemoSampleCall(): Promise<AudioSource> {
  const response = await fetch(DEMO_SAMPLE_WAV_PATH);
  if (!response.ok) throw new AudioSourceError("b", `Demo sample: HTTP ${response.status}`);
  const ctx = new AudioContext();
  await ctx.resume();
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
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
    await new Promise((r) => setTimeout(r, 10));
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