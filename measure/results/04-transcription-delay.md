# Slice 04 results: how far behind the call does the text run? (#3)

## Verdict

**Within target in this test, by a clear margin.** On the §9 sample call streamed in real time, `gpt-live-transcribe` delivered each line's **completed text 1.30 s after the line ended at p90**, against a 2 s target. The worst of 20 lines was 1.32 s. A line's last word first appeared in the streamed text 0.83 s after the line ended (p90).

All three trigger phrases the scam check quotes ("cut off today", "install AnyDesk", "Read me the code") arrived **verbatim in 5 of 5 runs**. Every line's last word arrived in every run.

**Speaker labels: none.** The service returned no speaker or diarization field on a two-voice call. That matches the docs ("`gpt-live-transcribe` doesn't return … speaker labels"). The app uses no labels, which packet §8 already allows.

**This is a best case.** The audio is clean synthetic speech fed straight into the WebRTC track, from a server with a steady connection. The list under "Not measured" is what would make it worse. The first item, a real phone speaker into a real device microphone, is the one that matters most.

## The numbers

5 full real-time runs of `fixtures/sample-call` (packet §9, four lines, 21.8 s), with the commit policy below. All 20 lines measured.

| | Median | p90 | Worst |
|---|---|---|---|
| **Completed delay** (finished text, used for the verdict) | 1096 ms | **1298 ms** | 1315 ms |
| Delta delay (the line's last word first streams in) | 704 ms | 831 ms | 851 ms |

Per line (ms after the line's audio ends):

| Line | Speaker | Last word | Delta median / p90 | Completed median / p90 / worst |
|---|---|---|---|---|
| 0 "…cut off today." | Caller | today | 711 / 809 | 1106 / 1276 / 1276 |
| 1 "Oh dear." | You | dear | 552 / 637 | 1081 / 1261 / 1261 |
| 2 "…so I can fix it." | Caller | it | 832 / 851 | 1222 / 1301 / 1301 |
| 3 "…in the next ten minutes." | Caller | minutes | 704 / 786 | 1096 / 1315 / 1315 |

### A second commit window (reported beside the policy, not instead of it)

The same 5 runs with a **400 ms** silence window:

- completed delay: median 1020, **p90 1124**, worst 1192 ms;
- delta delay: median 627, p90 846, worst 920 ms;
- all words and all triggers arrived in 5/5 runs.

The shorter window saves about 0.17 s at p90. That is less than the 0.2 s cut from the window, because the server's own finishing time varies. Choosing the window is #20's call: a shorter one cuts delay, but risks committing in the middle of a pause in natural speech, which these clean recordings can't show.

## How it was measured

- **Same path as the app.** Node mints a short-lived client secret (`lib/server/realtime-secret.ts`, `POST /v1/realtime/client_secrets`, session `type: "transcription"`, model `gpt-live-transcribe`). A dev-only page (`/mycallhelper/dev/transcription-harness`, 404 in production) runs in real headless Chromium. It decodes the fixture, plays it in real time through Web Audio into a `MediaStream`, and streams it over **WebRTC** (`lib/transcription/session.ts`): the SDP offer goes to `/v1/realtime/calls`, and events arrive on the `oai-events` data channel. #20 will hand the same session the microphone instead.
- **Commit policy** (`lib/transcription/commit-policy.ts`). The model has no server-side voice detection, so the client sends `input_audio_buffer.commit`. The rule: commit after **600 ms** below the silence threshold (RMS 0.01, about −40 dBFS), or after **8 s** of continuous speech, whichever comes first. It commits only if speech has been heard since the last commit. The delay includes the 600 ms wait by construction. The harness does not commit at the script's known line ends, which would flatter the number.
- **The clock.** Every delay is measured from the audio clock, mapped to `performance.now()` with `AudioContext.getOutputTimestamp()` once playback is running. My first attempt computed the start at `source.start()`. Headless Chromium's audio clock starts about 2 s late, so that anchor was early by about 2 s, which inflated every delay and made one last word look lost. It was fixed before any of the runs above. **Each run checks the anchor independently:** an analyser on the source first heard sound 318–327 ms after the anchor in all 10 runs, against the fixture's speech start of 300 ms. The difference is the analyser's detection window.
- **Definitions (from the plan):**
  - *Delta delay:* when the line's last word first appears in the accumulated streamed text, minus the line's end.
  - *Completed delay:* when the `completed` event arrives for the item holding that word, minus the line's end.
  - Words: lowercase, punctuation stripped, numbers as words. Each line's last word must come after the previous line's match.
  - Line ends are exact, from sample counts: the fixture trims each spoken clip to its real speech and joins lines with exactly 600 ms of silence.
  - The arithmetic is covered by `tests/16-transcription-logic.spec.ts`.
- **Raw logs:** every server event, timestamped, for every run, is in `measure/results/04-runs/`, so any delay can be recomputed. The per-line table above was recomputed from those files and matches the harness's own summary.
- **End of call:** the harness commits once more when the audio ends, as the app will on "Stop listening" or "I hung up". The session skips that commit if nothing has been heard since the last one. The server rejects a commit of under 100 ms of audio (`input_audio_buffer_commit_empty`), which the first version provoked.

## Speaker labels

The label run used its own fixture, `fixtures/label-call`: a fictional doctor's-office reminder with 8 alternating turns and two clearly different synthetic voices. Result:

- No speaker or diarization field appeared in any server event.
- The transcript was word-perfect, apart from "Centre" written as "Center".
- It came back as plain text with no indication of who spoke.

The docs say this model returns no speaker labels. **The answer for the app is "no labels"** (§8). Slice 05's check was already measured on unlabelled text.

## Not measured

- **A real phone on speaker into a real device microphone:** speakerphone compression, room echo, background noise, and the person talking over the caller. Accuracy and delay on this clean synthetic audio are a best case. Measure it on the target iPad before launch.
- **iPad Safari's WebRTC stack.** These runs used headless Chromium.
- **Mobile or home Wi-Fi jitter.** These runs went from an Oracle cloud server with a steady connection.
- **A long call:** session limits over 10+ minutes, and how the delay behaves as a session runs on.
- **A caller who never pauses,** so that only the 8 s cap commits. The fixture's lines all end in a pause.
- **Real voices and accents,** including older or quieter voices.
- **French and Spanish** (#14).
- **Speaker labels with a single microphone near a speakerphone.** Moot here, because the model returns none.

## Fixtures

- `fixtures/sample-call/`: §9 verbatim, voices `cedar` (Caller) and `marin` (You), `gpt-4o-mini-tts`, 24 kHz 16-bit mono WAV, with exact per-line start and end times.
- `fixtures/label-call/`: a fictional doctor's-office reminder, used for the label run only.
- Both were generated once by `measure/sample-call/generate.ts` and committed. Measurement runs never regenerate them.

## Before and after

- **Before:** no transcription number, and no harness.
- **After:** the table above, plus a reusable harness. #20 reuses `lib/server/realtime-secret.ts`, `lib/transcription/session.ts` and `lib/transcription/commit-policy.ts`.
