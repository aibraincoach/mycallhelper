// Slice 07 wave A, the PM's condition on the 3 s cap: does a commit landing
// INSIDE a trigger phrase cost us a verbatim quote?
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:split
//
// The run-on fixture's own commits never landed mid-phrase (the audio is
// deterministic, so commit positions repeat run to run). So this forces the
// worst case: an extra commit SPLIT_OFFSETS ms before each trigger phrase's
// last word ends (inside the last word / around the word boundary), at the
// 3 s cap, and checks the result two ways per trigger:
//   - joined:  is the phrase verbatim in the joined completed text (what the
//              check reads)?
//   - single:  is it inside ONE committed item, or split across two?

import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mintTranscriptionSecret } from "@/lib/server/realtime-secret";
import { words } from "./transcription-stats";

type Seg = { text: string; startMs: number; endMs: number; trigger?: string };

const ROOT = process.cwd();
const OUT = path.join(ROOT, "measure", "results", "07-split");
const RUNS = Number(process.env.SPLIT_RUNS ?? "3");
const OFFSETS = (process.env.SPLIT_OFFSETS ?? "300,600").split(",").map(Number);
const CAP = Number(process.env.SPLIT_CAP ?? "3000");

const has = (hay: string, phrase: string) => ` ${words(hay).join(" ")} `.includes(` ${words(phrase).join(" ")} `);

test("07 split: forced commit inside each trigger phrase", async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const dir = path.join(ROOT, "fixtures", "runon-call");
  const segs = JSON.parse(readFileSync(path.join(dir, "script.json"), "utf8")).lines as Seg[];
  const triggers = segs.filter((s) => s.trigger);
  const wavBase64 = readFileSync(path.join(dir, "runon-call.wav")).toString("base64");
  const report: string[] = [
    `Slice 07: forced commit inside each trigger phrase (cap ${CAP} ms, silence 600 ms)`,
    `When: ${new Date().toISOString()}`,
    `Fixture: fixtures/runon-call. Offsets before each phrase's end: ${OFFSETS.join(", ")} ms. Runs per offset: ${RUNS}.`,
    "",
  ];
  const tally = { cases: 0, forced: 0, joined: 0, single: 0 };

  for (const offset of OFFSETS) {
    for (let run = 1; run <= RUNS; run += 1) {
      const secret = await mintTranscriptionSecret();
      await page.goto("/mycallhelper/dev/transcription-harness");
      await expect(page.getByTestId("harness-ready")).toBeVisible();
      await page.waitForFunction(() => typeof window.__runTranscriptionHarness === "function");
      const raw = await page.evaluate((input) => window.__runTranscriptionHarness!(input), {
        secret: secret.value,
        wavBase64,
        policy: { silenceMs: 600, maxSpeechMs: CAP },
        forceCommitsAtMs: triggers.map((t) => t.endMs - offset),
      });
      if (raw.error) throw new Error(`harness: ${raw.error}`);
      const rel = raw.events.map((e) => ({ ...e, t: Math.round((e.t - raw.audioStart) * 10) / 10 }));
      writeFileSync(path.join(OUT, `events-offset-${offset}-run-${run}.json`), JSON.stringify({ offset, run, segs, events: rel }, null, 2));

      const items: string[] = [];
      const seen = new Set<string>();
      for (const e of rel) {
        const d = e.data as { type?: string; item_id?: string; transcript?: string } | undefined;
        if (d?.type === "conversation.item.input_audio_transcription.completed" && d.item_id && !seen.has(d.item_id)) {
          seen.add(d.item_id);
          items.push(d.transcript ?? "");
        }
      }
      const forcedSent = rel.filter((e) => e.type === "commit-sent" && (e.data as { reason?: string })?.reason === "forced").map((e) => e.t);
      const joined = items.join(" ");
      report.push(`== offset ${offset} ms, run ${run} (anchor check ${Math.round(raw.firstLoudMs)} ms)`);
      for (const t of triggers) {
        const at = t.endMs - offset;
        const forced = forcedSent.some((ft) => Math.abs(ft - at) < 150);
        const inJoined = has(joined, t.trigger!);
        const inSingle = items.some((it) => has(it, t.trigger!));
        tally.cases += 1;
        if (forced) tally.forced += 1;
        if (inJoined) tally.joined += 1;
        if (inSingle) tally.single += 1;
        const around = items.filter((it) => words(t.trigger!).some((w) => words(it).includes(w))).map((it) => `"${it.slice(-60)}"`).join(" | ");
        report.push(`  "${t.trigger}" (forced commit at ${Math.round(at)} ms: ${forced ? "sent" : "SKIPPED or late"}): verbatim in joined text ${inJoined ? "yes" : "NO"}; inside one item ${inSingle ? "yes" : "no (split)"}; items: ${around}`);
      }
      report.push("");
      console.log(`offset ${offset} run ${run}: joined ${triggers.map((t) => has(joined, t.trigger!)).join("/")}`);
    }
  }
  report.push(`== summary: ${tally.cases} trigger cases; forced commit sent mid-phrase in ${tally.forced}; verbatim in the joined text in ${tally.joined}; inside one item in ${tally.single}`);
  const text = report.join("\n") + "\n";
  if (/sk-[A-Za-z0-9_-]{8,}|ek_[A-Za-z0-9]{8,}|bearer\s+[A-Za-z0-9._-]{8,}/i.test(text)) throw new Error("report looks like it holds a key");
  writeFileSync(path.join(OUT, "..", "07-split-runs.txt"), text);
  console.log("\n" + text);
});
