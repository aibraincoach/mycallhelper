// Holds the microphone's sound while the connection opens, then plays it into the
// connection from the start. Memory only: nothing is stored, and it empties itself.
import { speakerlessContext } from "./speakerless-context";

/** Served by the app itself, so the security policy can load it (issue 415). */
export const EARLY_AUDIO_WORKLET = "/early-audio-worklet.v2.js";

/** Fetch the worklet ahead of Start. Needs no permission and starts no audio. */
export function preloadEarlyAudioWorklet(): void {
  if (typeof fetch !== "function") return;
  void fetch(EARLY_AUDIO_WORKLET).catch(() => {});
}

export type EarlyAudio = {
  stream: MediaStream;
  /** Has any sound reached the holder? If not, the microphone must be sent directly. */
  started(): boolean;
  /** Play what is held. `passing` is false when the engine stopped, so its stream is silent. */
  release(onDone: (passing: boolean) => void): void;
  close(): void;
};

/** null when this browser can't hold sound: the caller then sends the microphone directly, as before. */
export async function holdEarlyAudio(mic: MediaStream, signal?: AbortSignal): Promise<EarlyAudio | null> {
  let ctx: AudioContext | null = null;
  const closeCtx = () => {
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  };
  if (signal?.aborted) return null;
  const onAbort = () => closeCtx();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    ctx = speakerlessContext();
    void ctx.resume().catch(() => {});
    await ctx.audioWorklet.addModule(EARLY_AUDIO_WORKLET);
    if (signal?.aborted || ctx.state === "closed") {
      closeCtx();
      return null;
    }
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
      close() {
        signal?.removeEventListener("abort", onAbort);
        if (watch) clearInterval(watch);
        watch = null;
        caughtUp = null;
        out.stream.getTracks().forEach((t) => t.stop());
        if (audio.state !== "closed") void audio.close().catch(() => {});
      },
    };
  } catch {
    closeCtx();
    return null;
  }
}
