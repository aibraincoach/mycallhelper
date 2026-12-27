import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, type CheckLog } from "./listening-script";

// Issue 380 (designer 2026-12-26, PM 2026-12-27): after hang-up the last words are
// checked once before the call is treated as finished. Fake providers only.

const FIRST = SAMPLE_LINES[0];
const STOP_LINE = SAMPLE_LINES[4];
const CAREFUL_LINE = SAMPLE_LINES[1];
const STOP_QUOTE = "Read me the code we just texted you";
const STOP_WHY = "That code unlocks your account. Keep it private.";
const CAREFUL_WHY = "Real companies don't rush you like this.";
const NO_CALL_BACK = "Don't call them back.";
const UNCHECKED_HEADING = "I couldn't check this call";
const PARTLY_HEADING = "I couldn't check all of this call";

async function savedCall(page: import("@playwright/test").Page) {
  return page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { getAllCalls(): Promise<Array<Record<string, unknown>>> } }).__myCallHelperDb;
    const calls = await db.getAllCalls();
    return calls[0] ?? null;
  });
}

async function holdChecks(
  page: import("@playwright/test").Page,
  shouldHold: (text: string) => boolean,
): Promise<{ release: () => void; log: CheckLog }> {
  const log: CheckLog = [];
  let release: (() => void) | null = null;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await routeChecks(page, sampleReply, log);
  await page.route("**/api/check", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
    log.push({ text: body.text, seq: body.seq });
    if (shouldHold(body.text)) await held;
    const r = sampleReply(body.text);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        seq: body.seq,
        level: r.level,
        notes: r.notes,
        reasons: r.reasons ?? [],
        highlight: r.highlight ?? null,
        provider: "test",
        fellBack: false,
      }),
    });
  });
  return { release: () => release?.(), log };
}

test.describe("380 last words", () => {
  test("a last STOP line shows the after-call STOP card, with no I hung up", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("bar-status")).toHaveText("No warning signs", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();

    // While the last check is held, the after-call card waits: no new line, no spinner text.
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Checking…")).toHaveCount(0);
    await expect(page.getByText(/spinner/i)).toHaveCount(0);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);

    release();
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible({ timeout: 10_000 });
    await expect(stop).toContainText("STOP");
    await expect(stop).toContainText(NO_CALL_BACK);
    await expect(stop).toContainText(STOP_WHY);
    await expect(page.getByTestId("stop-quote")).toContainText(STOP_QUOTE);
    await expect(page.getByTestId("stop-call")).toContainText("Call");
    await expect(page.getByTestId("stop-call")).toContainText("Sarah");
    await expect(page.getByTestId("false-alarm")).toHaveText("This is a false alarm");
    await expect(page.getByTestId("i-hung-up")).toHaveCount(0);
    await expect(page.getByText("Hang up now.")).toHaveCount(0);
  });

  test("a last Be careful line is saved as Be careful with its reason", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("cut off today"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("bar-status")).toHaveText("No warning signs", { timeout: 15_000 });
    await say(page, CAREFUL_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    release();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("after-stay").click();
    await page.getByTestId("after-see").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    const saved = await savedCall(page);
    expect(saved?.verdict).toBe("careful");
    expect(JSON.stringify(saved?.reasons ?? [])).toContain(CAREFUL_WHY);
  });

  test("a held last check waits with no new line, then the earlier result stands after 10 seconds", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("bar-status")).toHaveText("No warning signs", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Checking…")).toHaveCount(0);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
    await page.waitForTimeout(10_500);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
    await expect(page.getByTestId("after-card")).toBeVisible();
    await page.getByTestId("after-stay").click();
    await page.getByTestId("after-see").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const saved = await savedCall(page);
    expect(saved?.verdict).toBe("ok");
    expect(saved?.checked).toBe(true);
    expect(typeof saved?.checkedUpTo).toBe("number");
    expect((saved?.checkedUpTo as number) < String(saved?.fullText ?? "").length).toBe(true);
  });

  test.describe("failed last check", () => {
    test.use({ allowedConsoleErrors: [/503|Failed to load resource/] });

    test("a failed last check is not saved as No warning signs", async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await routeChecks(page, sampleReply);
      await page.route("**/api/check", async (route) => {
        const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
        if (body.text.includes("Read me the code")) {
          await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
          return;
        }
        const r = sampleReply(body.text);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            seq: body.seq,
            level: r.level,
            notes: r.notes,
            reasons: r.reasons ?? [],
            highlight: r.highlight ?? null,
            provider: "test",
            fellBack: false,
          }),
        });
      });
      await page.route("**/api/summary", (r) =>
        r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
      );
      await openScripted(page, { helper: SARAH });
      await say(page, FIRST);
      await expect(page.getByTestId("bar-status")).toHaveText("No warning signs", { timeout: 15_000 });
      await say(page, STOP_LINE);
      await page.getByTestId("stop-listening").click();
      await page.getByTestId("after-stay").click({ timeout: 15_000 });
      await page.getByTestId("after-see").click();
      await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
      await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText("No warning signs")).toHaveCount(0);
      const heading = page.getByTestId("verdict-card").getByRole("heading");
      await expect(heading).toHaveText(new RegExp(`${UNCHECKED_HEADING}|${PARTLY_HEADING}`));
    });
  });

  test("a STOP found after hang-up sends the helper email once", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    let posts = 0;
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await page.route("**/api/helper-email", async (route) => {
      posts += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("bar-status")).toHaveText("No warning signs", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => posts, { timeout: 10_000 }).toBe(1);
  });

  test("already at STOP: hang-up sends no extra last check", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(page, sampleReply, log);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    const before = log.length;
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    expect(log.length).toBe(before);
  });

  test("a call with no words: hang-up sends no check and does not wait", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(page, sampleReply, log);
    await openScripted(page, { helper: SARAH });
    const started = Date.now();
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(log.length).toBe(0);
  });

  test("leaving during the wait still saves the call", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("bar-status")).toHaveText("No warning signs", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const saved = await savedCall(page);
    expect(saved).not.toBeNull();
    expect(String(saved?.fullText ?? "")).toContain(FIRST);
  });
});
