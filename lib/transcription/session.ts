// The browser half of live transcription (#3, reused by #20).
//
// Given a client secret (from lib/server/realtime-secret.ts) and an audio
// MediaStream, this opens a WebRTC connection to OpenAI realtime
// transcription, runs the client-side commit policy on the stream's level, and
// reports every server event with a performance.now() timestamp.
//
// WebRTC steps per the OpenAI realtime WebRTC guide (checked 2026-12-15):
// add the audio track, create the "oai-events" data channel, POST the SDP
// offer to /v1/realtime/calls with the ephemeral secret as the bearer token,
// and apply the SDP answer.
//
// The secret is never put into an event, so event logs are safe to keep.

import { createCommitPolicy, type CommitPolicyOptions, type CommitReason } from "./commit-policy";

export type TimedEvent = {
  /** performance.now() when the event was received or sent. */
  t: number;
  /** "server" = from OpenAI; "client" = something this module did. */
  from: "server" | "client";
  type: string;
  /** The server event as received (secrets never appear here). */
  data?: unknown;
};

export type TranscriptionSession = {
  /** All events so far, in order. */
  events: TimedEvent[];
  /**
   * Commit pending speech now (for example when the call ends). Skipped when
   * nothing has been heard since the last commit: the server rejects a
   * commit with under 100 ms of audio (input_audio_buffer_commit_empty).
   */
  commit(reason: string): void;
  /** The microphone track the session sends (issue 144: listen.ts checks it on return). */
  track: MediaStreamTrack;
  /**
   * Issue 144: resume the level meter's AudioContext, which a phone suspends
   * when the screen locks or the app goes to the background.
   */
  resume(): void;
  close(): void;
};

export type StartOptions = {
  secret: string;
  stream: MediaStream;
  policy?: CommitPolicyOptions;
  /** How often the level is read for the commit policy. */
  levelIntervalMs?: number;
  onEvent?: (event: TimedEvent) => void;
  /** Each level reading (RMS, 0..1) with its performance.now() time, for the hearing line. */
  onLevel?: (rms: number, nowMs: number) => void;
  /**
   * Slice 37 Part B (PM decision): the session closed without our close() (for example
   * OpenAI's own 60-minute maximum, whose behaviour is undocumented). Called once, so the
   * screen can show it as stopped rather than hang.
   */
  onClosed?: () => void;
};

const CALLS_URL = "https://api.openai.com/v1/realtime/calls";

export async function startTranscriptionSession(options: StartOptions): Promise<TranscriptionSession> {
  const events: TimedEvent[] = [];
  const emit = (event: TimedEvent) => {
    events.push(event);
    options.onEvent?.(event);
  };
  const client = (type: string, data?: unknown) => emit({ t: performance.now(), from: "client", type, data });

  const pc = new RTCPeerConnection();
  const track = options.stream.getAudioTracks()[0];
  if (!track) throw new Error("The stream has no audio track.");
  pc.addTrack(track, options.stream);
  const dc = pc.createDataChannel("oai-events");

  dc.onmessage = (message) => {
    const t = performance.now();
    let data: unknown;
    try {
      data = JSON.parse(message.data as string);
    } catch {
      data = { unparsed: String(message.data).slice(0, 500) };
    }
    const type = (data as { type?: string })?.type ?? "unknown";
    emit({ t, from: "server", type, data });
  };
  let live = false;
  let closedByUs = false;
  let closedReported = false;
  const closedByThem = () => {
    if (!live || closedByUs || closedReported) return;
    closedReported = true;
    client("session-closed");
    options.onClosed?.();
  };
  dc.onclose = closedByThem;
  pc.onconnectionstatechange = () => {
    client(`pc:${pc.connectionState}`);
    if (pc.connectionState === "closed") closedByThem();
  };
  // Issue 144: the phone can end or mute the microphone in the background.
  const onEnded = () => client("track:ended");
  const onMute = () => client("track:muted");
  const onUnmute = () => client("track:unmuted");
  track.addEventListener("ended", onEnded);
  track.addEventListener("mute", onMute);
  track.addEventListener("unmute", onUnmute);

  const opened = new Promise<void>((resolve, reject) => {
    dc.onopen = () => resolve();
    setTimeout(() => reject(new Error("The data channel did not open within 15 s.")), 15_000);
  });

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  const response = await fetch(CALLS_URL, {
    method: "POST",
    body: offer.sdp,
    headers: { Authorization: `Bearer ${options.secret}`, "Content-Type": "application/sdp" },
  });
  if (!response.ok) {
    pc.close();
    throw new Error(`WebRTC SDP exchange failed: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
  await pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
  await opened;
  live = true;
  client("data-channel-open");

  // Client-side commit policy on the stream's RMS level.
  const policy = createCommitPolicy(options.policy);
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(options.stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  const send = (reason: CommitReason | string) => {
    if (dc.readyState !== "open") return;
    dc.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
    client("commit-sent", { reason });
  };
  const commit = (reason: string) => {
    if (!policy.hasPendingSpeech()) {
      client("commit-skipped", { reason, why: "no speech since the last commit" });
      return;
    }
    policy.markCommitted();
    send(reason);
  };

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / samples.length);
    const now = performance.now();
    options.onLevel?.(rms, now);
    const reason = policy.step(rms, now);
    if (reason) send(reason);
  }, options.levelIntervalMs ?? 20);

  return {
    events,
    commit,
    track,
    resume() {
      // "suspended" in Chrome, "interrupted" in Safari; resume() on a running context does nothing.
      if (ctx.state === "closed") return;
      client("audio-resume", { state: ctx.state });
      void ctx.resume().catch(() => {});
    },
    close() {
      closedByUs = true;
      track.removeEventListener("ended", onEnded);
      track.removeEventListener("mute", onMute);
      track.removeEventListener("unmute", onUnmute);
      clearInterval(timer);
      void ctx.close();
      dc.close();
      pc.close();
    },
  };
}
