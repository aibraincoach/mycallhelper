# Label-call audio (fictional)

A short, invented doctor's-office appointment reminder: "Dana" at "Westbrook Medical Centre" and a patient, with eight alternating turns, spoken by two synthetic voices: Caller (`cedar`) and You (`marin`). Made with OpenAI text-to-speech (`gpt-4o-mini-tts`) by `measure/sample-call/generate.ts`.

Used **only** for slice 04's speaker-label run (can the service tell Caller from You?). It is not used for the delay numbers, which come from `fixtures/sample-call/` (packet §9). Same format: mono, 16-bit PCM, 24 kHz, with per-line `startMs`/`endMs` in `script.json`.
