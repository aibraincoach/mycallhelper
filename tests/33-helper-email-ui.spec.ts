import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const FILLED_CALL = {
  id: "helper-email-summary",
  startTime: "2026-12-16T11:30:00.000Z",
  length: 360,
  title: 'Call from "Doctor office"',
  about: ["Thursday at 2 pm"],
  notes: [],
  fullText: "Doctor: See you Thursday.",
  verdict: "stop" as const,
  reasons: [{ quote: "send a code", why: "Codes are often scams." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

test.describe("helper email UI (slice 13)", () => {
  test("summary: send shows Emailed to Sarah at time", async ({ page }) => {
    let posted = 0;
    await page.route("**/mycallhelper/api/helper-email", async (route) => {
      posted += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, id: "test" }),
      });
    });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "555-0100" });
    }, FILLED_CALL);
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("email-helper").click();
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
    expect(posted).toBe(1);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    await expect(page.getByTestId("email-helper-status")).toBeVisible();
  });

  test.describe("summary route failure", () => {
    test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/] });
    test("shows Try again", async ({ page }) => {
      await page.route("**/mycallhelper/api/helper-email", async (route) => {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "disabled" }),
        });
      });
      await page.goto(APP);
      await waitForHydration(page);
      await page.evaluate(async (call) => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        await db.putCall(call);
        await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "" });
      }, FILLED_CALL);
      await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
      await waitForHydration(page);
      await page.getByTestId("email-helper").click();
      await expect(page.getByTestId("email-helper")).toHaveText("Couldn't send. Try again");
      await expect(page.getByTestId("email-helper-status")).toHaveCount(0);
    });
  });

  test("demo call does not POST on summary", async ({ page }) => {
    let posted = 0;
    await page.route("**/mycallhelper/api/helper-email", async (route) => {
      posted += 1;
      await route.fulfill({ status: 200, body: "{}" });
    });
    const demo = { ...FILLED_CALL, id: "demo-email", demo: true };
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "" });
    }, demo);
    await page.goto(`${APP}call?id=${demo.id}`);
    await waitForHydration(page);
    await page.getByTestId("email-helper").click();
    expect(posted).toBe(0);
  });

  test("STOP auto-send shows Emailed Sarah at time", async ({ page }) => {
    let posted = 0;
    await routeChecks(page, sampleReply);
    await page.route("**/mycallhelper/api/helper-email", async (route) => {
      posted += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    });
    await openScripted(page, { helper: { ...SARAH, email: "delivered@resend.dev" } });
    for (const line of SAMPLE_LINES.slice(0, 3)) await say(page, line);
    await say(page, SAMPLE_LINES[3]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-email-status")).toContainText("Emailed Sarah at", { timeout: 10_000 });
    expect(posted).toBe(1);
  });
});