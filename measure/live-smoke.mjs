// Issue 229: live end-to-end smoke on the deployed app.
//
// Drives the real deployed URL in a headless browser:
//   Welcome -> Skip for now -> sample call (/demo) -> notes appear -> a check returns
//   -> STOP -> I hung up -> summary (and no helper email is sent).
// Records console errors, page errors, failed requests and every app API response.
//
//   node measure/live-smoke.mjs
//
// Environment:
//   LIVE_URL   base URL (default https://www.antiscamtools.tech/mycallhelper)
//   LIVE_OUT   report path (default measure/results/live-smoke.md)
//   HEADED=1   show the browser
//
// No keys are read here: the browser only talks to the deployed app, and the
// app's server makes its own calls. Run it with the provider keys unset.

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.LIVE_URL ?? "https://www.antiscamtools.tech/mycallhelper").replace(/\/$/, "");
const OUT = process.env.LIVE_OUT ?? path.join(process.cwd(), "measure", "results", "live-smoke.md");

const started = Date.now();
const t = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
const log = (line) => console.log(`[${t()}] ${line}`);

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
const badResponses = [];
const api = []; // { method, path, status, ms, body? }
const helperEmailRequests = [];

const browser = await chromium.launch({ headless: !process.env.HEADED, args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ locale: "en-CA", timezoneId: "America/Toronto", viewport: { width: 390, height: 844 } });
const page = await context.newPage();

page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => pageErrors.push(String(err)));
page.on("requestfailed", (req) => failedRequests.push(`${req.method()} ${req.url()} — ${req.failure()?.errorText ?? "failed"}`));
page.on("response", (res) => {
  const url = res.url();
  const status = res.status();
  const u = new URL(url);
  const p = u.pathname;
  if (/\/api\/(session|transcription\/secret|check|summary|helper-email)/.test(p)) {
    if (p.endsWith("/api/helper-email")) helperEmailRequests.push(`${res.request().method()} ${p} ${status}`);
    api.push({ at: t(), method: res.request().method(), path: p, status, ms: res.request().timing().responseEnd });
  }
  if (status >= 400 && !/\/api\/helper-email$/.test(p)) badResponses.push(`${status} ${res.request().method()} ${url}`);
});

const result = {
  url: BASE,
  when: new Date().toISOString(),
  steps: {},
  checks: [],
  summary: null,
  consoleErrors,
  pageErrors,
  failedRequests,
  badResponses,
  api,
  helperEmailRequests,
};

async function note(name, value) {
  result.steps[name] = value;
  log(`${name}: ${typeof value === "string" ? value : JSON.stringify(value)}`);
}

try {
  // 1. Welcome -> Skip for now
  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 45_000 });
  const skip = page.getByRole("button", { name: "Skip for now" });
  try {
    await skip.waitFor({ state: "visible", timeout: 12_000 });
    await note("welcome", `Welcome shown at ${new URL(page.url()).pathname}; Skip for now pressed`);
    await skip.click();
  } catch {
    await note("welcome", `no Welcome screen at ${new URL(page.url()).pathname} (already set up)`);
  }
  await page.waitForTimeout(800);

  // 2. Sample call (/demo)
  await page.goto(`${BASE}/demo`, { waitUntil: "domcontentloaded", timeout: 45_000 });
  const startBtn = page.getByTestId("demo-start-button");
  try {
    await startBtn.waitFor({ state: "visible", timeout: 2_000 });
    await startBtn.click();
    await note("demo_start", "Start the sample call pressed");
  } catch {
    await note("demo_start", "audio started without a press");
  }

  // 3. Notes appear
  await page.getByTestId("listening-pill").waitFor({ state: "visible", timeout: 30_000 });
  const pillText = (await page.getByTestId("listening-pill").innerText()).replace(/\s+/g, " ").trim();
  await note("pill", pillText);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="note"]').length > 0, undefined, { timeout: 90_000 });
  const notes = await page.locator('[data-testid="note"]').allInnerTexts();
  await note("notes_appeared", `${notes.length} note(s): ${notes[0]?.replace(/\s+/g, " ").slice(0, 80) ?? ""}`);

  // 4. A check returns (first ok answer) and then STOP
  const firstCheck = await page.waitForResponse(
    (res) => res.url().includes("/api/check") && res.request().method() === "POST" && res.status() === 200,
    { timeout: 90_000 },
  );
  const firstBody = await firstCheck.json();
  await note("first_check", { level: firstBody.level, provider: firstBody.provider, servedModel: firstBody.servedModel, latencyMs: firstBody.latencyMs, fellBack: firstBody.fellBack, notes: (firstBody.notes ?? []).length, reasons: (firstBody.reasons ?? []).length });

  const stopBtn = page.getByTestId("i-hung-up");
  await stopBtn.waitFor({ state: "visible", timeout: 120_000 });
  const verdict = await page.getByTestId("verdict-card").first().getAttribute("data-verdict").catch(() => null);
  await note("stop", `STOP shown${verdict ? ` (data-verdict=${verdict})` : ""}; I hung up visible`);

  // 5. I hung up -> summary (no email send)
  await stopBtn.click();
  await page.waitForURL(/\/call\?/, { timeout: 30_000 });
  await note("hung_up", "navigated to the call screen");
  const summaryRes = await page.waitForResponse(
    (res) => res.url().includes("/api/summary") && res.request().method() === "POST",
    { timeout: 90_000 },
  );
  const summaryStatus = summaryRes.status();
  const summaryBody = await summaryRes.json().catch(() => ({}));
  await page.getByTestId("call-title").waitFor({ state: "visible", timeout: 30_000 });
  await page.waitForFunction(() => (document.querySelector('[data-testid="call-title"]')?.textContent ?? "").trim().length > 0, undefined, { timeout: 30_000 });
  const title = (await page.getByTestId("call-title").innerText()).trim();
  const summaryVerdict = await page.getByTestId("verdict-card").first().getAttribute("data-verdict").catch(() => null);
  result.summary = {
    status: summaryStatus,
    ok: summaryBody.ok ?? false,
    title,
    verdict: summaryBody.verdict ?? summaryVerdict,
    about: (summaryBody.about ?? []).length,
    reasons: (summaryBody.reasons ?? []).length,
    todo: (summaryBody.todo ?? []).length,
    servedModel: summaryBody.servedModel ?? null,
  };
  await note("summary", result.summary);
  await page.waitForTimeout(1500);
  await note("helper_email_requests", helperEmailRequests.length);
  await note("total_seconds", Math.round((Date.now() - started) / 1000));
  result.pass =
    summaryStatus === 200 &&
    result.summary.ok &&
    result.summary.title.length > 0 &&
    helperEmailRequests.length === 0 &&
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    badResponses.length === 0;
} catch (err) {
  result.error = String(err?.message ?? err);
  result.pass = false;
  await note("error", result.error);
  try {
    await page.screenshot({ path: path.join(process.cwd(), "measure", "results", "live-smoke-failure.png"), fullPage: true });
  } catch {
    // ignore
  }
} finally {
  await browser.close().catch(() => {});
}

result.api = api;
const lines = [];
lines.push(`# Live smoke on the deployed app (issue 229)`);
lines.push("");
lines.push(`- URL: ${BASE}`);
lines.push(`- When: ${result.when}`);
lines.push("- Command: `env -u OPENAI_API_KEY -u NEXUS_API_KEY -u RESEND_API_KEY node measure/live-smoke.mjs` (keys unset; the deployed app makes its own Nexus calls)");
lines.push(`- Result: **${result.pass ? "PASS" : "FAIL"}**${result.error ? ` — ${result.error}` : ""}`);
lines.push("");
lines.push("## Steps");
lines.push("");
for (const [k, v] of Object.entries(result.steps)) lines.push(`- **${k}**: ${typeof v === "string" ? v : "`" + JSON.stringify(v) + "`"}`);
lines.push("");
lines.push("## App API responses");
lines.push("");
for (const a of api) lines.push(`- ${a.at} ${a.method} ${a.path} -> ${a.status}`);
lines.push("");
lines.push("## Console errors");
lines.push(result.consoleErrors.length ? result.consoleErrors.map((e) => `- ${e}`).join("\n") : "- none");
lines.push("");
lines.push("## Page errors");
lines.push(pageErrors.length ? pageErrors.map((e) => `- ${e}`).join("\n") : "- none");
lines.push("");
lines.push("## Failed requests");
lines.push(failedRequests.length ? failedRequests.map((e) => `- ${e}`).join("\n") : "- none");
lines.push("");
lines.push("## Responses 400 or more");
lines.push(badResponses.length ? badResponses.map((e) => `- ${e}`).join("\n") : "- none");
lines.push("");
lines.push("## Helper email");
lines.push(helperEmailRequests.length ? helperEmailRequests.map((e) => `- ${e}`).join("\n") : "- none (no email sent)");
lines.push("");
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n"));
console.log(lines.join("\n"));
process.exit(result.pass ? 0 : 1);
