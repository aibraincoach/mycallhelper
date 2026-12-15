// Slice 07 wave A, SPEC req 3 / PM decision D6: can a caller who never pauses
// delay the text the check needs?
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:runon
//
// Environment:
//   RUNON_RUNS            runs per cap (default 5)
//   RUNON_CAPS            comma list of max-speech caps in ms (default 8000,4000,3000)
//
// D6 metric, per trigger phrase: the first moment the COMPLETED transcripts,
// joined in item order, contain the whole phrase (words normalised as in
// slice 04) minus the moment the phrase's last word was spoken (the end of
// its fixture segment, exact from sample counts). Target: <= 4000 ms at p90.
// A phrase split across two commits still counts if the joined text has it,
// because the check reads the joined running text; a phrase mangled at a cut
// ("any desk") does not.

import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mintTranscriptionSecret } from "@/lib/server/realtime-secret";
import { stats, words, type TimedEvent } from "./transcription-stats";

type Seg = { speaker: string; text: string; startMs: number; endMs: number; trigger?: string };

const ROOT = process.cwd();
const OUT = path.join(ROOT, "measure", "results", "07-runon");
const RUNS = Number(process.env.RUNON_RUNS ?? "5");
const CAPS = (process.env.RUNON_CAPS ?? "8000,4000,3000").split(",").map(Number);

function assertNoSecrets(text: string, what: string) {
  if (/sk-[A-Za-z0-9_-]{8,}|ek_[A-Za-z0-9]{8,}|fw_[A-Za-z0-9]{12,}|bearer\s+[A-Za-z0-9._-]{8,}/i.test(text)) {
    throw new Error(`Refusing to write ${what}: it contains something that looks like a key.`);
  }
}

function analyseRunon(segs: Seg[], events: TimedEvent[]) {
  // events are relative to audioStart (t = 0 at the anchor)
  const server = events.filter((e) => e.from === "server").sort((a, b) => a.t - b.t);
  const order: string[] = [];
  for (const e of server) {
    const id = e.data?.item_id;
    if (id && !order.includes(id)) order.push(id);
  }
  const completed: Record<string, string> = {};
  const triggers = segs.filter((s) => s.trigger);
  const hit: Record<string, number | null> = Object.fromEntries(triggers.map((s) => [s.trigger!, null]));
  for (const e of server) {
    if (e.type !== "conversation.item.input_audio_transcription.completed") continue;
    completed[e.data.item_id] ??= e.data.transcript ?? "";
    const joined = ` ${words(order.map((id) => completed[id] ?? "").join(" ")).join(" ")} `;
    for (const s of triggers) {
      if (hit[s.trigger!] === null && joined.includes(` ${words(s.trigger!).join(" ")} `)) hit[s.trigger!] = e.t;
    }
  }
  const finalJoined = order.map((id) => completed[id] ?? "").join(" ").replace(/\s+/g, " ").trim();
  return {
    triggers: triggers.map((s) => ({
      phrase: s.trigger!,
      spokenEndMs: s.endMs,
      d6DelayMs: hit[s.trigger!] === null ? null : Math.round(hit[s.trigger!]! - s.endMs),
    })),
    commits: events.filter((e) => e.type === "commit-sent").map((e) => ({ t: Math.round(e.t), reason: String(e.data?.reason ?? "") })),
    finalJoined,
  };
}

test("07 run-on: commit cap vs time to text", async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const dir = path.join(ROOT, "fixtures", "runon-call");
  const script = JSON.parse(readFileSync(path.join(dir, "script.json"), "utf8"));
  const segs = script.lines as Seg[];
  const wavBase64 = readFileSync(path.join(dir, "runon-call.wav")).toString("base64");

  const report: string[] = [
    `Slice 07 run-on measurement (D6: trigger's last word -> completed text containing it, target p90 <= 4000 ms)`,
    `When: ${new Date().toISOString()}`,
    `Fixture: fixtures/runon-call (36.7 s of caller speech with no gaps; the §9 caller lines, then an 18.4 s unbroken turn)`,
    `Silence window: 600 ms (unchanged). Caps tested: ${CAPS.join(", ")} ms. Runs per cap: ${RUNS}.`,
    "",
  ];

  for (const cap of CAPS) {
    const all: number[] = [];
    const missing: Record<string, number> = {};
    for (let run = 1; run <= RUNS; run += 1) {
      const secret = await mintTranscriptionSecret();
      await page.goto("/mycallhelper/dev/transcription-harness");
      await expect(page.getByTestId("harness-ready")).toBeVisible();
      await page.waitForFunction(() => typeof window.__runTranscriptionHarness === "function");
      const raw = await page.evaluate((input) => window.__runTranscriptionHarness!(input), {
        secret: secret.value,
        wavBase64,
        policy: { silenceMs: 600, maxSpeechMs: cap },
      });
      if (raw.error) throw new Error(`harness: ${raw.error}`);
      const rel = raw.events.map((e) => ({ ...e, t: Math.round((e.t - raw.audioStart) * 10) / 10 }));
      const json = JSON.stringify({ cap, run, firstLoudMs: raw.firstLoudMs, segs, events: rel }, null, 2);
      assertNoSecrets(json, `run-on events cap ${cap} run ${run}`);
      writeFileSync(path.join(OUT, `events-cap-${cap}-run-${run}.json`), json);
      const r = analyseRunon(segs, rel as TimedEvent[]);
      report.push(`== cap ${cap} ms, run ${run} (anchor check: sound first heard ${Math.round(raw.firstLoudMs)} ms after the anchor; speech starts at ${segs[0].startMs} ms)`);
      for (const t of r.triggers) {
        report.push(`  "${t.phrase}" (spoken by ${Math.round(t.spokenEndMs)} ms): ${t.d6DelayMs === null ? "NOT VERBATIM / NEVER ARRIVED" : `${t.d6DelayMs} ms`}`);
        if (t.d6DelayMs === null) missing[t.phrase] = (missing[t.phrase] ?? 0) + 1;
        else all.push(t.d6DelayMs);
      }
      report.push(`  commits: ${r.commits.map((c) => `${c.t} ${c.reason}`).join(", ")}`);
      report.push(`  final text: ${r.finalJoined}`);
      report.push("");
      console.log(`cap ${cap} run ${run}: ${r.triggers.map((t) => t.d6DelayMs).join(" / ")} ms`);
    }
    const s = stats(all);
    report.push(`== cap ${cap} ms summary: D6 delay n=${s?.n}, median ${s?.median} ms, p90 ${s?.p90} ms, worst ${s?.worst} ms; ` +
      `triggers not verbatim: ${Object.keys(missing).length ? Object.entries(missing).map(([k, v]) => `"${k}" ${v}/${RUNS}`).join(", ") : "none"}; ` +
      `meets D6 (p90 <= 4000 and all verbatim): ${s && s.p90 <= 4000 && !Object.keys(missing).length ? "YES" : "NO"}`);
    report.push("");
  }

  const text = report.join("\n") + "\n";
  assertNoSecrets(text, "the run-on report");
  writeFileSync(path.join(OUT, "..", "07-runon-runs.txt"), text);
  console.log("\n" + text);
});
