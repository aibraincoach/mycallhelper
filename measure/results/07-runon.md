# Slice 07 wave A: run-on speech and the commit cap (SPEC req 3, PM decision D6)

## Question

A caller who never pauses: how long until the text the check needs has arrived, and can the commit cap be set so that STOP is not delayed — without a commit cutting through a word and losing a verbatim quote?

## D6 metric (PM decision)

On a no-pause fixture, the time from a **trigger phrase's last word being spoken** to **completed text containing the phrase verbatim** is **≤ 4 s at p90**. (Check latency is separate; wave C measures it end to end.)

## Fixture

`fixtures/runon-call/`: 36.7 s of caller speech with **no gaps**. The §9 caller lines verbatim, split so each trigger phrase ends a segment (its last word's end is exact from sample counts), then one invented 18.4 s unbroken caller turn. Synthetic voices (`cedar`), 24 kHz PCM, same generator as slice 04.

Honest caveat: the TTS clips carry two natural sentence pauses of 600 ms or more (commits at about 9.8 s and 14.9 s in the 8 s run), so not every commit is the cap's. The rest are.

## 1. Naive caps (commit at the cap), 5 runs each

| Cap | D6 median | D6 p90 | D6 worst | Triggers verbatim | Meets D6 |
|---|---|---|---|---|---|
| 8 s (slice 04's policy) | 3792 ms | **7844 ms** | 7858 ms | 15/15 | **NO** |
| 4 s | 3765 ms | 3922 ms | 3935 ms | 15/15 | yes, by 78 ms |
| 3 s | 1872 ms | 3042 ms | 3050 ms | 15/15 | yes, by ~0.95 s |

("Triggers verbatim" here is in the joined completed text. Per run: `measure/results/07-runon-runs.txt`, raw events in `07-runon/`.)

## 2. The split problem: a plain cap cuts through words

The run-on and paused runs showed 0 splits, but that was alignment luck: the audio is deterministic, so cap commits fall in the same places every run, and there they happened to land in natural pauses.

So `measure/split.measure.ts` forced the worst case: an extra commit 300 ms or 600 ms before each trigger phrase's end, at the 3 s cap, 3 runs each (18 cases). Result (`07-split-runs.txt`):

- **Verbatim in the joined text: 9/18. Inside one committed item: 3/18.**
- A commit inside a word makes the service transcribe the fragments ("ay", "ve", "Read me the") rather than rejoin the word. A commit between words is mostly harmless.
- Offset 300 ms: "cut off today" 3/3 (split across items but whole joined), "install AnyDesk" 3/3, "Read me the code" **lost 3/3**.
- Offset 600 ms: "cut off today" **lost 3/3** ("…cut off." | "ay, because…"), "install AnyDesk" 3/3 (split), "Read me the code" **lost 3/3** ("Read" | "ve me the code").

A trigger phrase lasts about 1 s. On continuous speech a 3 s plain cap fires every 3 s, so roughly a 1-in-3 chance per trigger that a commit lands inside it. **Plain 3 s fails the PM's condition.** Reported; PM chose option A.

## 3. The policy: a word-gap-aware cap (PM decision option A)

`lib/transcription/commit-policy.ts`:

- silence for **600 ms** below the threshold (RMS 0.01) → commit (`silence`);
- once continuous speech reaches **3 s**, wait for the next **gap between words** — **40 ms** of quiet (most word gaps in speech are 20–100 ms) — and commit there (`gap`);
- if no gap comes, a **hard ceiling of 4.5 s** commits anyway (`max-speech`).

The gap is detected on the same level readings the silence rule uses, so nothing new is needed in the session.

## 4. Acceptance sweep: naive vs gap-aware

`measure/results/07-sweep-runs.txt`, raw events in `07-sweep/`. Naive caps: 1 run each. Gap-aware: 5 runs (3 s start, 40 ms gap, 4.5 s ceiling).

| Criterion | Gap-aware | Naive caps (for comparison) |
|---|---|---|
| 0 commits inside a word (audio loud at the commit time) | **FAIL: 5 loud commits, 1 per run** | 2500: 8; 3000: 5; 3500: 6; 4000: 4; 4500: 4; 5000: 3; 6000: 2; 8000: 0 |
| Every trigger verbatim in the joined text | **PASS 15/15** (and 15/15 inside one item) | 3/3 at every cap (deterministic placements missed the phrases) |
| D6 p90 ≤ 4000 ms | **PASS 3066 ms** (median 2451, worst 3382) | 3000: 3042; 4000: 3922; 8000: 7844 |
| Paused §9 p90 no worse than 1350 ms | **PASS 1329 ms** (median 1171; triggers 5/5; 0 missed) | plain 3 s: 1284; 8 s baseline: 1350 |

**What the one failure is.** Every gap-aware run has exactly one loud commit: the 4.5 s hard ceiling, at about 36.4 s, inside the 18.4 s unbroken turn. From about 31.9 s the synthetic voice speaks with no quiet dip of even 20 ms for 4.5 s, so there is no gap for the policy to use and the ceiling fires inside speech. In run 1 the transcript shows the cut: "xactly what I say…" ("exactly" → "xactly"). No trigger phrase sat in that stretch, so the triggers were unaffected.

So option A meets D6 and the paused-speech bound and keeps every trigger, but the ceiling cannot guarantee a word boundary when speech has no gap.

**PM decision (23:34Z):** ship wave A with the gap-aware cap as built and record the ceiling risk. Wave B implements option C — STOP never waits for a commit: the check runs on the running text, including the in-progress turn, at most once per 2.5 s while new speech arrives, plus immediately on each completed line; a tick with no new text is skipped, and checking stops at STOP. That replaces the "only on completed lines" rule. Until then the known risk is a mid-word cut about once per 4.5 s of gap-free monologue; on this fixture no trigger phrase was hit.

## 5. Paused §9 (regression)

5 runs each, `04-transcription-runs-07-paused-cap-*.txt`:

| Policy | Completed p90 | Completed median | Triggers verbatim | Lines whose last word never arrived |
|---|---|---|---|---|
| 8 s plain (fresh baseline) | 1350 ms | 1241 ms | 15/15 | 0 |
| 3 s plain | 1284 ms | 1105 ms | 15/15 | 0 |
| Gap-aware (3 s / 4.5 s) | 1329 ms | 1171 ms | 15/15 | 0 |

## Choice

Recorded in `lib/transcription/commit-policy.ts`: `MAX_SPEECH_MS = 3000`, `WORD_GAP_MS = 40`, `HARD_CEILING_MS = 4500`.
