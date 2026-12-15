"use client";

import { useEffect } from "react";
import { startTranscriptionSession, type TimedEvent } from "@/lib/transcription/session";
import type { CommitPolicyOptions } from "@/lib/transcription/commit-policy";

// Plays a WAV fixture in real time through Web Audio into a MediaStream, and
// streams it to OpenAI over WebRTC exactly as the app will stream the
// microphone. Exposes one function for the measurement script.

export type HarnessResult = {
  /** performance.now() at the scheduled start of the audio: the anchor for every delay. */
  audioStart: number;
  audioDurationMs: number;
  /** Cross-check: ms after audioStart when the source's own context first heard sound. */
  firstLoudMs: number;
  events: TimedEvent[];
  error?: string;
};

declare global {
  interface Window {
    __runTranscriptionHarness?: (input: {
      secret: string;
      wavBase64: string;
      policy?: CommitPolicyOptions;
      tailMs?: number;
      /** Test only: extra commits at these ms after the anchor (to force a commit mid-phrase). */
      forceCommitsAtMs?: number[];
    }) => Promise<HarnessResult>;
  }
}

async function run(input: {
  secret: string;
  wavBase64: string;
  policy?: CommitPolicyOptions;
  tailMs?: number;
  forceCommitsAtMs?: number[];
}): Promise<HarnessResult> {
  const bytes = Uint8Array.from(atob(input.wavBase64), (c) => c.charCodeAt(0));
  const ctx = new AudioContext();
  await ctx.resume();
  const buffer = await ctx.decodeAudioData(bytes.buffer);
  const dest = ctx.createMediaStreamDestination();

  const session = await startTranscriptionSession({ secret: input.secret, stream: dest.stream, policy: input.policy });
  let error: string | undefined;
  let audioStart = 0;
  let firstLoudMs = -1;
  try {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(dest);
    const ended = new Promise<void>((resolve) => (source.onended = () => resolve()));
    // Schedule slightly ahead so the start time is exact, then map the audio
    // clock onto performance.now() for the anchor. The mapping must come from
    // getOutputTimestamp() once the clock is really running: headless
    // Chromium's audio clock starts ~2 s late, so "now + (when - currentTime)"
    // computed at start() put the anchor early and inflated every delay.
    const lead = 0.25;
    const when = ctx.currentTime + lead;
    source.start(when);
    // Wait until the output clock has passed the scheduled start, then map.
    for (;;) {
      const ts = ctx.getOutputTimestamp();
      if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.contextTime > when + 0.05) {
        audioStart = ts.performanceTime - (ts.contextTime - when) * 1000;
        break;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    // Test only: forced commits at fixed points on the audio clock.
    for (const at of input.forceCommitsAtMs ?? []) {
      const delay = audioStart + at - performance.now();
      setTimeout(() => session.commit("forced"), Math.max(0, delay));
    }
    // Independent cross-check of the anchor: when does the source's own
    // context first hear sound? (Speech starts at the fixture's first startMs.)
    const check = ctx.createAnalyser();
    check.fftSize = 512;
    source.connect(check);
    const probe = new Float32Array(check.fftSize);
    firstLoudMs = await new Promise<number>((resolve) => {
      const id = setInterval(() => {
        check.getFloatTimeDomainData(probe);
        let s = 0;
        for (const v of probe) s += v * v;
        if (Math.sqrt(s / probe.length) >= 0.01) {
          clearInterval(id);
          resolve(performance.now() - audioStart);
        }
      }, 5);
    });
    await ended;
    // End of the call: commit whatever is still pending, as the app will when
    // the person presses "Stop listening" or "I hung up".
    await new Promise((r) => setTimeout(r, 300));
    session.commit("end-of-audio");
    // The audio ends with 600 ms of silence, so the policy commits the last
    // line on its own. Then wait for the last transcript to arrive.
    const tail = input.tailMs ?? 8000;
    const deadline = performance.now() + tail;
    while (performance.now() < deadline) {
      const pending = new Set<string>();
      for (const e of session.events) {
        const d = e.data as { type?: string; item_id?: string } | undefined;
        if (d?.type === "input_audio_buffer.committed" && d.item_id) pending.add(d.item_id);
        if (d?.type === "conversation.item.input_audio_transcription.completed" && d.item_id) pending.delete(d.item_id);
      }
      const committedAny = session.events.some((e) => e.type === "input_audio_buffer.committed");
      if (committedAny && pending.size === 0 && performance.now() > audioStart + buffer.duration * 1000 + 1500) break;
      await new Promise((r) => setTimeout(r, 100));
    }
  } catch (e) {
    error = String(e);
  } finally {
    session.close();
    void ctx.close();
  }
  return { audioStart, audioDurationMs: buffer.duration * 1000, firstLoudMs, events: session.events, error };
}

export function Harness() {
  useEffect(() => {
    window.__runTranscriptionHarness = run;
    return () => {
      delete window.__runTranscriptionHarness;
    };
  }, []);
  return (
    <div>
      <h1>Transcription harness (dev only)</h1>
      <p data-testid="harness-ready">Ready.</p>
    </div>
  );
}
