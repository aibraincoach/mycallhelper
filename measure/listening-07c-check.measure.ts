// Slice 07 wave C: paid §9 fixture → transcription → /api/check → screen.
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:listening-07c
//
// Three runs on the sample-call fixture. Records provider per check, verbatim
// triggers in saved text, and ms from first visible careful/STOP UI.

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "measure", "results", "07c");
const RUNS = 3;
const AUTOPLAY = "--autoplay-policy=no-user-gesture-required";
const FAKE_MEDIA = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];

test.use({ launchOptions: { args: [AUTOPLAY, ...FAKE_MEDIA] } });
test.setTimeout(60 * 60 * 1000);

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

async function seed(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("mch.firstVisitDone", "1");
    } catch {
      // about:blank
    }
  });
}

type CheckMeta = { seq: number; provider: string; servedModel?: string; fellBack?: boolean };

function trackChecks(page: Page): { checks: CheckMeta[]; detach: () => void } {
  const checks: CheckMeta[] = [];
  const onResponse = async (response: import("@playwright/test").Response) => {
    if (!response.url().includes("/api/check") || !response.ok()) return;
    try {
      const body = (await response.json()) as CheckMeta & { ok?: boolean };
      if (body.ok !== false && body.provider) checks.push(body);
    } catch {
      // ignore parse errors
    }
  };
  page.on("response", onResponse);
  return {
    checks,
    detach: () => page.off("response", onResponse),
  };
}

async function runOnce(page: Page, run: number) {
  const { checks, detach } = trackChecks(page);
  try {
  await seed(page);
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto("/mycallhelper/?audioSource=fixture:sample-call");
  await expect(page.getByTestId("start-card")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/listening\?audioSource=fixture:sample-call/, { timeout: 60_000 });

  const t0 = Date.now();
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 180_000 });
  const carefulMs = Date.now() - t0;
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 300_000 });
  const stopMs = Date.now() - t0;

  await page.getByRole("tab", { name: /Everything (that was )?said/ }).click();
  await expect(page.getByTestId("full-text")).toContainText(/read me the code/i, { timeout: 120_000 });

  await page.getByTestId("i-hung-up").click();
  await expect(page).toHaveURL(/\/call\?id=/);

  const id = new URL(page.url()).searchParams.get("id")!;
  const call = await page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ fullText: string; verdict: string }> } }).__myCallHelperDb;
    return db.getCall(callId);
  }, id);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ");
  const saved = ` ${norm(call.fullText)} `;
  const triggers = Object.fromEntries(
    ["cut off today", "install anydesk", "read me the code"].map((t) => [t, saved.includes(` ${t} `)]),
  );

  const row = {
    run,
    carefulMs,
    stopMs,
    triggers,
    verdict: call.verdict,
    checks,
  };
  writeFileSync(path.join(OUT, `e2e-run-${run}.json`), JSON.stringify(row, null, 2));
  await page.screenshot({ path: path.join(OUT, `e2e-run-${run}-saved.png`), fullPage: true });
  expect(triggers).toEqual({ "cut off today": true, "install anydesk": true, "read me the code": true });
  expect(call.verdict).toBe("stop");
  return row;
  } finally {
    detach();
  }
}

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

test.describe("wave C: §9 sample with live check (3 runs)", () => {
  test(`aggregate ${RUNS} runs`, async ({ page }) => {
    const rows = [];
    for (let run = 1; run <= RUNS; run += 1) {
      rows.push(await runOnce(page, run));
      if (run < RUNS) await page.goto("/mycallhelper/");
    }
    const summary = {
      runs: RUNS,
      carefulMs: { median: median(rows.map((r) => r.carefulMs)), worst: Math.max(...rows.map((r) => r.carefulMs)) },
      stopMs: { median: median(rows.map((r) => r.stopMs)), worst: Math.max(...rows.map((r) => r.stopMs)) },
      providers: rows.map((r) => r.checks.map((c) => `${c.provider}${c.fellBack ? "+fallback" : ""}`)),
    };
    writeFileSync(path.join(OUT, "e2e-summary.json"), JSON.stringify(summary, null, 2));
    writeFileSync(
      path.join(OUT, "e2e-summary.txt"),
      [
        `Wave C §9 E2E (${RUNS} runs)`,
        `careful UI: median ${summary.carefulMs.median} ms, worst ${summary.carefulMs.worst} ms (from listen start)`,
        `STOP UI: median ${summary.stopMs.median} ms, worst ${summary.stopMs.worst} ms`,
        "",
        ...rows.map((r, i) => `run ${i + 1} checks: ${r.checks.map((c) => c.provider).join(", ") || "(none)"}`),
      ].join("\n") + "\n",
    );
  });
});