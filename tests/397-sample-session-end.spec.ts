import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

// Issue 397: when the sample recording ends, the session closes and the screen stays.
// The person still ends the sample with I hung up. Scripted source, no paid calls.

const SCRIPTED_SAMPLE = `${APP}listening?demoSample=1&audioSource=script`;

async function openScriptedSample(page: import("@playwright/test").Page) {
  await page.goto(SCRIPTED_SAMPLE);
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
}

async function saySample(page: import("@playwright/test").Page) {
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
}

async function endRecording(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const end = (window as unknown as { __myCallHelperSampleEnded?: () => void }).__myCallHelperSampleEnded;
    end?.();
  });
}

function scriptOpen(page: import("@playwright/test").Page) {
  return page.evaluate(() => (window as unknown as { __myCallHelperScriptOpen?: number }).__myCallHelperScriptOpen ?? -1);
}

test.describe("397 sample recording ends", () => {
  test("recording ends with no press: the session closes and STOP stays", async ({ page }) => {
    test.setTimeout(60_000);
    await routeChecks(page, sampleReply);
    await openScriptedSample(page);
    await saySample(page);
    expect(await scriptOpen(page)).toBe(1);
    await endRecording(page);
    await expect.poll(() => scriptOpen(page), { timeout: 8_000 }).toBe(0);
    await page.waitForTimeout(8_000);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("listening-pill")).toBeVisible();
    await expect(page.getByTestId("listening")).toHaveAttribute("data-stopped", "off");
    await expect(page.getByTestId("after-card")).toHaveCount(0);
    await expect(page).toHaveURL(/\/listening/);
    await expect(page).not.toHaveURL(/\/call/);
  });

  test("a check that answers after the close still raises STOP", async ({ page }) => {
    test.setTimeout(60_000);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      if (body.text.toLowerCase().includes("read me the code")) await held;
      const reply = sampleReply(body.text);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: reply.level,
          notes: reply.notes,
          reasons: reply.reasons ?? [],
          highlight: reply.highlight ?? null,
          provider: "test",
          fellBack: false,
        }),
      });
    });
    await openScriptedSample(page);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
    await endRecording(page);
    await expect.poll(() => scriptOpen(page), { timeout: 8_000 }).toBe(0);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("after-card")).toHaveCount(0);
    await expect(page).toHaveURL(/\/listening/);
  });

  test("after the quiet close, I hung up still opens the after-call card and the sample end", async ({ page }) => {
    test.setTimeout(60_000);
    await routeChecks(page, sampleReply);
    await page.route("**/api/summary", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, title: "Sample call", about: ["Kevin called."], verdict: "stop", reasons: [], todo: [] }),
      }),
    );
    await openScriptedSample(page);
    await saySample(page);
    await endRecording(page);
    await expect.poll(() => scriptOpen(page), { timeout: 8_000 }).toBe(0);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("practice-bar")).toBeVisible({ timeout: 20_000 });
  });

  test("I hung up during the last-words wait closes once and keeps the summary", async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await routeChecks(page, sampleReply);
    await page.route("**/api/summary", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, title: "Sample call", about: ["Kevin called."], verdict: "stop", reasons: [], todo: [] }),
      }),
    );
    await openScriptedSample(page);
    await saySample(page);
    await endRecording(page);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("practice-bar")).toBeVisible({ timeout: 20_000 });
    expect(errors).toEqual([]);
  });

  test("a finish that rejects still closes the session and leaves STOP", async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      (window as unknown as { __myCallHelperScriptFinish?: () => Promise<void> }).__myCallHelperScriptFinish = async () => {
        throw new Error("finish rejected");
      };
    });
    await routeChecks(page, sampleReply);
    await openScriptedSample(page);
    await saySample(page);
    expect(await scriptOpen(page)).toBe(1);
    await endRecording(page);
    await expect.poll(() => scriptOpen(page), { timeout: 8_000 }).toBe(0);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("after-card")).toHaveCount(0);
    await expect(page).toHaveURL(/\/listening/);
    expect(errors).toEqual([]);
  });
});
