// Holds the microphone's sound while the connection opens, then plays it into the
// connection from the start. Memory only: nothing is stored, and it empties itself.
import { speakerlessContext } from "./speakerless-context";

const WORKLET = `
const CAP = 20;
registerProcessor("early-audio", class extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.open = false; this.quiet = 0; this.done = false; this.heard = false; this.port.onmessage = () => { this.open = true; }; }
  process(inputs, outputs) {
    const i = inputs[0][0], o = outputs[0][0];
    if (this.done) { if (i) o.set(i); return true; }
    if (i) { if (!this.heard) { this.heard = true; this.port.postMessage("started"); } this.q.push(i.slice()); }
    if (this.q.length > CAP * sampleRate / 128) this.q.shift();
    if (!this.open) return true;
    // Catch up by skipping quiet stretches longer than 200 ms, never speech.
    let b = this.q.shift();
    while (b && this.q.length) {
      let s = 0; for (const v of b) s += v * v;
      this.quiet = Math.sqrt(s / b.length) < 0.01 ? this.quiet + 128 / sampleRate : 0;
      if (this.quiet <= 0.2) break;
      b = this.q.shift();
    }
    if (b) o.set(b);
    if (!this.q.length) { this.done = true; this.port.postMessage("caught-up"); }
    return true;
  }
});`;

export type EarlyAudio = {
  stream: MediaStream;
  /** Has any sound reached the holder? If not, the microphone must be sent directly. */
  started(): boolean;
  /** Play what is held. `passing` is false when the engine stopped, so its stream is silent. */
  release(onDone: (passing: boolean) => void): void;
  close(): void;
};

/** null when this browser can't hold sound: the caller then sends the microphone directly, as before. */
export async function holdEarlyAudio(mic: MediaStream): Promise<EarlyAudio | null> {
  let ctx: AudioContext | null = null;
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
  try {
    ctx = speakerlessContext();
    void ctx.resume().catch(() => {});
    await ctx.audioWorklet.addModule(url);
    const audio = ctx;
    const node = new AudioWorkletNode(audio, "early-audio", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit" });
    const out = audio.createMediaStreamDestination();
    // "running" is not proof: only sound that reached the holder is (issue 415).
    let started = false;
    let caughtUp: ((passing: boolean) => void) | null = null;
    let watch: ReturnType<typeof setInterval> | null = null;
    const finish = (passing: boolean) => {
      if (watch) clearInterval(watch);
      watch = null;
      const done = caughtUp;
      caughtUp = null;
      done?.(passing);
    };
    node.port.onmessage = (e) => {
      if (e.data === "started") started = true;
      else finish(true);
    };
    audio.createMediaStreamSource(mic).connect(node);
    node.connect(out);
    return {
      stream: out.stream,
      started: () => started,
      release(onDone) {
        caughtUp = onDone;
        node.port.postMessage("open");
        // If the engine stops while it catches up, stop waiting for it.
        let clock = audio.currentTime;
        watch = setInterval(() => {
          if (audio.currentTime === clock) finish(false);
          clock = audio.currentTime;
        }, 500);
      },
      close() { if (watch) clearInterval(watch); watch = null; caughtUp = null; out.stream.getTracks().forEach((t) => t.stop()); if (audio.state !== "closed") void audio.close().catch(() => {}); },
    };
  } catch {
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
