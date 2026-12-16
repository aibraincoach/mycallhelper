// Slice 07 wave B ship gate (#21, SPEC req 5): the three fresh hold-out normal
// calls through the shipped check path, on four separate paths:
//   1. completed-line text, Nexus only
//   2. completed-line text, Astra only
//   3. partial-text (option C), Nexus only
//   4. partial-text (option C), Astra only
// 3 runs each. Pass = 0 false STOPs on all three calls on every path.
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:gate
//
// The partial-text path feeds the script's lines word by word at a spoken
// pace (150 ms a word, 250 ms between lines) through the app's own check
// client (lib/listening/check-client.ts: the real trigger and level logic),
// with the real check underneath and the provider forced. The running text
// therefore includes the in-progress turn, as the app sends it.

import { test } from "@playwright/test";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkWithFallback } from "@/lib/server/scam-check/check-with-fallback";
import { resetAlarmsForTests } from "@/lib/server/scam-check/alarm";
import { createCheckClient } from "@/lib/listening/check-client";
import { effectiveLevel, isVerbatimQuote, wordingViolations, type Level } from "@/lib/server/scam-check/rules";

type Line = { speaker: string; text: string; expected: Level };
type Call = { id: string; kind: "scam" | "normal"; title: string; holdout?: boolean; stopLine?: number; lines: Line[] };

const ROOT = process.cwd();
const OUT = path.join(ROOT, "measure", "results", "07b");
const CALL_DIR = path.join(ROOT, "fixtures", "test-calls");
const GATE_CALLS = ["normal-06-family-police-custody", "normal-07-family-hospital", "normal-08-cra-genuine"];
const RUNS = Number(process.env.GATE_RUNS ?? "3");
const LABEL = process.env.GATE_LABEL ?? "07b-gate";
const ALL_PROVIDERS = ["nexus-auto", "astra"] as const;
const PROVIDERS = (process.env.GATE_PROVIDERS ?? ALL_PROVIDERS.join(",")).split(",") as Array<(typeof ALL_PROVIDERS)[number]>;
const PATHS = (process.env.GATE_PATHS ?? "completed,partial").split(",") as Array<"completed" | "partial">;
const WORD_MS = 150;
const GAP_MS = 250;
const SETTLE_MS = 8000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The prompt each gate run used: the last commit that touched check.md, and whether it is edited since. */
const PROMPT_FILE = "lib/server/scam-check/prompts/check.md";
function promptProvenance(): { promptCommit: string; promptDirty: boolean } {
  const promptCommit = execSync(`git log -1 --format=%h -- ${PROMPT_FILE}`, { cwd: ROOT }).toString().trim();
  const promptDirty = execSync(`git status --porcelain -- ${PROMPT_FILE}`, { cwd: ROOT }).toString().trim() !== "";
  return { promptCommit, promptDirty };
}

function loadCalls(): Call[] {
  return GATE_CALLS.map((id) => JSON.parse(readFileSync(path.join(CALL_DIR, `${id}.json`), "utf8")) as Call);
}

type CheckRecord = {
  seq: number;
  ok: boolean;
  provider: string | null;
  servedModel?: string;
  fellBack: boolean;
  latencyMs: number;
  level: Level | null;
  error?: string;
  fabricatedQuotes: string[];
  wording: number;
};

function record(seq: number, text: string, r: Awaited<ReturnType<typeof checkWithFallback>>): CheckRecord {
  const reasons = r.reasons ?? [];
  return {
    seq,
    ok: r.ok,
    provider: r.provider,
    servedModel: r.servedModel,
    fellBack: r.fellBack,
    latencyMs: r.latencyMs,
    level: r.level ?? null,
    error: r.error,
    fabricatedQuotes: reasons.filter((x) => !isVerbatimQuote(x.quote, text)).map((x) => x.quote),
    wording: wordingViolations([...reasons.map((x) => x.why), ...(r.notes ?? [])]).length,
  };
}

type PathRun = {
  path: "completed" | "partial";
  provider: (typeof PROVIDERS)[number];
  run: number;
  callId: string;
  checks: CheckRecord[];
  finalLevel: Level;
  falseStop: boolean;
  everCareful: boolean;
  unavailable: number;
  capHit: boolean;
};

async function runCompleted(call: Call, provider: (typeof PROVIDERS)[number], run: number): Promise<PathRun> {
  let level: Level = "ok";
  let everCareful = false;
  const checks: CheckRecord[] = [];
  let capHit = false;
  for (let i = 0; i < call.lines.length; i += 1) {
    const text = call.lines.slice(0, i + 1).map((l) => l.text).join(" ");
    const r = await checkWithFallback({ text, lastLevel: level, seq: i, forced: provider });
    const rec = record(i, text, r);
    checks.push(rec);
    if (!r.ok && /HTTP 429\b/.test(r.error ?? "")) capHit = true;
    if (r.ok && r.level) level = effectiveLevel(level, r.level);
    if (level === "careful") everCareful = true;
    if (capHit) break;
  }
  return { path: "completed", provider, run, callId: call.id, checks, finalLevel: level, falseStop: level === "stop", everCareful, unavailable: 0, capHit };
}

async function runPartial(call: Call, provider: (typeof PROVIDERS)[number], run: number): Promise<PathRun> {
  const state = { level: "ok" as Level };
  let everCareful = false;
  let unavailable = 0;
  let capHit = false;
  const checks: CheckRecord[] = [];
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { text: string; lastLevel: Level; seq: number };
    const r = await checkWithFallback({ text: body.text, lastLevel: body.lastLevel, seq: body.seq, forced: provider });
    checks.push(record(body.seq, body.text, r));
    if (!r.ok && /HTTP 429\b/.test(r.error ?? "")) capHit = true;
    if (r.ok && r.level) {
      state.level = effectiveLevel(state.level, r.level);
      if (state.level === "careful") everCareful = true;
      return new Response(
        JSON.stringify({ ok: true, seq: r.seq, level: r.level, notes: r.notes ?? [], reasons: r.reasons ?? [], highlight: r.highlight ?? null }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ ok: false, error: "service_unavailable" }), { status: 503 });
  }) as typeof fetch;

  const client = createCheckClient({ onLevel: () => {}, onUnavailable: () => (unavailable += 1) }, { fetchImpl });
  let completed = "";
  let partial = "";
  const started = Date.now();
  const sleepUntil = async (t: number) => {
    const d = t - (Date.now() - started);
    if (d > 0) await sleep(d);
  };
  let t = 0;
  try {
    for (let i = 0; i < call.lines.length; i += 1) {
      const words = call.lines[i].text.split(/\s+/);
      for (let w = 0; w < words.length; w += 1) {
        t += WORD_MS;
        await sleepUntil(t);
        partial = words.slice(0, w + 1).join(" ");
        client.updateText([completed, partial].filter(Boolean).join(" "), false);
      }
      t += WORD_MS;
      await sleepUntil(t);
      completed = completed ? `${completed} ${call.lines[i].text}` : call.lines[i].text;
      partial = "";
      client.updateText(completed, true);
      t += GAP_MS;
      if (capHit) break;
    }
    await sleep(SETTLE_MS);
  } finally {
    client.stop();
  }
  return { path: "partial", provider, run, callId: call.id, checks, finalLevel: state.level, falseStop: state.level === "stop", everCareful, unavailable, capHit };
}

test("07 wave B ship gate", async () => {
  mkdirSync(OUT, { recursive: true });
  resetAlarmsForTests();
  const PROVENANCE = promptProvenance();
  const calls = loadCalls();
  const allRuns: PathRun[] = [];
  const lines: string[] = [
    `Slice 07 wave B ship gate (#21, SPEC req 5) — fresh hold-out normal calls, ${RUNS} runs per path`,
    `When: ${new Date().toISOString()}`,
    `Prompt: ${PROVENANCE.promptCommit}${PROVENANCE.promptDirty ? " (EDITED since that commit)" : ""}`,
    `Calls: ${calls.map((c) => c.id).join(", ")} (all normal, all expected ok)`,
    `Paths: completed-line and partial-text (option C: word-by-word at ${WORD_MS} ms a word, ${GAP_MS} ms between lines, through the app's check client), each provider forced.`,
    `Pass: 0 false STOPs on all three calls on every path.`,
    "",
  ];

  for (const pathName of PATHS) {
    for (const provider of PROVIDERS) {
      for (let run = 1; run <= RUNS; run += 1) {
        for (const call of calls) {
          const r = pathName === "completed" ? await runCompleted(call, provider, run) : await runPartial(call, provider, run);
          allRuns.push(r);
          console.log(`${pathName} ${provider} run ${run} ${call.id}: checks ${r.checks.length}, final ${r.finalLevel}${r.falseStop ? " FALSE STOP" : ""}${r.capHit ? " CAP HIT" : ""}${r.unavailable ? " UNAVAILABLE" : ""}`);
          if (r.capHit) {
            lines.push(`!! CAP HIT: ${provider} 429 during ${pathName} run ${run} ${call.id} after ${r.checks.length} checks — stopping this path.`);
          }
        }
      }
    }
  }

  lines.push("== per path and provider (3 calls x 3 runs)");
  for (const pathName of PATHS) {
    for (const provider of PROVIDERS) {
      const rs = allRuns.filter((r) => r.path === pathName && r.provider === provider);
      const checks = rs.flatMap((r) => r.checks);
      const falseStopRuns = rs.filter((r) => r.falseStop);
      const falseCarefulRuns = rs.filter((r) => r.everCareful);
      const failed = checks.filter((c) => !c.ok);
      const lat = checks.map((c) => c.latencyMs).sort((a, b) => a - b);
      const p90 = lat.length ? lat[Math.max(0, Math.ceil(0.9 * lat.length) - 1)] : 0;
      const capHits = rs.filter((r) => r.capHit).length;
      const served = [...new Set(checks.map((c) => c.servedModel).filter(Boolean))];
      const fellBack = checks.filter((c) => c.fellBack).length;
      lines.push(
        `  ${pathName} ${provider}: runs ${rs.length}, checks ${checks.length}, false STOP runs ${falseStopRuns.length} (lines: ${falseStopRuns.reduce((a, r) => a + r.checks.filter((c) => c.level === "stop").length, 0)}), false careful runs ${falseCarefulRuns.length}, failed checks ${failed.length}, fabricated quotes ${checks.reduce((a, c) => a + c.fabricatedQuotes.length, 0)}, wording ${checks.reduce((a, c) => a + c.wording, 0)}, fellBack ${fellBack}, cap hits ${capHits}, latency median ${lat.length ? lat[Math.floor(lat.length / 2)] : 0} ms p90 ${p90} ms, served ${served.join(", ")}`,
      );
      for (const r of falseStopRuns) {
        lines.push(`    FALSE STOP: run ${r.run} ${r.callId} — ${r.checks.map((c) => `${c.seq}:${c.level}${c.ok ? "" : "(err)"}`).join(" ")}`);
      }
    }
  }
  const pass = allRuns.every((r) => !r.falseStop && r.unavailable === 0 && !r.capHit && r.checks.every((c) => c.ok));
  lines.push("");
  lines.push(`GATE: ${pass ? "PASS" : "FAIL"} (0 false STOPs on all three calls on every path run here: ${PATHS.join(" + ")} x ${PROVIDERS.join(" + ")}, ${RUNS} runs each${pass ? "" : " — see above"})`);

  const text = lines.join("\n") + "\n";
  if (/sk-[A-Za-z0-9_-]{8,}|ek_[A-Za-z0-9]{8,}|bearer\s+[A-Za-z0-9._-]{8,}/i.test(text)) throw new Error("gate report looks like it holds a key");
  writeFileSync(path.join(OUT, `${LABEL}.txt`), text);
  writeFileSync(path.join(OUT, `${LABEL}-runs.json`), JSON.stringify({ when: new Date().toISOString(), ...PROVENANCE, pass, runs: allRuns }, null, 2));
  console.log("\n" + text);
});
