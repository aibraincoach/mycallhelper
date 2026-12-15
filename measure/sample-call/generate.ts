// Generates the two-voice audio fixtures for slice 04 (#3):
//   fixtures/sample-call/  — packet §9, verbatim (the delay measurement)
//   fixtures/label-call/   — a fictional doctor's office reminder (speaker-label run only)
//
//   set -a; . ~/.config/mycallhelper/env; set +a; node measure/sample-call/generate.ts
//
// Run once and commit the output. Measurement runs never regenerate, so every
// run uses the same audio bytes.
//
// How the timing is exact: each line is spoken by OpenAI text-to-speech
// (gpt-4o-mini-tts, raw PCM: 24 kHz, 16-bit, mono — checked against the
// current docs), trimmed to where the speech actually starts and ends (a TTS
// clip carries its own silence, which would push endMs past the real end of
// speech and flatter every delay), then joined with a fixed 600 ms of silence.
// startMs/endMs are computed from sample counts, not estimated.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const SAMPLE_RATE = 24_000;
const GAP_MS = 600; // between lines; matches the commit policy's silence window
const LEAD_MS = 300; // silence before the first line
const PAD_MS = 30; // kept around trimmed speech so no consonant is clipped
const TRIM_THRESHOLD = 400; // |sample| below this counts as silence (of 32767)
const TTS_MODEL = "gpt-4o-mini-tts";
const VOICES = { caller: "cedar", you: "marin" } as const; // clearly different voices
const INSTRUCTIONS = "Speak naturally, as one person on an ordinary phone call.";

type Speaker = keyof typeof VOICES;
type Line = { speaker: Speaker; text: string };

const ROOT = process.cwd();

function section9Lines(): Line[] {
  const packet = readFileSync(path.join(ROOT, "docs", "build-packet.md"), "utf8");
  const section = packet.slice(packet.indexOf("## 9."));
  return section
    .split("\n")
    .filter((l) => l.startsWith("> "))
    .map((l) => {
      const m = /^> (Caller|You): (.*)$/.exec(l);
      if (!m) throw new Error(`Unexpected §9 line: ${l}`);
      return { speaker: m[1] === "Caller" ? "caller" : "you", text: m[2] } as Line;
    });
}

// Fictional. Several turns each side, two clearly different speakers.
const LABEL_CALL: Line[] = [
  { speaker: "caller", text: "Good morning, this is Dana calling from Westbrook Medical Centre." },
  { speaker: "you", text: "Oh, good morning. What can I do for you?" },
  { speaker: "caller", text: "I'm calling to remind you about your eye appointment next Tuesday at ten thirty." },
  { speaker: "you", text: "Tuesday at ten thirty. Let me write that down." },
  { speaker: "caller", text: "Please bring your glasses and any eye drops you use." },
  { speaker: "you", text: "Will my eyes be dilated? I need to know if I can drive home." },
  { speaker: "caller", text: "They might be, so it's best to have someone drive you." },
  { speaker: "you", text: "All right, I'll ask my son. Thank you for calling." },
];

async function tts(text: string, voice: string, key: string): Promise<Int16Array> {
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: TTS_MODEL, voice, input: text, instructions: INSTRUCTIONS, response_format: "pcm" }),
  });
  if (!res.ok) throw new Error(`TTS HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2));
}

function trim(samples: Int16Array): Int16Array {
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]) < TRIM_THRESHOLD) start += 1;
  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) < TRIM_THRESHOLD) end -= 1;
  const pad = Math.round((PAD_MS / 1000) * SAMPLE_RATE);
  return samples.slice(Math.max(0, start - pad), Math.min(samples.length, end + 1 + pad));
}

function wav(samples: Int16Array): Buffer {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); // PCM chunk size
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(SAMPLE_RATE, 24);
  h.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  h.writeUInt16LE(2, 32); // block align
  h.writeUInt16LE(16, 34); // bits per sample
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const msToSamples = (ms: number) => Math.round((ms / 1000) * SAMPLE_RATE);
const samplesToMs = (n: number) => Math.round((n / SAMPLE_RATE) * 1000 * 10) / 10;

async function build(name: string, lines: Line[], key: string): Promise<void> {
  const parts: Int16Array[] = [new Int16Array(msToSamples(LEAD_MS))];
  let cursor = msToSamples(LEAD_MS);
  const script: Array<Line & { startMs: number; endMs: number; voice: string }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const clip = trim(await tts(line.text, VOICES[line.speaker], key));
    script.push({ ...line, voice: VOICES[line.speaker], startMs: samplesToMs(cursor), endMs: samplesToMs(cursor + clip.length) });
    parts.push(clip);
    cursor += clip.length;
    const gap = new Int16Array(msToSamples(GAP_MS));
    parts.push(gap);
    cursor += gap.length;
    console.log(`${name} line ${i}: ${line.speaker} ${samplesToMs(clip.length)} ms`);
  }
  const all = new Int16Array(cursor);
  let offset = 0;
  for (const p of parts) {
    all.set(p, offset);
    offset += p.length;
  }
  const dir = path.join(ROOT, "fixtures", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${name}.wav`), wav(all));
  writeFileSync(
    path.join(dir, "script.json"),
    JSON.stringify(
      {
        sampleRate: SAMPLE_RATE,
        format: "WAV, mono, 16-bit PCM",
        durationMs: samplesToMs(all.length),
        generator: { ttsModel: TTS_MODEL, voices: VOICES, instructions: INSTRUCTIONS, gapMs: GAP_MS, leadMs: LEAD_MS, trimThreshold: TRIM_THRESHOLD, padMs: PAD_MS },
        lines: script,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`${name}: ${samplesToMs(all.length)} ms written`);
}

const key = process.env.OPENAI_API_KEY;
if (!key) throw new Error("OPENAI_API_KEY is not set.");
await build("sample-call", section9Lines(), key);
await build("label-call", LABEL_CALL, key);
