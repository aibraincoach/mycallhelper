// Slice 04 (#3): how far behind the call does gpt-live-transcribe text run?
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:transcription
//
// Environment:
//   TRANSCRIBE_RUNS        full real-time runs of the §9 sample call (default 5)
//   TRANSCRIBE_SILENCE_MS  commit policy silence window (default 600, the policy)
//   TRANSCRIBE_LABEL_RUN   1 to also run the label-call fixture once (default 1)
//   TRANSCRIBE_OUT         label for output files (default "policy-600")
//
// Each run: Node mints a client secret (lib/server/realtime-secret.ts); the
// dev-only harness page plays the fixture in real time through Web Audio and
// streams it over WebRTC (lib/transcription/session.ts), committing by the
// client-side policy; Node analyses the timestamped event log.

import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mintTranscriptionSecret } from "@/lib/server/realtime-secret";
import { MAX_SPEECH_MS as POLICY_MAX_SPEECH_MS } from "@/lib/transcription/commit-policy";
import { analyse, stats, TRIGGERS, type RunResult, type ScriptLine } from "./transcription-stats";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "measure", "results", "04-runs");
const RUNS = Number(process.env.TRANSCRIBE_RUNS ?? "5");
const SILENCE_MS = Number(process.env.TRANSCRIBE_SILENCE_MS ?? "600");
const MAX_SPEECH_MS = Number(process.env.TRANSCRIBE_MAX_SPEECH_MS ?? String(POLICY_MAX_SPEECH_MS)); // default: the shipped policy
const LABEL_RUN = (process.env.TRANSCRIBE_LABEL_RUN ?? "1") === "1";
const LABEL = process.env.TRANSCRIBE_OUT ?? `policy-${SILENCE_MS}`;

function fixture(name: string) {
  const dir = path.join(ROOT, "fixtures", name);
  const script = JSON.parse(readFileSync(path.join(dir, "script.json"), "utf8"));
  return { wavBase64: readFileSync(path.join(dir, `${name}.wav`)).toString("base64"), lines: script.lines as ScriptLine[] };
}

function assertNoSecrets(text: string, what: string) {
  if (/sk-[A-Za-z0-9_-]{8,}|ek_[A-Za-z0-9]{8,}|fw_[A-Za-z0-9]{12,}|bearer\s+[A-Za-z0-9._-]{8,}/i.test(text)) {
    throw new Error(`Refusing to write ${what}: it contains something that looks like a key.`);
  }
}

async function runOnce(page: import("@playwright/test").Page, name: string) {
  const { wavBase64, lines } = fixture(name);
  const secret = await mintTranscriptionSecret();
  await page.goto("/mycallhelper/dev/transcription-harness");
  await expect(page.getByTestId("harness-ready")).toBeVisible();
  await page.waitForFunction(() => typeof window.__runTranscriptionHarness === "function");
  const raw = await page.evaluate(
    (input) => window.__runTranscriptionHarness!(input),
    { secret: secret.value, wavBase64, policy: { silenceMs: SILENCE_MS, maxSpeechMs: MAX_SPEECH_MS } },
  );
  if (raw.error) throw new Error(`harness: ${raw.error}`);
  return { raw, lines, result: analyse(lines, raw.audioStart, raw.events) };
}

function fmt(v: number | null) {
  return v === null ? "MISSED" : `${v} ms`;
}

test("04 transcription delay", async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const report: string[] = [];
  const all: RunResult[] = [];
  report.push(`Slice 04 transcription delay — ${LABEL}`);
  report.push(`When: ${new Date().toISOString()}`);
  report.push(`Model: gpt-live-transcribe over WebRTC from headless Chromium on this machine`);
  report.push(`Commit policy: commit after ${SILENCE_MS} ms below the silence threshold, or after ${MAX_SPEECH_MS} ms of continuous speech`);
  report.push(`Fixture: fixtures/sample-call (packet §9, two synthetic voices, real-time playback)`);
  report.push("");

  for (let run = 1; run <= RUNS; run += 1) {
    const { raw, lines, result } = await runOnce(page, "sample-call");
    all.push(result);
    const json = JSON.stringify({ run, label: LABEL, audioStart: raw.audioStart, audioDurationMs: raw.audioDurationMs, firstLoudMs: raw.firstLoudMs, lines, events: raw.events.map((e) => ({ ...e, t: Math.round((e.t - raw.audioStart) * 10) / 10 })) }, null, 2);
    assertNoSecrets(json, `events for run ${run}`);
    writeFileSync(path.join(OUT, `events-${LABEL}-run-${run}.json`), json);
    report.push(`== run ${run}`);
    report.push(`  anchor check: sound first heard ${Math.round(raw.firstLoudMs)} ms after the anchor (fixture speech starts at ${lines[0].startMs} ms)`);
    for (const l of result.lines) {
      report.push(`  line ${l.line} (${l.speaker}, last word "${l.lastWord}"): delta ${fmt(l.deltaDelayMs)}, completed ${fmt(l.completedDelayMs)}`);
    }
    report.push(`  commits (ms after audio start): ${result.commits.map((c) => `${c.t} ${c.reason}`).join(", ")}`);
    report.push(`  triggers verbatim: ${TRIGGERS.map((t) => `"${t}" ${result.triggers[t] ? "yes" : "NO"}`).join(", ")}`);
    report.push(`  final transcript: ${result.finalTranscript}`);
    report.push("");
    console.log(`run ${run}: ${result.lines.map((l) => `${l.completedDelayMs}`).join(" / ")} ms completed`);
  }

  const delta = all.flatMap((r) => r.lines.map((l) => l.deltaDelayMs)).filter((v): v is number => v !== null);
  const done = all.flatMap((r) => r.lines.map((l) => l.completedDelayMs)).filter((v): v is number => v !== null);
  const missed = all.flatMap((r) => r.lines).filter((l) => l.completedDelayMs === null).length;
  const ds = stats(delta);
  const cs = stats(done);
  report.push(`== summary over ${RUNS} runs x ${all[0]?.lines.length ?? 0} lines`);
  report.push(`  delta delay:     n=${ds?.n}, median ${ds?.median} ms, p90 ${ds?.p90} ms, worst ${ds?.worst} ms`);
  report.push(`  completed delay: n=${cs?.n}, median ${cs?.median} ms, p90 ${cs?.p90} ms, worst ${cs?.worst} ms`);
  report.push(`  lines whose last word never arrived: ${missed}`);
  for (const t of TRIGGERS) report.push(`  "${t}" verbatim in ${all.filter((r) => r.triggers[t]).length}/${RUNS} runs`);
  report.push(`  verdict input: completed p90 ${cs?.p90} ms vs the 2000 ms target -> ${cs && cs.p90 <= 2000 ? "WITHIN" : "OVER"}`);

  if (LABEL_RUN) {
    const { raw, lines, result } = await runOnce(page, "label-call");
    const json = JSON.stringify({ label: "label-call", audioStart: raw.audioStart, lines, events: raw.events.map((e) => ({ ...e, t: Math.round((e.t - raw.audioStart) * 10) / 10 })) }, null, 2);
    assertNoSecrets(json, "the label-call events");
    writeFileSync(path.join(OUT, `events-label-call.json`), json);
    report.push("");
    report.push("== speaker labels (fixtures/label-call, one run)");
    report.push(`  speaker or diarization fields in any server event: ${result.speakerFieldsSeen.length ? result.speakerFieldsSeen.join(", ") : "none"}`);
    report.push(`  final transcript: ${result.finalTranscript}`);
  }

  const text = report.join("\n") + "\n";
  assertNoSecrets(text, "the text report");
  writeFileSync(path.join(OUT, `..`, `04-transcription-runs-${LABEL}.txt`), text);
  console.log("\n" + text);
});
