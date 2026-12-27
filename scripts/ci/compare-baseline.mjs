#!/usr/bin/env node
// Compare a Playwright JSON report with tests/ci-baseline-failures.txt.
// Usage: node scripts/ci/compare-baseline.mjs <results.json> <baseline.txt> [--shards N] [--base <file>]

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const positional = [];
let basePath = null;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--shards") {
    i++;
    continue;
  }
  if (arg === "--base") {
    basePath = args[++i];
    continue;
  }
  positional.push(arg);
}

if (positional.length !== 2) {
  console.error("Usage: node scripts/ci/compare-baseline.mjs <results.json> <baseline.txt> [--shards N] [--base <file>]");
  process.exit(2);
}

const [resultsPath, baselinePath] = positional;
const report = JSON.parse(fs.readFileSync(resultsPath, "utf8"));

function relativeSpecFile(file) {
  const normalized = String(file || "").split(path.sep).join("/");
  const marker = "/tests/";
  const at = normalized.lastIndexOf(marker);
  if (at >= 0) return normalized.slice(at + marker.length);
  if (normalized.startsWith("tests/")) return normalized.slice("tests/".length);
  return normalized;
}

function collect(node) {
  const found = [];
  const walkSuite = (suite, describes) => {
    for (const spec of suite.specs || []) {
      const file = relativeSpecFile(spec.file || suite.file);
      const title = [...describes, spec.title].join(" › ");
      for (const test of spec.tests || []) {
        found.push({ name: `${file} › ${title}`, status: test.status });
      }
    }
    for (const child of suite.suites || []) {
      walkSuite(child, [...describes, child.title]);
    }
  };
  for (const suite of node.suites || []) {
    // The top suite is the file. Its title is not a describe.
    walkSuite(suite, []);
  }
  const seen = new Map();
  return found.map((entry) => {
    const n = (seen.get(entry.name) || 0) + 1;
    seen.set(entry.name, n);
    return n === 1 ? entry : { ...entry, name: `${entry.name} #${n}` };
  });
}

function readBaseline(file) {
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);
  const first = lines[0] || "";
  const match = first.match(/^# tests:\s*(\d+)\s*$/);
  const names = [];
  const unstable = new Set();
  for (const line of lines) {
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("~ ")) {
      unstable.add(line.slice(2));
      names.push(line.slice(2));
      continue;
    }
    names.push(line);
  }
  return { total: match ? Number(match[1]) : null, names, unstable, raw: new Set(names) };
}

const tests = collect(report);
const byName = new Map(tests.map((test) => [test.name, test]));
const baseline = readBaseline(baselinePath);

const failed = tests.filter((test) => test.status === "unexpected").map((test) => test.name).sort();
fs.writeFileSync("current-failures.txt", failed.length ? `${failed.join("\n")}\n` : "");

const lines = [];
const say = (text = "") => {
  lines.push(text);
  console.log(text);
};

const errors = Array.isArray(report.errors) ? report.errors : [];
const expectedCount = baseline.total;
const incomplete =
  errors.length > 0 ||
  expectedCount === null ||
  (expectedCount > 0 && tests.length < expectedCount * 0.98);

let exitCode = 0;

if (incomplete) {
  say("INCOMPLETE RUN");
  if (errors.length) say(`report errors: ${errors.length}`);
  if (expectedCount === null) say("baseline first line must be # tests: <n>");
  else if (expectedCount > 0 && tests.length < expectedCount * 0.98) {
    say(`a shard did not report: ${tests.length} tests, baseline expects ${expectedCount}`);
  }
  exitCode = 1;
}

const baselineSet = baseline.raw;
const newly = failed.filter((name) => !baselineSet.has(name) && !baseline.unstable.has(name));
say("NEW");
if (newly.length === 0) say("(none)");
for (const name of newly) say(name);
if (newly.length) exitCode = 1;

if (!incomplete) {
  const fixed = [];
  const gone = [];
  for (const name of baseline.names) {
    if (baseline.unstable.has(name)) continue;
    const test = byName.get(name);
    if (!test) gone.push(name);
    else if (test.status === "expected") fixed.push(name);
  }
  say("FIXED, remove from baseline");
  if (fixed.length === 0) say("(none)");
  for (const name of fixed) say(name);
  if (fixed.length) {
    say("delete these lines from tests/ci-baseline-failures.txt in this PR");
    exitCode = 1;
  }
  say("GONE, remove from baseline");
  if (gone.length === 0) say("(none)");
  for (const name of gone) say(name);
  if (gone.length) {
    say("delete these lines from tests/ci-baseline-failures.txt in this PR");
    exitCode = 1;
  }
}

const flaky = tests.filter((test) => test.status === "flaky").map((test) => test.name);
say("FLAKY");
if (flaky.length === 0) say("(none)");
for (const name of flaky) say(name);

if (basePath) {
  const base = fs.existsSync(basePath) ? readBaseline(basePath) : { raw: new Set() };
  const added = baseline.names.filter((name) => !base.raw.has(name));
  const rename = String(process.env.PR_TITLE || "").includes("[baseline-rename]");
  say("ADDED TO BASELINE");
  if (added.length === 0) say("(none)");
  for (const name of added) say(name);
  if (added.length && !rename) {
    say("the baseline may only get shorter");
    exitCode = 1;
  } else if (added.length && rename) {
    say("PR title carries [baseline-rename]; the reviewer checks the renamed lines");
  }
}

const passed = tests.filter((test) => test.status === "expected").length;
const failedCount = failed.length;
const summary = `total ${tests.length}, passed ${passed}, failed ${failedCount}, flaky ${flaky.length}, new ${newly.length}, fixed ${incomplete ? 0 : "see above"}, gone ${incomplete ? 0 : "see above"}`;
say(summary);

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
}

process.exit(exitCode);
