import { expect, test } from "@playwright/test";
import { createCommitPolicy, HARD_CEILING_MS, MAX_SPEECH_MS, SILENCE_MS, WORD_GAP_MS } from "../lib/transcription/commit-policy";
import { analyse, stats, words } from "../measure/transcription-stats";

// Pure-function tests for slice 04 (no browser, no API calls).

const LOUD = 0.2;
const QUIET = 0;

function feed(policy: ReturnType<typeof createCommitPolicy>, from: number, to: number, rms: number, step = 20) {
  const commits: Array<{ t: number; reason: string }> = [];
  for (let t = from; t < to; t += step) {
    const r = policy.step(rms, t);
    if (r) commits.push({ t, reason: r });
  }
  return commits;
}

test.describe("commit policy", () => {
  test("no commit before any speech, however long the silence", () => {
    const p = createCommitPolicy();
    expect(feed(p, 0, 20_000, QUIET)).toEqual([]);
    expect(p.hasPendingSpeech()).toBe(false);
  });

  test(`commits ${SILENCE_MS} ms after speech stops, once`, () => {
    const p = createCommitPolicy();
    expect(feed(p, 0, 2000, LOUD)).toEqual([]);
    expect(p.hasPendingSpeech()).toBe(true);
    const commits = feed(p, 2000, 5000, QUIET);
    expect(commits).toHaveLength(1);
    expect(commits[0].reason).toBe("silence");
    // Last loud reading at 1980 ms, so the commit is at 1980 + 600.
    expect(commits[0].t).toBe(1980 + SILENCE_MS);
    expect(p.hasPendingSpeech()).toBe(false);
  });

  test("a pause shorter than the window does not commit", () => {
    const p = createCommitPolicy();
    feed(p, 0, 1000, LOUD);
    expect(feed(p, 1000, 1000 + SILENCE_MS - 40, QUIET)).toEqual([]);
    expect(feed(p, 1000 + SILENCE_MS - 40, 3000, LOUD)).toEqual([]);
  });

  test(`continuous speech with no gap commits at the ${HARD_CEILING_MS} ms ceiling, and keeps going`, () => {
    const p = createCommitPolicy();
    const commits = feed(p, 0, 2 * HARD_CEILING_MS + HARD_CEILING_MS / 2, LOUD);
    expect(commits.map((c) => c.reason)).toEqual(["max-speech", "max-speech"]);
    expect(commits[0].t).toBe(HARD_CEILING_MS);
    expect(commits[1].t).toBe(2 * HARD_CEILING_MS);
  });

  test(`after ${MAX_SPEECH_MS} ms of speech, commits at the next word gap, not at the cap`, () => {
    const p = createCommitPolicy();
    expect(feed(p, 0, 3100, LOUD)).toEqual([]);
    // A gap starts at 3100; the commit is sent once the quiet has lasted WORD_GAP_MS.
    const commits = feed(p, 3100, 3300, QUIET);
    expect(commits).toEqual([{ t: 3100 + WORD_GAP_MS, reason: "gap" }]);
  });

  test(`a word gap before ${MAX_SPEECH_MS} does not commit`, () => {
    const p = createCommitPolicy();
    expect(feed(p, 0, 2000, LOUD)).toEqual([]);
    expect(feed(p, 2000, 2100, QUIET)).toEqual([]);
    expect(feed(p, 2100, 3000, LOUD)).toEqual([]);
    expect(p.hasPendingSpeech()).toBe(true);
  });

  test("a plain cap is the ceiling with no gap: wordGapMs huge behaves like the old cap", () => {
    const p = createCommitPolicy({ maxSpeechMs: 3000, hardCeilingMs: 3000, wordGapMs: 1e9 });
    expect(feed(p, 0, 3100, LOUD)).toEqual([{ t: 3000, reason: "max-speech" }]);
  });

  test("markCommitted clears pending speech (end-of-call commit)", () => {
    const p = createCommitPolicy();
    feed(p, 0, 500, LOUD);
    expect(p.hasPendingSpeech()).toBe(true);
    p.markCommitted();
    expect(p.hasPendingSpeech()).toBe(false);
  });
});

test.describe("delay arithmetic", () => {
  test("words: lowercase, punctuation and apostrophes stripped, numbers as words", () => {
    expect(words("It'll be cut off TODAY.")).toEqual(["itll", "be", "cut", "off", "today"]);
    expect(words("in the next 10 minutes")).toEqual(["in", "the", "next", "ten", "minutes"]);
    expect(words("a $50 credit")).toEqual(["a", "fifty", "dollar", "credit"]);
  });

  test("delta and completed delays use the line's last word and its item", () => {
    const script = [
      { speaker: "caller", text: "It'll be cut off today.", startMs: 0, endMs: 1000 },
      { speaker: "you", text: "Oh dear.", startMs: 1600, endMs: 2000 },
    ];
    const audioStart = 10_000;
    const ev = (t: number, type: string, data: object) => ({ t: audioStart + t, from: "server" as const, type, data: { type, ...data } });
    const events = [
      ev(500, "conversation.item.input_audio_transcription.delta", { item_id: "a", delta: "It'll be cut" }),
      ev(1400, "conversation.item.input_audio_transcription.delta", { item_id: "a", delta: " off today." }),
      ev(1700, "conversation.item.input_audio_transcription.completed", { item_id: "a", transcript: "It'll be cut off today." }),
      ev(2300, "conversation.item.input_audio_transcription.delta", { item_id: "b", delta: "Oh, dear." }),
      ev(2900, "conversation.item.input_audio_transcription.completed", { item_id: "b", transcript: "Oh, dear." }),
    ];
    const r = analyse(script, audioStart, events);
    expect(r.lines.map((l) => [l.lastWord, l.deltaDelayMs, l.completedDelayMs])).toEqual([
      ["today", 400, 700],
      ["dear", 300, 900],
    ]);
    expect(r.triggers["cut off today"]).toBe(true);
    expect(r.triggers["install AnyDesk"]).toBe(false);
  });

  test("a last word that never arrives is reported as missed, not as zero", () => {
    const script = [{ speaker: "caller", text: "Read me the code.", startMs: 0, endMs: 1000 }];
    const events = [
      { t: 1500, from: "server" as const, type: "conversation.item.input_audio_transcription.delta", data: { item_id: "a", delta: "Read me the" } },
    ];
    const r = analyse(script, 0, events);
    expect(r.lines[0].deltaDelayMs).toBeNull();
    expect(r.lines[0].completedDelayMs).toBeNull();
  });

  test("'any desk' is a miss for the AnyDesk trigger", () => {
    const script = [{ speaker: "caller", text: "install AnyDesk", startMs: 0, endMs: 1000 }];
    const events = [
      { t: 1500, from: "server" as const, type: "conversation.item.input_audio_transcription.completed", data: { item_id: "a", transcript: "Install any desk." } },
    ];
    expect(analyse(script, 0, events).triggers["install AnyDesk"]).toBe(false);
  });

  test("stats: median, p90 and worst", () => {
    expect(stats([5, 1, 4, 2, 3, 10, 9, 8, 7, 6])).toEqual({ n: 10, median: 5, p90: 9, worst: 10 });
    expect(stats([])).toBeNull();
  });
});
