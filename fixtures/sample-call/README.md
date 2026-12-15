# Sample call audio (fictional)

Packet §9's sample call, verbatim, spoken by two synthetic voices: Caller (`cedar`) and You (`marin`). Made with OpenAI text-to-speech (`gpt-4o-mini-tts`) by `measure/sample-call/generate.ts`. **Fictional:** "Kevin" and the call are invented, and Public Mobile is named only because packet §9 names it.

- `sample-call.wav`: mono, 16-bit PCM, 24 kHz.
- `script.json`: each line's speaker, text, and `startMs`/`endMs`, computed from sample counts. Each clip is trimmed to its actual speech (with a 30 ms pad), and the lines are joined by exactly 600 ms of silence, so `endMs` is when the line's speech really ends.

Used by slice 04 (#3) to measure transcription delay. Generated once and committed; measurement runs never regenerate it. Synthetic voices are cleaner than a phone on speaker, so accuracy measured on this file is a best case.
