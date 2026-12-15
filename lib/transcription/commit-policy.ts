// When to send `input_audio_buffer.commit`.
//
// gpt-live-transcribe has no server-side voice detection: "Use client-side VAD
// to detect the end of speech, then send input_audio_buffer.commit" (OpenAI
// realtime-transcription guide). This is that client-side decision, as a pure
// step function fed audio levels, so it can be tested without audio and
// reused by #20 with the microphone.
//
// Policy (slice 04, settled in its plan): commit after SILENCE_MS of input
// below the silence threshold, or after MAX_SPEECH_MS of continuous speech,
// whichever comes first — and only once something has been heard since the
// last commit. The measured delay includes the silence wait by construction.

/** Input below this RMS (on a 0..1 scale) counts as silence: about -40 dBFS. */
export const SILENCE_RMS = 0.01;
/** Commit after this much silence following speech. */
export const SILENCE_MS = 600;
/** Commit anyway after this much continuous speech (a caller who never pauses). */
export const MAX_SPEECH_MS = 8000;

export type CommitPolicyOptions = {
  silenceRms?: number;
  silenceMs?: number;
  maxSpeechMs?: number;
};

export type CommitReason = "silence" | "max-speech";

export type CommitPolicy = {
  /**
   * Feed one level reading. Returns the reason to commit now, or null.
   * `nowMs` must not go backwards.
   */
  step(rms: number, nowMs: number): CommitReason | null;
  /** True if speech has been heard since the last commit (so an end-of-call commit has something to send). */
  hasPendingSpeech(): boolean;
  /** Record a commit made outside step() (for example at the end of the call). */
  markCommitted(): void;
  readonly options: Required<CommitPolicyOptions>;
};

export function createCommitPolicy(options: CommitPolicyOptions = {}): CommitPolicy {
  const opts: Required<CommitPolicyOptions> = {
    silenceRms: options.silenceRms ?? SILENCE_RMS,
    silenceMs: options.silenceMs ?? SILENCE_MS,
    maxSpeechMs: options.maxSpeechMs ?? MAX_SPEECH_MS,
  };
  let heard = false; // speech since the last commit
  let turnStartMs = 0; // when speech in this turn began
  let lastLoudMs = 0; // last reading above the threshold

  return {
    options: opts,
    hasPendingSpeech: () => heard,
    markCommitted: () => {
      heard = false;
    },
    step(rms, nowMs) {
      const loud = rms >= opts.silenceRms;
      if (loud) {
        if (!heard) {
          heard = true;
          turnStartMs = nowMs;
        }
        lastLoudMs = nowMs;
      }
      if (!heard) return null;
      let reason: CommitReason | null = null;
      if (!loud && nowMs - lastLoudMs >= opts.silenceMs) reason = "silence";
      else if (nowMs - turnStartMs >= opts.maxSpeechMs) reason = "max-speech";
      if (reason) {
        heard = false;
        // After a max-speech commit while still talking, the next turn starts now.
        if (loud) {
          heard = true;
          turnStartMs = nowMs;
        }
      }
      return reason;
    },
  };
}
