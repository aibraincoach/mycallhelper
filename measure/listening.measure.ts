// Slice 07 wave A, the paid half: the real path with real OpenAI.
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:listening
//
// Proves, through the real browser path (our secret route -> WebRTC ->
// gpt-live-transcribe -> screen -> IndexedDB):
//   1. the first-visit path to a live session, press by press (PM decision D1:
//      Skip for now, Start listening, Continue, Allow);
//   2. the §9 sample call, played as the microphone, appears as text and is
//      saved, with the trigger phrases verbatim;
//   3. a reload mid-call keeps the text already said;
//   4. §4.8 c: losing the network mid-call shows "I've lost the internet
//      connection", keeps the text, and "Try again" resumes.
// Every capture goes to measure/results/07a/.

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "measure", "results", "07a");
const shot = (name: string) => path.join(OUT, name);
const AUTOPLAY = "--autoplay-policy=no-user-gesture-required";
const FAKE_MEDIA = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];

// One browser configuration for every test in this file (Playwright does not
// allow launchOptions per describe). A fake microphone does no harm to the
// fixture tests, which take their audio from the dev fixture switch.
test.use({ launchOptions: { args: [AUTOPLAY, ...FAKE_MEDIA] } });

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

async function seed(page: Page, firstVisitDone: boolean) {
  await page.addInitScript((done) => {
    try {
      if (done) localStorage.setItem("mch.firstVisitDone", "1");
    } catch {
      // about:blank
    }
  }, firstVisitDone);
}

async function savedCall(page: Page, id: string) {
  return page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return db.getCall(callId);
  }, id);
}

const activeCallId = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.activeCall"));

test.describe("first visit to a live session (D1: four presses)", () => {
  test("Skip for now -> Start listening -> Continue -> Allow", async ({ page }) => {
    const presses: string[] = [];
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto("/mycallhelper/");
    await expect(page).toHaveURL(/\/welcome$/);
    await page.screenshot({ path: shot("path-0-first-visit-welcome.png") });

    await page.getByRole("button", { name: "Skip for now" }).click();
    presses.push("Skip for now");
    await expect(page.getByTestId("start-card")).toBeVisible();
    await page.screenshot({ path: shot("path-1-my-calls.png") });

    await page.getByRole("button", { name: "Start listening" }).click();
    presses.push("Start listening");
    await expect(page.getByRole("heading", { level: 1, name: "One more step" })).toBeVisible();
    await page.screenshot({ path: shot("path-2-one-more-step.png") });

    await page.getByRole("button", { name: "Continue" }).click();
    presses.push("Continue");
    // The browser's own prompt: Chromium's fake media UI answers it with Allow,
    // because a headless browser can't click its own prompt.
    presses.push("Allow (the browser prompt, answered by Chromium's fake media UI)");

    await expect(page).toHaveURL(/\/listening$/);
    await expect(page.getByTestId("listening-pill")).toBeVisible();
    await expect(page.getByTestId("hearing-line")).toBeVisible();
    // A live session: no §4.8 c/d after the session has had time to start.
    await page.waitForTimeout(6000);
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    await expect(page.getByTestId("problem-c")).toHaveCount(0);
    await page.screenshot({ path: shot("path-3-listening-live.png") });

    writeFileSync(path.join(OUT, "path-presses.txt"), presses.map((p, i) => `${i + 1}. ${p}`).join("\n") + "\n");
    expect(presses).toHaveLength(4);
    await page.getByTestId("stop-listening").click();
    await expect(page).toHaveURL(/\/call\?id=/);
  });
});

test.describe("the §9 sample call through the real path", () => {

  test("text appears, is saved, and the triggers are verbatim", async ({ page }) => {
    await seed(page, true);
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto("/mycallhelper/?audioSource=fixture:sample-call");
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page).toHaveURL(/\/listening\?audioSource=fixture:sample-call$/);
    const text = page.getByTestId("full-text");
    await expect(text).toContainText("cut off today", { timeout: 20_000 });
    await expect(text).toContainText("AnyDesk", { timeout: 30_000 });
    await expect(text).toContainText("minutes", { timeout: 30_000 });
    await page.screenshot({ path: shot("sample-call-listening.png"), fullPage: true });
    const id = (await activeCallId(page))!;

    await page.getByTestId("stop-listening").click();
    await expect(page).toHaveURL(/\/call\?id=/);
    await expect(page.getByTestId("saved-full-text")).toContainText("Read me the code");
    await page.screenshot({ path: shot("sample-call-saved.png"), fullPage: true });
    const call = await savedCall(page, id);
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ");
    const saved = ` ${norm(call.fullText)} `;
    const triggers = Object.fromEntries(["cut off today", "install anydesk", "read me the code"].map((t) => [t, saved.includes(` ${t} `)]));
    writeFileSync(path.join(OUT, "sample-call-saved.json"), JSON.stringify({ id, length: call.length, fullText: call.fullText, triggers }, null, 2));
    expect(triggers).toEqual({ "cut off today": true, "install anydesk": true, "read me the code": true });
    expect(call.length).toBeGreaterThan(15);
  });

  test("a reload mid-call keeps what was already said", async ({ page }) => {
    await seed(page, true);
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto("/mycallhelper/?audioSource=fixture:sample-call");
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page.getByTestId("full-text")).toContainText("cut off today", { timeout: 20_000 });
    const id = (await activeCallId(page))!;
    // The screen updates on the completed event; the write-through to storage
    // is its own committed write just after. Wait for it before reading.
    await expect
      .poll(async () => ((await savedCall(page, id))?.fullText ?? "") as string, { timeout: 10_000 })
      .toContain("cut off today");
    const before = (await savedCall(page, id)).fullText as string;
    expect(before).toContain("cut off today");

    await page.reload();
    // Same call, and the text said before the reload is back on screen at once
    // (from storage). The fixture restarts from the beginning after a reload
    // (a real microphone would just carry on), so only "before" is asserted.
    await expect(page.getByTestId("full-text")).toContainText(before.trim().slice(0, 60), { timeout: 5000 });
    expect(await activeCallId(page)).toBe(id);
    await page.screenshot({ path: shot("reload-mid-call.png"), fullPage: true });
    writeFileSync(path.join(OUT, "reload-mid-call.json"), JSON.stringify({ id, savedBeforeReload: before }, null, 2));
    await page.getByTestId("stop-listening").click();
    await expect(page).toHaveURL(/\/call\?id=/);
    expect(new URL(page.url()).searchParams.get("id")).toBe(id);
  });

  test("§4.8 c: losing the network keeps the text; Try again resumes", async ({ page, context }) => {
    await seed(page, true);
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto("/mycallhelper/?audioSource=fixture:sample-call");
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page.getByTestId("full-text")).toContainText("cut off today", { timeout: 20_000 });
    const before = await page.getByTestId("full-text").innerText();

    await context.setOffline(true);
    await expect(page.getByTestId("problem-c")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("problem-c").getByRole("heading")).toHaveText("I've lost the internet connection");
    await expect(page.getByTestId("full-text")).toContainText(before.slice(0, 60));
    await expect(page.getByTestId("listening-pill")).toBeVisible();
    await page.screenshot({ path: shot("problem-c-offline.png"), fullPage: true });

    await context.setOffline(false);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("problem-c")).toHaveCount(0, { timeout: 15_000 });
    // New text arrives after resuming.
    await expect
      .poll(async () => (await page.getByTestId("full-text").innerText()).length, { timeout: 30_000 })
      .toBeGreaterThan(before.length);
    await page.screenshot({ path: shot("problem-c-resumed.png"), fullPage: true });
    await page.getByTestId("stop-listening").click();
    await expect(page).toHaveURL(/\/call\?id=/);
  });
});
