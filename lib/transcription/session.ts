// The browser half of live transcription (#3, reused by #20).
//
// Given an audio MediaStream, this sends its SDP offer to our server,
// which opens a WebRTC connection to OpenAI realtime
// transcription, runs the client-side commit policy on the stream's level, and
// reports every server event with a performance.now() timestamp.
//
// WebRTC steps per the OpenAI realtime WebRTC guide (checked 2026-12-15):
// add the audio track, create the "oai-events" data channel, post the SDP
// offer to the server and apply its SDP answer. The dev harness alone can
// still supply a client secret for an isolated transport measurement.
//
// The secret is never put into an event, so event logs are safe to keep.

import type { Lang } from "@/lib/i18n";
import { openServerTranscription, endServerTranscription } from "./server-client";
import type { EarlyAudio } from "@/lib/listening/early-audio";
import { speakerlessContext } from "@/lib/listening/speakerless-context";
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
  /** Legacy development harness only; normal listening opens via the server. */
  secret?: string;
  lang?: Lang;
  signal?: AbortSignal;
  stream: MediaStream;
  /** Sound held since the microphone opened; sent first, then the microphone takes over. */
  early?: EarlyAudio | null;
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
/** The holder has no sound and the microphone could not replace it (issue 415). */
export const EARLY_AUDIO_LOST = "early-audio-lost";
/** How long the SDP exchange may take before the start fails (a slow or stalled network). */
export const SDP_TIMEOUT_MS = 15_000;
/** How long the data channel may take to open after the session starts. */
export const OPEN_TIMEOUT_MS = 15_000;

export async function startTranscriptionSession(options: StartOptions): Promise<TranscriptionSession> {
  const events: TimedEvent[] = [];
  const emit = (event: TimedEvent) => {
    events.push(event);
    options.onEvent?.(event);
  };
  const client = (type: string, data?: unknown) => emit({ t: performance.now(), from: "client", type, data });

  const pc = new RTCPeerConnection();
  const track = options.stream.getAudioTracks()[0];
  if (!track) {
    pc.close();
    throw new Error("The stream has no audio track.");
  }
  const early = options.early ?? null;
  const sender = pc.addTrack(early ? early.stream.getAudioTracks()[0] : track, early ? early.stream : options.stream);
  const dc = pc.createDataChannel("oai-events");

  let live = false;
  let closedByUs = false;
  let closedReported = false;

  dc.onmessage = (message) => {
    if (closedByUs) return;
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
  const closedByThem = () => {
    if (!live || closedByUs || closedReported) return;
    // A channel closed by a failed or dropped connection is a connection problem
    // (listen.ts shows c or d with Try again), not the session ending by itself.
    if (pc.connectionState === "failed" || pc.connectionState === "disconnected") return;
    closedReported = true;
    client("session-closed");
    options.onClosed?.();
  };
  dc.onclose = () => {
    if (!live || closedByUs || closedReported) return;
    // Let a connection-state change that caused the close arrive first (for example failed).
    setTimeout(closedByThem, 0);
  };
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

  let openedTimer: ReturnType<typeof setTimeout> | undefined;
  let armOpenTimeout: () => void = () => {};
  let pass: string | undefined;
  let closeRequested = false;
  let closeOnPageHide: (()=>void) | undefined;
  let rejectOpening: (error: Error) => void = () => {};
  const opened = new Promise<void>((resolve, reject) => {
    rejectOpening = reject;
    dc.onopen = () => {
      if (openedTimer) {
        clearTimeout(openedTimer);
        openedTimer = undefined;
      }
      resolve();
    };
    armOpenTimeout = () => {
      openedTimer = setTimeout(() => {
        openedTimer = undefined;
        reject(new Error("The data channel did not open within 15 s."));
      }, OPEN_TIMEOUT_MS);
    };
    if (options.secret) armOpenTimeout();
  });
  // While the SDP exchange is still pending this rejection must not go unhandled.
  void opened.catch(() => {});

  const removeTrackListeners = () => {
    track.removeEventListener("ended", onEnded);
    track.removeEventListener("mute", onMute);
    track.removeEventListener("unmute", onUnmute);
  };

  // Pending attempts own no established connection. Close their local RTC
  // immediately, while the outstanding server response can still be collected
  // and any late call pass sent back to the end route.
  const cancelOpening = () => {
    closedByUs = true;
    early?.close();
    if (pass) void endServerTranscription(pass);
    dc.close();
    pc.close();
    rejectOpening(new Error("Transcription start cancelled"));
  };
  const leaveOpening = () => { track.stop(); cancelOpening(); };
  options.signal?.addEventListener("abort", cancelOpening, { once: true });
  window.addEventListener("pagehide", leaveOpening);
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    if (options.signal?.aborted) throw new Error("Transcription start cancelled");
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (options.secret) {
      const sdpController = new AbortController();
      let sdpTimer: ReturnType<typeof setTimeout> | undefined;
      const sdpTimeout = new Promise<never>((_, reject) => {
        sdpTimer = setTimeout(() => {
          sdpController.abort();
          reject(new Error("The WebRTC connection timed out."));
        }, SDP_TIMEOUT_MS);
      });
      let response: Response;
      try {
        response = await Promise.race([
          fetch(CALLS_URL, {
            method: "POST",
            body: offer.sdp,
            headers: { Authorization: `Bearer ${options.secret}`, "Content-Type": "application/sdp" },
            signal: sdpController.signal,
          }),
          sdpTimeout,
        ]);
      } catch (error) {
        throw new Error(`WebRTC SDP exchange failed: ${(error as Error)?.message ?? String(error)}`);
      } finally {
        if (sdpTimer) clearTimeout(sdpTimer);
      }
      if (!response.ok) {
        throw new Error(`WebRTC SDP exchange failed: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
      }
      await pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
    } else {
      const response = await openServerTranscription(offer.sdp ?? "", options.lang, options.signal);
      pass = response.pass;
      if (options.signal?.aborted || closedByUs) throw new Error("Transcription start cancelled");
      armOpenTimeout();
      await pc.setRemoteDescription({ type: "answer", sdp: response.sdp });
    }
    await opened;
    live = true;
    client("data-channel-open");

    // Client-side commit policy on the stream's RMS level.
    const policy = createCommitPolicy(options.policy);
    ctx = speakerlessContext();
    const audioCtx = ctx;
    let source = audioCtx.createMediaStreamSource(early ? early.stream : options.stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    // Send the microphone itself from here on. One more try if the browser refuses.
    const sendMicrophone = async (): Promise<boolean> => {
      let deadline: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      const timeout = new Promise<boolean>((resolve) => {
        deadline = setTimeout(() => {
          timedOut = true;
          resolve(false);
        }, 2000);
      });
      const switched = async (): Promise<boolean> => {
        try {
          await sender.replaceTrack(track).catch(() => {
            if (timedOut || closedByUs) throw new Error("microphone switch ended");
            return sender.replaceTrack(track);
          });
        } catch {
          return false;
        }
        if (closedByUs || closedReported || pc.connectionState === "closed") return true;
        source.disconnect();
        source = audioCtx.createMediaStreamSource(options.stream);
        source.connect(analyser);
        early?.close();
        client("early-audio-sent");
        return true;
      };
      try {
        return await Promise.race([switched(), timeout]);
      } finally {
        if (deadline) clearTimeout(deadline);
      }
    };
    if (early && !early.started()) {
      // Nothing reached the holder. If the switch fails too, the call would be silent
      // under "Listening": fail the start instead, so the person sees Try again.
      if (!(await sendMicrophone())) throw new Error(EARLY_AUDIO_LOST);
    } else {
      early?.release((passing) => {
        // Caught up, in a quiet moment. If the switch fails, a holder that still passes
        // sound carries on; one that stopped would be silent, so say the call is cut off.
        void sendMicrophone().then((sent) => {
          if (!sent && !passing && !closedByUs) client(EARLY_AUDIO_LOST);
        });
      });
    }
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

    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
      const rms = Math.sqrt(sum / samples.length);
      const now = performance.now();
      options.onLevel?.(rms, now);
      const reason = policy.step(rms, now);
      if (reason) send(reason);
    }, options.levelIntervalMs ?? 20);

    if (closedByUs || options.signal?.aborted) throw new Error("Transcription start cancelled");
    options.signal?.removeEventListener("abort", cancelOpening);
    window.removeEventListener("pagehide", leaveOpening);
    const close = () => {
      if (closeRequested) return;
      closeRequested = true;
      closedByUs = true;
      removeTrackListeners();
      if (closeOnPageHide) window.removeEventListener("pagehide", closeOnPageHide);
      if (timer) clearInterval(timer);
      if (openedTimer) clearTimeout(openedTimer);
      const audio = ctx;
      if (audio && audio.state !== "closed") void audio.close().catch(() => {});
      early?.close();
      const finish = () => { dc.close(); pc.close(); };
      if (pass) {
        // The old sender must not duplicate audio during a reconnect.
        try { void sender?.replaceTrack?.(null).catch(()=>{}); } catch {}
        void endServerTranscription(pass).finally(finish);
      }
      else finish();
    };
    closeOnPageHide = () => { track.stop(); close(); };
    window.addEventListener("pagehide", closeOnPageHide);
    return {
      events,
      commit,
      track,
      resume() {
        // "suspended" in Chrome, "interrupted" in Safari; resume() on a running context does nothing.
        const audio = ctx;
        if (!audio || audio.state === "closed") return;
        client("audio-resume", { state: audio.state });
        void audio.resume().catch(() => {});
      },
      close,
    };
  } catch (error) {
    // A failed start must not leave a connection, timer or microphone listener behind.
    closedByUs = true;
    options.signal?.removeEventListener("abort", cancelOpening);
    window.removeEventListener("pagehide", leaveOpening);
    if (closeOnPageHide) window.removeEventListener("pagehide", closeOnPageHide);
    if (pass) void endServerTranscription(pass);
    if (openedTimer) clearTimeout(openedTimer);
    if (timer) clearInterval(timer);
    early?.close();
    removeTrackListeners();
    try {
      dc.close();
    } catch {
      // already closed
    }
    try {
      pc.close();
    } catch {
      // already closed
    }
    const audio = ctx;
    if (audio && audio.state !== "closed") void audio.close().catch(() => {});
    throw error;
  }
}
