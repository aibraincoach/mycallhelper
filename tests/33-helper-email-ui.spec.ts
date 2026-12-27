import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const FILLED_CALL = {
  id: "helper-email-summary",
  // Within the last 24 h, or the summary hides Email (#82).
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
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
  test("summary: send shows Emailed to Sarah time", async ({ page }) => {
    let posted = 0;
    await page.route("**/api/helper-email", async (route) => {
      posted += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, id: "test" }),
      });
    });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "555-0100" });
    }, FILLED_CALL);
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah");
    expect(posted).toBe(1);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    await expect(page.getByTestId("email-helper-status")).toBeVisible();
  });

  test.describe("summary route failure", () => {
    test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/] });
    test("shows Try again", async ({ page }) => {
      await page.route("**/api/helper-email", async (route) => {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "disabled" }),
        });
      });
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.evaluate(async (call) => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        await db.putCall(call);
        await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "" });
      }, FILLED_CALL);
      await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
      await waitForHydration(page);
      await page.getByTestId("call-more").click();
      await page.getByTestId("email-helper").click();
      await expect(page.getByTestId("email-helper")).toHaveText("Couldn't send. Try again.");
      await expect(page.getByTestId("email-helper-status")).toHaveCount(0);
    });
  });

  test("a call from 3 days ago still offers Email to Sarah (packet 4.7); a sent one says so", async ({ page }) => {
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(
      async ([call, startTime]) => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        await db.putCall({ ...call, id: "old-unsent", startTime });
        await db.putCall({ ...call, id: "old-sent", startTime, helperEmailedAt: startTime });
        await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "555-0100" });
      },
      [FILLED_CALL, old] as const,
    );
    await page.goto(`${APP}call?id=old-unsent`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toHaveText("Email Sarah");
    await page.goto(`${APP}call?id=old-sent`);
    await waitForHydration(page);
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah");
  });

  test("402 a sample hides the Email item, while a real saved call still sends", async ({ page }) => {
    let posted = 0;
    await page.route("**/api/helper-email", async (route) => {
      posted += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, id: "test" }),
      });
    });
    const demo = { ...FILLED_CALL, id: "demo-email", demo: true };
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async ({ demo, real }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(demo);
      await db.putCall(real);
      await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "" });
    }, { demo, real: FILLED_CALL });
    await page.goto(`${APP}call?id=${demo.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("call-menu")).toBeVisible();
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    expect(posted).toBe(0);

    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toHaveText("Email Sarah");
    await page.getByTestId("email-helper").click();
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah");
    expect(posted).toBe(1);
  });

  test("STOP auto-send shows I emailed Sarah at time", async ({ page }) => {
    let posted = 0;
    await routeChecks(page, sampleReply);
    await page.route("**/api/helper-email", async (route) => {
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
    await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah at", { timeout: 10_000 });
    expect(posted).toBe(1);
  });
});