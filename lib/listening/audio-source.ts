// Where the listening screen's audio comes from (#20).
//
// Production: the device microphone, via getUserMedia. Failures map to the
// packet's problem screens (§4.8): blocked -> a, no microphone -> b, a browser
// that can't listen -> e.
//
// Development only: `?audioSource=fixture:<name>` plays a committed fixture
// (fixtures/<name>/<name>.wav) in real time through Web Audio into a
// MediaStream, so the real path (WebRTC, transcription, storage, screen) can be
// proven end to end with known audio. The branch sits behind
// process.env.NODE_ENV !== "production", which Next replaces at build time, so
// it is removed from the production bundle.

export type ProblemKind = "a" | "b" | "c" | "d" | "e";

export class AudioSourceError extends Error {
  constructor(public readonly kind: ProblemKind, message: string) {
    super(message);
  }
}

export type AudioSource = {
  stream: MediaStream;
  /** Stop the microphone (or the fixture). Nothing is recorded or stored. */
  stop(): void;
  /** Issue 144: resume the source's own audio (a fixture's or the sample's AudioContext) after the background. */
  resume?(): void;
  /** Fixture only: performance.now() at the audio clock's start, for timed proofs. */
  anchor?: number;
  /** Sample only: resolves once, when the recording has played to its end. Never on stop(). */
  ended?: Promise<void>;
};

/** Packet §4.8 e: this browser can't listen at all. */
export function canListen(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof RTCPeerConnection !== "undefined" &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === "function"
  );
}

/** "granted" | "prompt" | "denied" | "unknown" — whether §4.3 is needed first. */
export async function microphonePermission(): Promise<PermissionState | "unknown"> {
  try {
    const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
    return status.state;
  } catch {
    return "unknown";
  }
}

/** The microphone stream, or an AudioSourceError naming the §4.8 screen. */
export async function openMicrophone(): Promise<AudioSource> {
  if (!canListen()) throw new AudioSourceError("e", "This browser has no WebRTC or getUserMedia.");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return { stream, stop: () => stream.getTracks().forEach((t) => t.stop()) };
  } catch (error) {
    const name = (error as DOMException)?.name ?? "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      throw new AudioSourceError("a", `Microphone blocked (${name}).`);
    }
    if (name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError") {
      throw new AudioSourceError("b", `No usable microphone (${name}).`);
    }
    throw new AudioSourceError("b", `Microphone failed (${name || String(error)}).`);
  }
}

/** Development: the fixture named in ?audioSource=fixture:<name>, if any. */
export function fixtureName(search: string): string | null {
  if (process.env.NODE_ENV === "production") return null;
  const value = new URLSearchParams(search).get("audioSource");
  const m = value ? /^fixture:([a-z0-9-]+)$/.exec(value) : null;
  return m ? m[1] : null;
}

/** Development only: a fixture played in real time as if it were the microphone. */
export async function openFixture(name: string): Promise<AudioSource> {
  if (process.env.NODE_ENV === "production") throw new AudioSourceError("b", "No fixtures in production.");
  const response = await fetch(`/api/dev/fixture/${encodeURIComponent(name)}`);
  if (!response.ok) throw new AudioSourceError("b", `Fixture ${name}: HTTP ${response.status}`);
  const ctx = new AudioContext();
  await ctx.resume();
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
  const dest = ctx.createMediaStreamDestination();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(dest);
  const when = ctx.currentTime + 0.25;
  source.start(when);
  // Map the audio clock to performance.now() once it is really running
  // (slice 04: headless Chromium's audio clock starts late).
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
    resume: () => {
      if (ctx.state !== "closed") void ctx.resume().catch(() => {});
    },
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
