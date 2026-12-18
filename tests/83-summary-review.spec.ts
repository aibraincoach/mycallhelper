import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";

/**
 * Slice 52 (designer review against the Arshan bar), lane L3: the Summary page's action feedback.
 * F4 the name editor, F5 the email result, F6 the delete dialog, F12 failed writes, F13 the
 * writing status. F11 (the tab's name) waits for slice 49a's dictionary, so nothing here
 * asserts a new tab name.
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

const activeTestId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.tagName);

test.describe("F4: Change name", () => {
  test("a visible Save changes button saves, and focus returns to Change name", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("change-name").click();
    const save = page.getByTestId("call-title-save");
    await expect(save).toBeVisible();
    await expect(save).toHaveText("Save changes");
    const box = await save.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    await page.getByTestId("call-title-input").fill("Bank call about my card");
    await save.click();
    await expect(page.getByTestId("call-title")).toHaveText("Bank call about my card");
    await expect(page.getByTestId("call-title-input")).toHaveCount(0);
    expect(await activeTestId(page)).toBe("change-name");
    // Saved for real.
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-title")).toHaveText("Bank call about my card");
  });

  test("Escape cancels and keeps the old name; an empty name disables Save", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("change-name").click();
    const input = page.getByTestId("call-title-input");
    await input.fill("");
    await expect(page.getByTestId("call-title-save")).toBeDisabled();
    await input.fill("Something else");
    await input.press("Escape");
    await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
    expect(await activeTestId(page)).toBe("change-name");
  });

  test("tapping elsewhere with the name unchanged leaves edit mode", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("change-name").click();
    await expect(page.getByTestId("call-title-input")).toBeFocused();
    await page.getByTestId("call-facts").click();
    await expect(page.getByTestId("call-title-input")).toHaveCount(0);
    await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
  });

  test("a failed save keeps the input and shows the error, described by it", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("change-name").click();
    await page.getByTestId("call-title-input").fill("Will not save");
    await failWrites(page);
    await page.getByTestId("call-title-save").click();
    const error = page.getByTestId("call-title-error");
    await expect(error).toHaveText("Couldn't save. Try again");
    await expect(error).toHaveAttribute("role", "alert");
    const input = page.getByTestId("call-title-input");
    await expect(input).toHaveValue("Will not save");
    await expect(input).toHaveAttribute("aria-describedby", (await error.getAttribute("id"))!);
    await expect(input).toHaveAttribute("aria-invalid", "true");
  });
});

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
    await expect(live).toHaveAttribute("role", "status");
    await expect(live).toHaveText("Email to Sarah");
    await page.getByTestId("email-helper").click();
    await expect(live).toHaveText("Sending…");
    release();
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
      await page.getByTestId("email-helper").click();
      await expect(page.getByTestId("email-helper-live")).toHaveText("Couldn't send. Try again");
      await expect(page.getByTestId("email-helper")).toBeFocused();
    });
  });
});

test.describe("F6: the delete dialog", () => {
  test("opens modal with focus on Keep it; Escape and Keep it return focus to the trigger", async ({ page }) => {
    await seed(page);
    await openCall(page);
    await page.getByTestId("delete-call").click();
    const dialog = page.getByTestId("delete-dialog");
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d) => d.matches(":modal"))).toBe(true);
    await expect(page.getByTestId("delete-keep")).toBeFocused();
    await expect(page.getByRole("dialog", { name: "Delete this call? You can't undo this." })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("delete-call")).toBeFocused();

    await page.getByTestId("delete-call").click();
    await expect(page.getByTestId("delete-keep")).toBeFocused();
    await page.getByTestId("delete-keep").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("delete-call")).toBeFocused();
    await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
  });

  test("the modal is centred in the screen at 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await seed(page);
    await openCall(page);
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
    await page.getByTestId("delete-call").click();
    await failWrites(page);
    await page.getByTestId("delete-confirm").click();
    await expect(page.getByTestId("delete-error")).toHaveText("Couldn't save. Try again");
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
    await expect(page.getByTestId("todo-error")).toHaveText("Couldn't save. Try again");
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
});
