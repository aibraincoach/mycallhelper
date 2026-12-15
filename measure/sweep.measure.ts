// Slice 07 wave A, the PM's acceptance sweep (option A: a word-gap-aware cap).
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:sweep
//
// Across the run-on fixture, naive caps (commit at the cap) against the
// gap-aware policy (after 3 s, commit at the next gap between words; hard
// ceiling 4.5 s). For each run:
//   - commits sent while the audio is LOUD (rms at the commit time >= the
//     silence threshold): a cut inside a word. A gap-aware commit is sent only
//     after 40 ms of quiet, so its audio at the commit time is quiet.
//   - trigger phrases verbatim in the joined completed text (what the check reads)
//   - trigger phrases inside ONE committed item
//   - D6: trigger's last word spoken -> completed text containing it.
//
// Environment: SWEEP_RUNS (gap-aware runs, default 5), SWEEP_NAIVE_CAPS.

import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mintTranscriptionSecret } from "@/lib/server/realtime-secret";
import { SILENCE_RMS } from "@/lib/transcription/commit-policy";
import { stats, words, type TimedEvent } from "./transcription-stats";

type Seg = { speaker: string; text: string; startMs: number; endMs: number; trigger?: string };

const ROOT = process.cwd();
const OUT = path.join(ROOT, "measure", "results", "07-sweep");
const RUNS = Number(process.env.SWEEP_RUNS ?? "5");
const NAIVE_CAPS = (process.env.SWEEP_NAIVE_CAPS ?? "2500,3000,3500,4000,4500,5000,6000,8000").split(",").map(Number);
// PM decision: gap-aware starts looking for a gap after 3 s, hard ceiling 4.5 s.
const GAP_START = 3000;
const CEILING = 4500;

function wavRms(): (tMs: number, halfMs?: number) => number {
  const buf = readFileSync(path.join(ROOT, "fixtures", "runon-call", "runon-call.wav"));
  const sr = buf.readUInt32LE(24);
  const dataOffset = buf.indexOf("data") + 8;
  const n = buf.readUInt32LE(dataOffset - 4) / 2;
  const samples = new Int16Array(buf.buffer, buf.byteOffset + dataOffset, n);
  return (tMs, halfMs = 10) => {
    const a = Math.max(0, Math.round(((tMs - halfMs) / 1000) * sr));
    const b = Math.min(n, Math.round(((tMs + halfMs) / 1000) * sr));
    if (b <= a) return 0;
    let sum = 0;
    for (let i = a; i < b; i += 1) sum += (samples[i] / 32768) ** 2;
    return Math.sqrt(sum / (b - a));
  };
}

const has = (hay: string, phrase: string) => ` ${words(hay).join(" ")} `.includes(` ${words(phrase).join(" ")} `);

function analyse(segs: Seg[], events: TimedEvent[], rmsAt: (t: number) => number) {
  const server = events.filter((e) => e.from === "server").sort((a, b) => a.t - b.t);
  const order: string[] = [];
  for (const e of server) {
    const id = e.data?.item_id;
    if (id && !order.includes(id)) order.push(id);
  }
  const items: Record<string, string> = {};
  const triggers = segs.filter((s) => s.trigger);
  const hit: Record<string, number | null> = Object.fromEntries(triggers.map((s) => [s.trigger!, null]));
  for (const e of server) {
    if (e.type !== "conversation.item.input_audio_transcription.completed") continue;
    items[e.data.item_id] ??= e.data.transcript ?? "";
    const joined = ` ${words(order.map((id) => items[id] ?? "").join(" ")).join(" ")} `;
    for (const s of triggers) {
      if (hit[s.trigger!] === null && joined.includes(` ${words(s.trigger!).join(" ")} `)) hit[s.trigger!] = e.t;
    }
  }
  const joined = order.map((id) => items[id] ?? "").join(" ");
  const commitEvents = events.filter((e) => e.type === "commit-sent");
  const loudCommits = commitEvents.filter((c) => rmsAt(c.t) >= SILENCE_RMS);
  return {
    d6: triggers.map((s) => ({ phrase: s.trigger!, delayMs: hit[s.trigger!] === null ? null : Math.round(hit[s.trigger!]! - s.endMs) })),
    joinedVerbatim: triggers.map((s) => has(joined, s.trigger!)),
    singleItem: triggers.map((s) => Object.values(items).some((it) => has(it, s.trigger!))),
    commits: commitEvents.map((c) => ({ t: Math.round(c.t), reason: String(c.data?.reason ?? ""), loud: rmsAt(c.t) >= SILENCE_RMS })),
    loudCommits: loudCommits.length,
    joined,
  };
}

test("07 sweep: naive cap vs gap-aware", async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const dir = path.join(ROOT, "fixtures", "runon-call");
  const segs = JSON.parse(readFileSync(path.join(dir, "script.json"), "utf8")).lines as Seg[];
  const wavBase64 = readFileSync(path.join(dir, "runon-call.wav")).toString("base64");
  const rmsAt = wavRms();
  const report: string[] = [
    `Slice 07 wave A sweep: naive cap vs word-gap-aware (PM option A)`,
    `When: ${new Date().toISOString()}`,
    `Fixture: fixtures/runon-call. Silence window 600 ms. Gap-aware: after ${GAP_START} ms of speech, commit at the next gap (40 ms quiet); hard ceiling ${CEILING} ms.`,
    `"loud commit" = the audio at the commit time is above the silence threshold (a cut inside speech / a word).`,
    "",
  ];
  const allGapD6: number[] = [];
  let gapLoud = 0, gapRuns = 0, gapVerbatim = 0, gapSingle = 0, gapCases = 0;

  async function run(label: string, policy: Record<string, number>, run: number) {
    const secret = await mintTranscriptionSecret();
    await page.goto("/mycallhelper/dev/transcription-harness");
    await expect(page.getByTestId("harness-ready")).toBeVisible();
    await page.waitForFunction(() => typeof window.__runTranscriptionHarness === "function");
    const raw = await page.evaluate((input) => window.__runTranscriptionHarness!(input), { secret: secret.value, wavBase64, policy });
    if (raw.error) throw new Error(`harness: ${raw.error}`);
    const rel = raw.events.map((e) => ({ ...e, t: Math.round((e.t - raw.audioStart) * 10) / 10 }));
    const json = JSON.stringify({ label, run, policy, firstLoudMs: raw.firstLoudMs, segs, events: rel }, null, 2);
    if (/sk-[A-Za-z0-9_-]{8,}|ek_[A-Za-z0-9]{8,}|bearer\s+[A-Za-z0-9._-]{8,}/i.test(json)) throw new Error("event log looks like it holds a key");
    writeFileSync(path.join(OUT, `events-${label}-run-${run}.json`), json);
    return analyse(segs, rel as TimedEvent[], rmsAt);
  }

  report.push("== naive caps (commit at the cap, no gap awareness)");
  for (const cap of NAIVE_CAPS) {
    const r = await run(`naive-${cap}`, { maxSpeechMs: cap, hardCeilingMs: cap, wordGapMs: 1e9 }, 1);
    report.push(
      `  cap ${cap} ms: commits ${r.commits.length}, loud commits ${r.loudCommits}; triggers verbatim in joined text ${r.joinedVerbatim.filter(Boolean).length}/${r.joinedVerbatim.length}, inside one item ${r.singleItem.filter(Boolean).length}/${r.singleItem.length}; D6 ${r.d6.map((d) => `${d.phrase} ${d.delayMs === null ? "LOST" : d.delayMs}`).join(", ")}`,
    );
    console.log(`naive ${cap}: loud commits ${r.loudCommits}, verbatim ${r.joinedVerbatim.filter(Boolean).length}/3, D6 ${r.d6.map((d) => d.delayMs).join("/")}`);
  }
  report.push("");

  report.push(`== gap-aware (${GAP_START} ms start, ${CEILING} ms ceiling), ${RUNS} runs`);
  for (let runNo = 1; runNo <= RUNS; runNo += 1) {
    const r = await run("gap-aware", { maxSpeechMs: GAP_START, hardCeilingMs: CEILING }, runNo);
    gapRuns += 1;
    gapLoud += r.loudCommits;
    gapVerbatim += r.joinedVerbatim.filter(Boolean).length;
    gapSingle += r.singleItem.filter(Boolean).length;
    gapCases += r.joinedVerbatim.length;
    for (const d of r.d6) if (d.delayMs !== null) allGapD6.push(d.delayMs);
    report.push(`  run ${runNo}: commits ${r.commits.length} (${r.commits.map((c) => `${c.t} ${c.reason}${c.loud ? " LOUD" : ""}`).join(", ")}); triggers verbatim ${r.joinedVerbatim.filter(Boolean).length}/3, inside one item ${r.singleItem.filter(Boolean).length}/3; D6 ${r.d6.map((d) => `${d.phrase} ${d.delayMs === null ? "LOST" : d.delayMs}`).join(", ")}`);
    console.log(`gap-aware run ${runNo}: loud commits ${r.loudCommits}, verbatim ${r.joinedVerbatim.filter(Boolean).length}/3, D6 ${r.d6.map((d) => d.delayMs).join("/")}`);
  }
  const s = stats(allGapD6);
  report.push(`  summary: ${gapRuns} runs; commits sent in loud audio ${gapLoud}; triggers verbatim in the joined text ${gapVerbatim}/${gapCases}, inside one item ${gapSingle}/${gapCases}; D6 n=${s?.n}, median ${s?.median} ms, p90 ${s?.p90} ms, worst ${s?.worst} ms`);
  report.push("");
  report.push(`ACCEPTANCE (gap-aware): commits inside a word (loud) = ${gapLoud} (need 0); triggers verbatim ${gapVerbatim}/${gapCases} (need all); D6 p90 ${s?.p90} ms (need <= 4000)`);

  const text = report.join("\n") + "\n";
  writeFileSync(path.join(OUT, "..", "07-sweep-runs.txt"), text);
  console.log("\n" + text);
});
