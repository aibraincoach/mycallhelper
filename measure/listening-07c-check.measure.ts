// Slice 07 wave C: paid §9 fixture → transcription → /api/check → screen.
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:listening-07c
//
// Three runs on the sample-call fixture. Records provider per check, verbatim
// triggers in saved text, and ms from trigger phrase in the word-for-word view
// to the on-screen level change (approximation of line-end → UI; fixture timing
// uses the same path as wave A).

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "measure", "results", "07c");
const RUNS = 3;
const AUTOPLAY = "--autoplay-policy=no-user-gesture-required";
const FAKE_MEDIA = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];

test.use({ launchOptions: { args: [AUTOPLAY, ...FAKE_MEDIA] } });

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

async function runOnce(page: Page, run: number) {
  const checks: CheckMeta[] = [];
  await page.unroute("**/api/check");
  await page.route("**/api/check", async (route) => {
    const response = await route.fetch();
    const body = JSON.parse((await response.body()).toString()) as CheckMeta & { ok?: boolean };
    if (body.ok !== false && body.provider) checks.push(body);
    await route.fulfill({ response });
  });

  await seed(page);
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto("/mycallhelper/?audioSource=fixture:sample-call");
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/listening\?audioSource=fixture:sample-call$/);
  await page.getByRole("tab", { name: "Everything that was said" }).click();

  const carefulAt = await waitForLevel(page, "careful", /cut off today/i, 120_000);
  const stopAt = await waitForLevel(page, "stop", /anydesk|read me the code/i, 180_000);

  await page.getByTestId("stop-listening").click();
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
    carefulMs: carefulAt.ms,
    stopMs: stopAt.ms,
    triggers,
    verdict: call.verdict,
    checks,
  };
  writeFileSync(path.join(OUT, `e2e-run-${run}.json`), JSON.stringify(row, null, 2));
  await page.screenshot({ path: path.join(OUT, `e2e-run-${run}-saved.png`), fullPage: true });
  expect(triggers).toEqual({ "cut off today": true, "install anydesk": true, "read me the code": true });
  expect(call.verdict).toBe("stop");
  return row;
}

async function waitForLevel(
  page: Page,
  level: "careful" | "stop",
  textPattern: RegExp,
  timeout: number,
): Promise<{ ms: number }> {
  const testId = level === "careful" ? "status-careful" : "status-stop";
  const full = page.getByTestId("full-text");
  let phraseAt = 0;
  const phraseSeen = expect
    .poll(async () => {
      const t = await full.innerText();
      if (textPattern.test(t)) {
        phraseAt = Date.now();
        return true;
      }
      return false;
    }, { timeout })
    .toBe(true);
  const levelSeen = page.getByTestId(testId).waitFor({ state: "visible", timeout }).then(() => Date.now());
  const [, levelAt] = await Promise.all([phraseSeen, levelSeen]);
  return { ms: Math.max(0, levelAt - phraseAt) };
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
      providers: rows.map((r) => r.checks.map((c) => c.provider)),
    };
    writeFileSync(path.join(OUT, "e2e-summary.json"), JSON.stringify(summary, null, 2));
    writeFileSync(
      path.join(OUT, "e2e-summary.txt"),
      [
        `Wave C §9 E2E (${RUNS} runs)`,
        `careful: median ${summary.carefulMs.median} ms, worst ${summary.carefulMs.worst} ms`,
        `STOP: median ${summary.stopMs.median} ms, worst ${summary.stopMs.worst} ms`,
        "",
        ...rows.map((r, i) => `run ${i + 1} providers: ${r.checks.map((c) => c.provider).join(", ") || "(none)"}`),
      ].join("\n") + "\n",
    );
  });
});