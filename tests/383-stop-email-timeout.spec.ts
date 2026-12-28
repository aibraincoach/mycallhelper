import { expect, test } from "./fixtures";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 383 (designer: existing words only): at STOP the email line follows the send result,
// never "a send was started". A request that never answers has a time limit and then shows the
// existing failure line; a storage read that fails after the send still leaves "Emailing…".

const stopReply = (text: string) => {
  const t = text.toLowerCase();
  if (t.includes("read me the code") || t.includes("install anydesk")) {
    return {
      level: "stop" as const,
      notes: ["Asks me to read him the code he texted."],
      reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }],
      highlight: 0,
    };
  }
  return { level: "ok" as const, notes: ["Says he is Kevin from the phone company."] };
};

test.describe("383 STOP email line", () => {
  test.use({ allowedConsoleErrors: [/503|502|Failed to load resource|net::ERR_FAILED/] });

  test("the send never answers: after the time limit the line is the failure line, not Emailing…", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await routeChecks(page, stopReply);
    let hit = false;
    let posts = 0;
    await page.route("**/api/helper-email", () => {
      hit = true;
      posts += 1;
      return new Promise(() => {});
    });
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    const status = page.getByTestId("stop-email-status");
    await expect(status).toHaveText("Emailing Sarah…");
    // Wait until the request is really in flight (its timer is set), then let the clock pass 10 s.
    await expect.poll(() => hit, { timeout: 10_000 }).toBe(true);
    await page.clock.fastForward(10_000);
    await expect(status).toHaveText("I couldn't email Sarah. Call them.", { timeout: 10_000 });
    await expect(status).not.toHaveText("Emailing Sarah…");
    // One send stays in flight: the timeout does not start a second request.
    expect(posts).toBe(1);
  });

  test("a skip after the send starts shows sent from the call record", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, stopReply);
    let posts = 0;
    await page.route("**/api/helper-email", async (route) => {
      posts += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    // The stored call is already emailed; the screen's copy is not. The send skips, and the line reads the record.
    const emailedAt = "2026-12-26T22:00:00.000Z";
    await page.evaluate(async (at) => {
      const id = sessionStorage.getItem("mch.activeCall");
      const db = (window as unknown as { __myCallHelperDb: { markHelperEmailed(id: string, at: string): Promise<void> } }).__myCallHelperDb;
      await db.markHelperEmailed(id!, at);
    }, emailedAt);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    const status = page.getByTestId("stop-email-status");
    await expect(status).toHaveText(/I emailed Sarah at /, { timeout: 10_000 });
    await expect(status).not.toHaveText("Emailing Sarah…");
    expect(posts).toBe(0);
  });

  test("the storage read fails after the send: the line leaves Emailing… and says it was sent", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, stopReply);
    await page.addInitScript(() => {
      const orig = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function get(query: IDBValidKey | IDBKeyRange) {
        if ((window as unknown as { __failCallsGet?: boolean }).__failCallsGet && this.name === "calls") {
          throw new DOMException("boom", "UnknownError");
        }
        return orig.call(this, query);
      };
    });
    await page.route("**/api/helper-email", async (route) => {
      // The send succeeds; only the storage read after it fails.
      await page.evaluate(() => ((window as unknown as { __failCallsGet?: boolean }).__failCallsGet = true));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    const status = page.getByTestId("stop-email-status");
    await expect(status).toHaveText(/I emailed Sarah at /, { timeout: 10_000 });
    await expect(status).not.toHaveText("Emailing Sarah…");
  });
});
