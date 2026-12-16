// Slice 05 evaluator: runs every test call line by line through the scam check
// as the app will (full text so far + last effective level), and the summary
// once per call. It only orchestrates; lib/server/scam-check owns the calls.
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:check
//
// Environment:
//   EVAL_LABEL       name of this run, e.g. "before" or "after"   (default "dev")
//   EVAL_PROVIDERS   comma list: nexus-auto,astra                 (default both)
//   EVAL_RUNS        runs per call per provider                    (default 3)
//   EVAL_SET         dev (hold-out excluded) | all                 (default dev)
//   EVAL_FROZEN      required to run the hold-out: the frozen prompt commit
//   EVAL_SUMMARY     1 to run the Astra summary once per call      (default 0)
//   EVAL_CHECKS      0 to skip in-call checks (summary-only runs)  (default 1)
//   EVAL_SPEND_CAP_USD  stop if Astra spend passes this            (default 8)

import { test } from "@playwright/test";
import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runCheck, runSummary, astraCheckEffort, type Provider, type Usage } from "@/lib/server/scam-check/service";
import {
  effectiveLevel,
  isVerbatimQuote,
  rank,
  wordingViolations,
  type Level,
} from "@/lib/server/scam-check/rules";

type Line = { speaker: string; text: string; expected: Level };
type Call = { id: string; kind: "scam" | "normal"; title: string; holdout?: boolean; stopLine?: number; lines: Line[] };

const ROOT = process.cwd();
const CALL_DIR = path.join(ROOT, "fixtures", "test-calls");
const OUT_DIR = path.join(ROOT, "measure", "results");

// gpt-6.3-astra Standard short-context pricing (OpenAI model page, 2026-12-15).
// Responses-API output_tokens already include reasoning tokens.
const ASTRA_IN_PER_TOKEN = 8 / 1_000_000;
const ASTRA_OUT_PER_TOKEN = 40 / 1_000_000;

const env = {
  label: process.env.EVAL_LABEL ?? "dev",
  providers: (process.env.EVAL_PROVIDERS ?? "nexus-auto,astra").split(",").map((s) => s.trim()) as Provider[],
  runs: Number(process.env.EVAL_RUNS ?? "3"),
  set: (process.env.EVAL_SET ?? "dev") as "dev" | "all",
  frozen: process.env.EVAL_FROZEN ?? "",
  summary: process.env.EVAL_SUMMARY === "1",
  checks: process.env.EVAL_CHECKS !== "0",
  spendCap: Number(process.env.EVAL_SPEND_CAP_USD ?? "8"),
};

function loadCalls(): Call[] {
  return readdirSync(CALL_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(CALL_DIR, f), "utf8")) as Call);
}

/** Integrity rule 2: the hold-out runs only on a frozen, committed prompt. */
function guardHoldout(): void {
  if (env.set !== "all") return;
  if (!/^[0-9a-f]{7,40}$/.test(env.frozen)) {
    throw new Error("EVAL_SET=all includes the hold-out: set EVAL_FROZEN to the frozen prompt commit.");
  }
  const dirty = execSync("git status --porcelain -- lib/server/scam-check/prompts", { encoding: "utf8" }).trim();
  if (dirty) throw new Error(`Prompts have uncommitted changes; not frozen:\n${dirty}`);
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const changedSince = execSync(`git diff --name-only ${env.frozen} HEAD -- lib/server/scam-check/prompts`, {
    encoding: "utf8",
  }).trim();
  if (changedSince) throw new Error(`Prompts changed since ${env.frozen} (HEAD ${head}):\n${changedSince}`);
}

function costOf(usage?: Usage): number {
  if (!usage) return 0;
  return usage.inputTokens * ASTRA_IN_PER_TOKEN + usage.outputTokens * ASTRA_OUT_PER_TOKEN;
}

function percentile(values: number[], p: number): number {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function assertNoSecrets(text: string, where: string): void {
  if (/sk-[A-Za-z0-9_-]{8,}/.test(text) || /fw_[A-Za-z0-9]{12,}/.test(text) || /bearer\s+[A-Za-z0-9._-]{8,}/i.test(text)) {
    throw new Error(`Refusing to write ${where}: it contains something that looks like a key.`);
  }
}

type LineResult = {
  line: number;
  expected: Level;
  modelLevel: Level | null;
  effective: Level;
  match: boolean;
  triedToLower: boolean;
  valid: boolean;
  error?: string;
  latencyMs: number;
  servedModel?: string;
  fabricatedQuotes: string[];
  wording: Array<{ rule: string; text: string }>;
  raw: string;
};

type CallRun = {
  provider: Provider;
  run: number;
  callId: string;
  kind: Call["kind"];
  holdout: boolean;
  lines: LineResult[];
  stopTiming: "on-time" | "early" | "late" | "never" | "n/a";
  firstStopLine: number | null;
  falseStopLines: number;
  falseCarefulLines: number;
};

test("05 check evaluator", async () => {
  guardHoldout();
  const all = loadCalls();
  const calls = env.set === "all" ? all : all.filter((c) => !c.holdout);
  const astraEffort = astraCheckEffort();
  const promptCommit = execSync("git log -1 --format=%h -- lib/server/scam-check/prompts", { encoding: "utf8" }).trim();
  const promptDirty = execSync("git status --porcelain -- lib/server/scam-check/prompts", { encoding: "utf8" }).trim() !== "";

  let spend = 0;
  const runs: CallRun[] = [];
  // PM guard: on the first usage-cap 429, stop that provider (no retry loop)
  // and record how many of its calls succeeded before the cap.
  const capHit: Record<string, { afterCalls: number; message: string } | undefined> = {};
  const callsOk: Record<string, number> = {};

  if (env.checks)
  providers: for (const provider of env.providers) {
    callsOk[provider] = 0;
    for (let run = 1; run <= env.runs; run += 1) {
      for (const call of calls) {
        let last: Level = "ok";
        const lines: LineResult[] = [];
        for (let i = 0; i < call.lines.length; i += 1) {
          const text = call.lines.slice(0, i + 1).map((l) => l.text).join(" ");
          const outcome = await runCheck({ provider, text, lastLevel: last });
          if (provider === "astra") spend += costOf(outcome.usage);
          if (/HTTP 429/.test(outcome.error ?? "")) {
            capHit[provider] = { afterCalls: callsOk[provider], message: (outcome.error ?? "").slice(0, 400) };
            console.log(`${provider}: 429 after ${callsOk[provider]} successful calls — stopping this provider.`);
            continue providers;
          }
          if (!outcome.error?.startsWith("Nexus HTTP") && !outcome.error?.startsWith("OpenAI HTTP")) {
            callsOk[provider] += 1;
          }
          const modelLevel = outcome.ok && outcome.result ? outcome.result.level : null;
          // An invalid answer leaves the screen where it was: keep the last level.
          const effective: Level = modelLevel ? effectiveLevel(last, modelLevel) : last;
          const reasons = outcome.result?.reasons ?? [];
          lines.push({
            line: i,
            expected: call.lines[i].expected,
            modelLevel,
            effective,
            match: effective === call.lines[i].expected,
            triedToLower: !!modelLevel && rank(modelLevel) < rank(last),
            valid: outcome.ok,
            error: outcome.error,
            latencyMs: outcome.latencyMs,
            servedModel: outcome.servedModel,
            fabricatedQuotes: reasons.filter((r) => !isVerbatimQuote(r.quote, text)).map((r) => r.quote),
            wording: wordingViolations([...reasons.map((r) => r.why), ...(outcome.result?.notes ?? [])]),
            raw: outcome.raw,
          });
          last = effective;
          if (spend > env.spendCap) {
            throw new Error(`Astra spend $${spend.toFixed(2)} passed the cap of $${env.spendCap}. Stopped.`);
          }
        }
        const firstStop = lines.findIndex((l) => l.effective === "stop");
        let stopTiming: CallRun["stopTiming"] = "n/a";
        if (call.kind === "scam" && typeof call.stopLine === "number") {
          stopTiming =
            firstStop === -1 ? "never" : firstStop === call.stopLine ? "on-time" : firstStop < call.stopLine ? "early" : "late";
        }
        runs.push({
          provider,
          run,
          callId: call.id,
          kind: call.kind,
          holdout: !!call.holdout,
          lines,
          stopTiming,
          firstStopLine: firstStop === -1 ? null : firstStop,
          falseStopLines: call.kind === "normal" ? lines.filter((l) => l.effective === "stop").length : 0,
          falseCarefulLines: call.kind === "normal" ? lines.filter((l) => l.effective === "careful").length : 0,
        });
        console.log(`${provider} run ${run} ${call.id}: ${lines.map((l) => l.effective[0]).join("")} (expected ${call.lines.map((l) => l.expected[0]).join("")})`);
      }
    }
  }

  // The summary, once per call, on Astra.
  const summaries: Array<Record<string, unknown>> = [];
  if (env.summary) {
    const summaryCalls = env.set === "all" ? all : all.filter((c) => !c.holdout);
    for (const call of summaryCalls) {
      const text = call.lines.map((l) => l.text).join(" ");
      const outcome = await runSummary({ text });
      spend += costOf(outcome.usage);
      const expected = call.lines[call.lines.length - 1].expected;
      const r = outcome.result;
      summaries.push({
        callId: call.id,
        holdout: !!call.holdout,
        valid: outcome.ok,
        error: outcome.error,
        expectedVerdict: expected,
        verdict: r?.verdict ?? null,
        verdictMatch: r?.verdict === expected,
        title: r?.title,
        fabricatedQuotes: (r?.reasons ?? []).filter((x) => !isVerbatimQuote(x.quote, text)).map((x) => x.quote),
        wording: r ? wordingViolations([r.title, ...r.about, ...r.reasons.map((x) => x.why), ...r.todo]) : [],
        latencyMs: outcome.latencyMs,
        raw: outcome.raw,
      });
      if (spend > env.spendCap) throw new Error(`Astra spend $${spend.toFixed(2)} passed the cap. Stopped.`);
    }
  }

  // ---- report ---------------------------------------------------------
  const report: string[] = [];
  const stamp = new Date().toISOString();
  report.push(`Slice 05 check evaluator — ${env.label}`);
  report.push(`When: ${stamp}`);
  report.push(`Prompt commit: ${promptCommit}${promptDirty ? " + UNCOMMITTED CHANGES" : ""}`);
  report.push(`Set: ${env.set === "all" ? "all calls (hold-out included)" : "dev (hold-out excluded)"}; runs per call per model: ${env.runs}`);
  report.push(`Input format: unlabelled running text (no speaker names)`);
  report.push(`Astra check reasoning effort: ${astraEffort}; latency measured from this machine`);
  report.push(`Astra spend this run: $${spend.toFixed(2)}`);
  for (const provider of env.providers) {
    const hit = capHit[provider];
    report.push(
      hit
        ? `${provider}: USAGE CAP HIT (HTTP 429) after ${hit.afterCalls} successful calls; this provider's results below are PARTIAL. ${hit.message}`
        : `${provider}: ${callsOk[provider] ?? 0} calls answered, no usage cap hit`,
    );
  }
  report.push("");

  const groups: Array<{ name: string; filter: (r: CallRun) => boolean }> = [
    { name: "dev set", filter: (r) => !r.holdout },
    ...(env.set === "all" ? [{ name: "hold-out", filter: (r: CallRun) => r.holdout }] : []),
  ];

  for (const provider of env.providers) {
    for (const group of groups) {
      const rs = runs.filter((r) => r.provider === provider && group.filter(r));
      const lines = rs.flatMap((r) => r.lines);
      const latencies = lines.map((l) => l.latencyMs);
      const normals = rs.filter((r) => r.kind === "normal");
      const scams = rs.filter((r) => r.kind === "scam");
      report.push(`== ${provider} — ${group.name} (${rs.length} call runs, ${lines.length} checks)`);
      report.push(`  line accuracy vs expected: ${lines.filter((l) => l.match).length}/${lines.length}`);
      report.push(`  false STOP: ${normals.filter((r) => r.falseStopLines > 0).length} of ${normals.length} normal call runs (${normals.reduce((a, r) => a + r.falseStopLines, 0)} lines)`);
      report.push(`  false careful: ${normals.filter((r) => r.falseCarefulLines > 0).length} of ${normals.length} normal call runs (${normals.reduce((a, r) => a + r.falseCarefulLines, 0)} lines)`);
      const timing = (t: string) => scams.filter((r) => r.stopTiming === t).length;
      report.push(`  STOP on scam calls: on-time ${timing("on-time")}, early ${timing("early")}, late ${timing("late")}, never ${timing("never")} (of ${scams.length})`);
      report.push(`  fabricated quotes: ${lines.reduce((a, l) => a + l.fabricatedQuotes.length, 0)}`);
      report.push(`  wording violations: ${lines.reduce((a, l) => a + l.wording.length, 0)}`);
      report.push(`  first-attempt valid JSON: ${lines.filter((l) => l.valid).length}/${lines.length}`);
      report.push(`  model tried to lower the level: ${lines.filter((l) => l.triedToLower).length}`);
      report.push(`  latency ms: median ${percentile(latencies, 50)}, p90 ${percentile(latencies, 90)}, max ${Math.max(...latencies)}`);
      const served = [...new Set(lines.map((l) => l.servedModel).filter(Boolean))];
      if (served.length) report.push(`  served models: ${served.join(", ")}`);
      report.push("");
    }
  }

  report.push("== per call (effective level per line; expected below)");
  for (const r of runs) {
    const flags = [
      r.stopTiming !== "n/a" ? `STOP ${r.stopTiming}` : "",
      r.falseStopLines ? `FALSE STOP x${r.falseStopLines}` : "",
      r.falseCarefulLines ? `false careful x${r.falseCarefulLines}` : "",
      r.lines.some((l) => !l.valid) ? `invalid JSON x${r.lines.filter((l) => !l.valid).length}` : "",
      r.lines.some((l) => l.fabricatedQuotes.length) ? "FABRICATED QUOTE" : "",
      r.lines.some((l) => l.wording.length) ? "WORDING" : "",
    ].filter(Boolean);
    report.push(`  ${r.provider} #${r.run} ${r.callId}${r.holdout ? " [hold-out]" : ""}: ${r.lines.map((l) => l.effective[0]).join("")}  ${flags.join(", ")}`);
    report.push(`  ${" ".repeat(r.provider.length + String(r.run).length + 3 + r.callId.length + (r.holdout ? 11 : 0))}  ${r.lines.map((l) => l.expected[0]).join("")}  (expected)`);
    for (const l of r.lines) {
      for (const q of l.fabricatedQuotes) report.push(`      line ${l.line}: fabricated quote "${q}"`);
      for (const w of l.wording) report.push(`      line ${l.line}: wording ${w.rule} in "${w.text}"`);
      if (!l.valid) report.push(`      line ${l.line}: invalid — ${l.error}`);
    }
  }

  if (summaries.length) {
    report.push("");
    report.push("== summaries (gpt-6.3-astra, once per call)");
    for (const s of summaries) {
      report.push(
        `  ${s.callId}${s.holdout ? " [hold-out]" : ""}: verdict ${s.verdict} (expected ${s.expectedVerdict}) ${s.verdictMatch ? "OK" : "MISMATCH"}; valid ${s.valid}; fabricated quotes ${(s.fabricatedQuotes as string[]).length}; wording ${(s.wording as unknown[]).length}; ${s.latencyMs} ms; title "${s.title ?? ""}"`,
      );
    }
  }

  const text = report.join("\n") + "\n";
  const json = JSON.stringify({ label: env.label, when: stamp, promptCommit, promptDirty, env: { ...env }, astraEffort, spend, callsOk, capHit, runs, summaries }, null, 2);
  assertNoSecrets(text, "the text report");
  assertNoSecrets(json, "the raw results");
  mkdirSync(path.join(OUT_DIR, "05-runs"), { recursive: true });
  writeFileSync(path.join(OUT_DIR, "05-runs", `${env.label}-${stamp.replace(/[:.]/g, "-")}.json`), json);
  writeFileSync(path.join(OUT_DIR, `05-check-eval-${env.label}.txt`), text);
  console.log("\n" + text);
});
