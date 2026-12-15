// When to send `input_audio_buffer.commit`.
//
// gpt-live-transcribe has no server-side voice detection: "Use client-side VAD
// to detect the end of speech, then send input_audio_buffer.commit" (OpenAI
// realtime-transcription guide). This is that client-side decision, as a pure
// step function fed audio levels, so it can be tested without audio and
// reused by #20 with the microphone.
//
// Policy (slice 07, PM decision option A, 2026-12-15):
//   - after SILENCE_MS of input below the silence threshold, commit;
//   - otherwise, once continuous speech reaches MAX_SPEECH_MS (3 s), wait for
//     the next gap between words (WORD_GAP_MS of quiet) and commit there, so a
//     commit does not cut through a word (which made the service transcribe
//     fragments: "ay", "ve", and lost verbatim quotes);
//   - if no gap comes, commit anyway at HARD_CEILING_MS (4.5 s).
// Only once something has been heard since the last commit. The measured
// delay includes these waits by construction.

/** Input below this RMS (on a 0..1 scale) counts as silence: about -40 dBFS. */
export const SILENCE_RMS = 0.01;
/** Commit after this much silence following speech. */
export const SILENCE_MS = 600;
/**
 * Continuous speech after which to start looking for a gap between words.
 * From the slice 07 run-on measurement (measure/results/07-runon.md): a plain
 * 3 s cap meets D6, a plain 4 s cap clears it by only 78 ms, 8 s fails.
 */
export const MAX_SPEECH_MS = 3000;
/**
 * A gap between words: quiet for at least this long. Most word gaps in speech
 * are 20-100 ms; 40 ms (two 20 ms readings) separates them from single quiet
 * samples inside a word.
 */
export const WORD_GAP_MS = 40;
/** Commit regardless after this much continuous speech, if no gap came. */
export const HARD_CEILING_MS = 4500;

export type CommitPolicyOptions = {
  silenceRms?: number;
  silenceMs?: number;
  maxSpeechMs?: number;
  wordGapMs?: number;
  hardCeilingMs?: number;
};

export type CommitReason = "silence" | "gap" | "max-speech";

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
    wordGapMs: options.wordGapMs ?? WORD_GAP_MS,
    hardCeilingMs: options.hardCeilingMs ?? HARD_CEILING_MS,
  };
  let heard = false; // speech since the last commit
  let turnStartMs = 0; // when speech in this turn began
  let lastLoudMs = 0; // last reading above the threshold
  let quietSinceMs: number | null = null; // start of the current quiet run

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
        quietSinceMs = null;
      } else if (quietSinceMs === null) {
        quietSinceMs = nowMs;
      }
      if (!heard) return null;
      let reason: CommitReason | null = null;
      if (!loud && nowMs - lastLoudMs >= opts.silenceMs) reason = "silence";
      else if (nowMs - turnStartMs >= opts.hardCeilingMs) reason = "max-speech";
      else if (nowMs - turnStartMs >= opts.maxSpeechMs && quietSinceMs !== null && nowMs - quietSinceMs >= opts.wordGapMs) {
        reason = "gap";
      }
      if (reason) {
        heard = false;
        // After a cap commit while still talking, the next turn starts now.
        if (loud) {
          heard = true;
          turnStartMs = nowMs;
        }
        quietSinceMs = loud ? null : nowMs;
      }
      return reason;
    },
  };
}
