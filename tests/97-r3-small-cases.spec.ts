import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";
import { clampHelperName, HELPER_NAME_MAX } from "../lib/helper";
import { HELPER_EMAIL_LIMITS } from "../lib/helper-email/limits";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Issue 233 (Arshan pass A, R3 small cases): emoji and a 5,000-character helper
// name, phone rotate while listening, and My calls dates in the browser's time zone.

const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

test.describe("R3 helper name: emoji and 5,000 characters", () => {
  test("clampHelperName keeps 80 characters by code point and never splits an emoji", () => {
    expect(HELPER_NAME_MAX).toBe(80);
    expect(HELPER_EMAIL_LIMITS.nameChars).toBe(80);
    expect(clampHelperName("a".repeat(5000))).toBe("a".repeat(80));
    const emoji = "😀".repeat(100);
    const cut = clampHelperName(emoji);
    expect([...cut].length).toBe(80);
    expect(loneSurrogate.test(cut)).toBe(false);
    expect(cut).toBe("😀".repeat(80));
    expect(clampHelperName("Zoë 🎉")).toBe("Zoë 🎉");
  });

  test("Welcome keeps a pasted 5,000-character name to 80 and saves an emoji name whole", async ({ page }) => {
    // PR #299: the helper form lives in edit mode.
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    const name = page.locator('input[name="name"]');
    await name.waitFor({ state: "visible", timeout: 10_000 });
    await name.fill("a".repeat(5000));
    expect(await name.inputValue()).toHaveLength(80);
    await name.fill("😀".repeat(100));
    const value = await name.inputValue();
    expect([...value].length).toBe(80);
    expect(loneSurrogate.test(value)).toBe(false);
    await name.fill("Zoë 🎉");
    await page.locator('input[name="email"]').fill("helper@example.com");
    await page.getByTestId("welcome-save").click();
    await expect(page).not.toHaveURL(/welcome/, { timeout: 10_000 });
    const saved = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { getHelper(): Promise<{ name?: string } | null> } }).__myCallHelperDb;
      return (await db.getHelper())?.name ?? null;
    });
    expect(saved).toBe("Zoë 🎉");
  });

  test("Welcome cuts an already-saved long helper name to 80 whole characters on readback", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { setHelper(helper: { name: string; email: string; phone: string }): Promise<void> } }).__myCallHelperDb;
      await db.setHelper({ name: "😀".repeat(100), email: "helper@example.com", phone: "" });
    });
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    const name = page.locator('input[name="name"]');
    await expect(name).toBeEnabled();
    expect(await name.inputValue()).toBe("😀".repeat(80));
    // The other screens read the same record.
    const read = await page.evaluate(async () => (await (window as unknown as { __myCallHelperDb: { getHelper(): Promise<{ name: string } | undefined> } }).__myCallHelperDb.getHelper())?.name);
    expect(read).toBe("😀".repeat(80));
  });

  test("the helper-email route counts code points: an 80-emoji name is sent whole, 81 is refused", async () => {
    const previousSessionSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "test-helper-email-session-secret";
    try {
      process.env.HELPER_EMAIL_ENABLED = "on";
      process.env.RESEND_API_KEY = "test-key";
      resetPaidRouteBucketsForTests();
      resetHelperEmailCapsForTests();
      const sent: string[] = [];
      const fetchImpl = ((_url: string, init?: RequestInit) => {
        sent.push(String(init?.body ?? ""));
        return Promise.resolve(new Response(JSON.stringify({ id: "x" }), { status: 200 }));
      }) as unknown as typeof fetch;
      const body = (name: string, callId: string) => ({
        callId,
        trigger: "stop",
        demo: false,
        helper: { name, email: "delivered@resend.dev" },
        call: { startTime: new Date().toISOString(), verdict: "stop", reasons: [] },
      });
      const req = (b: object) =>
        new Request(`${MCH_TEST_BASE}/api/helper-email`, {
          method: "POST",
          headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "content-type": "application/json" },
          body: JSON.stringify(b),
        });
      const eighty = "😀".repeat(80);
      const ok = await handleHelperEmailRequest(req(body(eighty, `call-${Date.now()}-emoji80`)), "k", { fetchImpl, log: () => {} });
      expect(ok.status).toBe(200);
      expect(sent).toHaveLength(1);
      const tooLong = await handleHelperEmailRequest(req(body("😀".repeat(81), `call-${Date.now()}-emoji81`)), "k", { fetchImpl, log: () => {} });
      expect(tooLong.status).toBe(400);
      expect(sent).toHaveLength(1);
    } finally {
      if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = previousSessionSecret;
    }
  });
});

test.describe("R3 phone rotate while listening", () => {
  test("portrait -> landscape -> portrait keeps the pill and notes on screen with no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: null });
    for (const line of SAMPLE_LINES.slice(0, 2)) await say(page, line);
    await expect(page.getByTestId("listening-pill")).toBeVisible();
    await expect(page.getByTestId("note").first()).toBeVisible();
    for (const [w, h] of [
      [844, 390],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      await expect(page.getByTestId("listening-pill")).toBeVisible();
      await expect(page.getByTestId("note").first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${w}x${h} sideways scroll`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe("R3 My calls dates follow the browser time zone", () => {
  // 2026-12-10T04:30:00Z is Wednesday Dec 9, 11:30 PM in Toronto and Thursday Dec 10, 1:30 PM in Tokyo.
  const START = "2026-12-10T04:30:00.000Z";
  for (const zone of [
    { id: "America/Toronto", heading: "Wednesday, December 9", time: "11:30 PM" },
    { id: "Asia/Tokyo", heading: "Thursday, December 10", time: "1:30 PM" },
  ]) {
    test(`a call at ${START} shows as ${zone.heading} ${zone.time} in ${zone.id}`, async ({ browser }) => {
      const context = await browser.newContext({ timezoneId: zone.id });
      await context.addInitScript(() => {
        try {
          window.localStorage.setItem("mch.firstVisitDone", "1");
        } catch {
          // about:blank
        }
      });
      const page = await context.newPage();
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.evaluate(async (startTime) => {
        const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
        await db.putCall({
          id: "tz-call-1",
          startTime,
          length: 120,
          title: "Call from the bank",
          about: [],
          notes: [],
          fullText: "Hello.",
          verdict: "ok",
          reasons: [],
          todoStates: {},
          falseAlarm: false,
          hungUp: true,
        });
      }, START);
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await expect(page.getByTestId("call-day-group").first()).toContainText(zone.heading, { timeout: 10_000 });
      const row = page.getByTestId("call-list").locator("li").first();
      await expect(row).toContainText(zone.time);
      await context.close();
    });
  }
});
