import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";

/**
 * Slice 52 (designer review against the Arshan bar), lane L3: the Summary page's action feedback.
 * F5 the email result, F6 the delete dialog, F12 failed writes, F13 the writing status. F4 (the
 * name editor) is slice 59's (PR 187, tests/87). F11 (the tab's name) waits for slice 49a's
 * dictionary, so nothing here asserts a new tab name.
 */

const CALL = {
  id: "summary-review",
  // Within the last 24 h, or the summary hides Email (issue 82).
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 240,
  title: "Call from the bank",
  about: ["A question about a card"],
  notes: [],
  fullText: "Bank: We need to check your card.",
  verdict: "careful" as const,
  reasons: [{ quote: "check your card", why: "Banks don't ask that on a call." }],
  todoStates: { "Write down the number they called from": false },
  falseAlarm: false,
  hungUp: false,
};

async function seed(page: Page, call: Record<string, unknown> = CALL, withHelper = false): Promise<void> {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(
    async ({ record, helper }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(record);
      if (helper) await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "555-0100" });
    },
    { record: call, helper: withHelper },
  );
}

async function openCall(page: Page, id = CALL.id): Promise<void> {
  await page.goto(`${APP}call?id=${id}`);
  await waitForHydration(page);
  await expect(page.getByTestId("call-summary")).toBeVisible();
}

/** Every IndexedDB write from now on fails (reads still work). */
async function failWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase["transaction"]>) {
      if (args[1] === "readwrite") throw new DOMException("Injected write failure", "QuotaExceededError");
      return original.apply(this, args);
    } as IDBDatabase["transaction"];
  });
}

test.describe("F5: the email result is announced and keeps focus", () => {
  test("sending, then the emailed line, in one status region; focus lands on the line", async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/mycallhelper/api/helper-email", async (route) => {
      await held;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "t" }) });
    });
    await seed(page, CALL, true);
    await openCall(page);
    const live = page.getByTestId("email-helper-live");
    // Issue 282: Email Sarah is a menu item; the emailed line is the status region under the chips.
    await page.getByTestId("call-more").click();
    const emailButton = page.getByTestId("email-helper");
    await expect(emailButton).toHaveText("Email Sarah");
    await emailButton.click();
    await expect(emailButton).toHaveText("Sending…");
    release();
    await expect(live).toHaveAttribute("role", "status");
    await expect(live).toContainText("Emailed to Sarah at");
    await expect(page.getByTestId("email-helper-status")).toBeFocused();
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  });

  test.describe("failure", () => {
    test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/] });
    test("the failure is in the status region and focus is back on the button", async ({ page }) => {
      await page.route("**/mycallhelper/api/helper-email", async (route) => {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) });
      });
      await seed(page, CALL, true);
      await openCall(page);
      await page.getByTestId("call-more").click();
      await page.getByTestId("email-helper").click();
      await expect(page.getByTestId("email-helper")).toHaveText("Couldn't send. Try again.");
      await expect(page.getByTestId("email-helper")).toBeFocused();
      await expect(page.getByTestId("email-helper-live")).toHaveCount(0);
    });
  });
});

test.describe("Issue 204: one email per press, and a failure always gives the button back", () => {
  test("two quick presses send one email; the button stays busy until the emailed line is there", async ({ page }) => {
    let posts = 0;
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/mycallhelper/api/helper-email", async (route) => {
      posts += 1;
      await held;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "t" }) });
    });
    await seed(page, CALL, true);
    await openCall(page);
    await page.getByTestId("call-more").click();
    const button = page.getByTestId("email-helper");
    // Two presses in the same moment, before React can render the busy button.
    await button.evaluate((b: HTMLButtonElement) => {
      b.click();
      b.click();
    });
    await expect(button).toBeDisabled();
    await expect(button).toHaveText("Sending…");
    // A third press while the send is running: the button is disabled, so nothing happens.
    await button.click({ force: true });
    release();
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
    await expect(page.getByTestId("email-helper-status")).toBeFocused();
    await expect(button).toHaveCount(0);
    expect(posts).toBe(1);
    // The stored send keeps it at one after a reload too: the button is gone, the line stays.
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    expect(posts).toBe(1);
  });

  test("a send that went but can't be stored still shows the emailed line; a retry learns it was sent", async ({ page }) => {
    // Stands in for the server: the first request sends; later ones answer "already sent".
    let sends = 0;
    let requests = 0;
    const SENT_AT = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    await page.route("**/mycallhelper/api/helper-email", async (route) => {
      requests += 1;
      if (sends === 0) {
        sends += 1;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "t" }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, alreadySent: true, sentAt: SENT_AT }) });
    });
    await seed(page, CALL, true);
    await openCall(page);
    await failWrites(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    // The email went, so the screen says so, never "Couldn't send".
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
    await expect(page.getByTestId("email-helper-status")).toBeFocused();
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    // After a reload the device has no record, so Email is back; pressing it sends nothing new.
    await page.reload();
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
    expect(sends).toBe(1);
    expect(requests).toBe(2);
    // And it is stored now: another reload keeps the line, with no button and no request.
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    expect(requests).toBe(2);
    expect(sends).toBe(1);
  });

  test.describe("in progress", () => {
    test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 409/] });
    test("a press in a second tab while the first tab's send runs never shows the emailed line; one email goes", async ({ page, context }) => {
      // Stands in for the server's rule: while a send runs, another request is "in progress".
      let sends = 0;
      let running = false;
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await context.route("**/mycallhelper/api/helper-email", async (route) => {
        if (running) {
          await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ ok: false, error: "in_progress" }) });
          return;
        }
        running = true;
        sends += 1;
        await held;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "t" }) });
      });
      await seed(page, CALL, true);
      await openCall(page);
      const second = await context.newPage();
      await openCall(second);
      await page.getByTestId("call-more").click();
      await second.getByTestId("call-more").click();
      await page.getByTestId("email-helper").click();
      await expect(page.getByTestId("email-helper")).toHaveText("Sending…");
      await second.getByTestId("email-helper").click();
      await expect(second.getByTestId("email-helper")).toHaveText("Couldn't send. Try again.");
      await expect(second.getByTestId("email-helper-status")).toHaveCount(0);
      release();
      await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
      expect(sends).toBe(1);
      await second.close();
    });
  });

  test.describe("failure", () => {
    test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/] });
    test("a send whose result can't be stored gives the button back with the failure words", async ({ page }) => {
      let posts = 0;
      await page.route("**/mycallhelper/api/helper-email", async (route) => {
        posts += 1;
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) });
      });
      await seed(page, CALL, true);
      await openCall(page);
      await failWrites(page);
      await page.getByTestId("call-more").click();
      const button = page.getByTestId("email-helper");
      await button.click();
      await expect(button).toHaveText("Couldn't send. Try again.");
      await expect(button).toBeEnabled();
      await expect(button).toBeFocused();
      await expect(page.getByTestId("email-helper-status")).toHaveCount(0);
      expect(posts).toBe(1);
    });
  });
});

test.describe("F6: the delete dialog", () => {
  test("opens modal with focus on Keep it; Escape and Keep it return focus to the trigger", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    const dialog = page.getByTestId("delete-dialog");
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d) => d.matches(":modal"))).toBe(true);
    await expect(page.getByTestId("delete-keep")).toBeFocused();
    await expect(page.getByRole("dialog", { name: "Delete this call? You can't undo this." })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("call-more")).toBeFocused();

    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await expect(page.getByTestId("delete-keep")).toBeFocused();
    await page.getByTestId("delete-keep").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("call-more")).toBeFocused();
    await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
  });

  test("the modal is centred in the screen at 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await seed(page);
    await openCall(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    const box = (await page.getByTestId("delete-dialog").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
  });

  test("Delete goes to My calls, and Back doesn't return to the deleted call", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await page.getByTestId("delete-confirm").click();
    await expect(page).toHaveURL(/\/mycallhelper\/?$/);
    await page.goBack();
    await page.waitForLoadState();
    expect(page.url()).not.toContain(`call?id=${CALL.id}`);
  });
});

test.describe("F12: failed writes on the Summary", () => {
  test("a failed delete keeps the dialog open with the error", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await failWrites(page);
    await page.getByTestId("delete-confirm").click();
    await expect(page.getByTestId("delete-error")).toHaveText("Couldn't save. Try again.");
    await expect(page.getByTestId("delete-dialog")).toBeVisible();
    await expect(page).toHaveURL(/call\?id=summary-review/);
  });

  test("a to-do tick that can't be saved reverts and says so", async ({ page }) => {
    await seed(page);
    await openCall(page);
    const box = page.getByRole("checkbox", { name: "Write down the number they called from" });
    await expect(box).not.toBeChecked();
    await failWrites(page);
    await box.click();
    await expect(page.getByTestId("todo-error")).toHaveText("Couldn't save. Try again.");
    await expect(box).not.toBeChecked();
  });

  test("a to-do tick that saves stays ticked after a reload", async ({ page }) => {
    await seed(page);
    await openCall(page);
    const box = page.getByRole("checkbox", { name: "Write down the number they called from" });
    await box.click();
    await expect(box).toBeChecked();
    await expect(page.getByTestId("todo-error")).toHaveCount(0);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByRole("checkbox", { name: "Write down the number they called from" })).toBeChecked();
  });
});

test.describe("F13: Writing your summary", () => {
  test("is a status region with its text, and focus goes to the title when the summary arrives", async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/mycallhelper/api/summary", async (route) => {
      await held;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, title: "Call about a parcel", about: ["A parcel"], verdict: "ok", reasons: [], todo: [] }),
      });
    });
    await seed(page, { ...CALL, id: "summary-review-writing", title: "", about: [], reasons: [], verdict: "ok", todoStates: {} });
    await page.goto(`${APP}call?id=summary-review-writing&writing=1`);
    const writing = page.getByTestId("call-writing");
    await expect(writing).toHaveAttribute("role", "status");
    await expect(writing).toContainText("Writing your summary…");
    release();
    await expect(page.getByTestId("call-title")).toHaveText("Call about a parcel", { timeout: 15_000 });
    await expect(page.getByTestId("call-title")).toBeFocused();
  });

  test.describe("failure", () => {
    test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/] });
    test("issue 204: when the summary fails, focus goes to the failure card, then its button", async ({ page }) => {
      await page.route("**/mycallhelper/api/summary", async (route) => {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
      });
      await seed(page, { ...CALL, id: "summary-review-failed", title: "", about: [], reasons: [], verdict: "ok", todoStates: {} });
      await page.goto(`${APP}call?id=summary-review-failed&writing=1`);
      const card = page.getByTestId("summary-failed-card");
      await expect(card).toBeVisible({ timeout: 15_000 });
      await expect(card).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByTestId("show-everything-said")).toBeFocused();
    });
  });
});
