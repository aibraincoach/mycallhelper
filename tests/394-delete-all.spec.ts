import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 394: Delete all calls at the end of My calls, with the designer confirm
// from comment 8098440652. Helper and settings stay.

const TITLE = "Delete all your calls?";
const LINE = (n: number) =>
  `This deletes all ${n} calls and their notes from this device. You can't undo this.`;

function callRecord(id: string, title: string) {
  return {
    id,
    startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    length: 120,
    title,
    about: ["Asked about Thursday."],
    notes: ["They asked about Thursday."],
    fullText: "Doctor: Your appointment is Thursday.",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
  };
}

async function seedTwoCallsAndHelper(page: import("@playwright/test").Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async ({ a, b }) => {
    const db = (window as unknown as {
      __myCallHelperDb: {
        putCall(c: unknown): Promise<void>;
        setHelper(h: unknown): Promise<void>;
      };
    }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall(a);
    await db.putCall(b);
  }, { a: callRecord("delete-all-1", "Call from the doctor"), b: callRecord("delete-all-2", "Call from the bank") });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(2);
}

test("with no calls, Delete all calls is not shown", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Delete all calls" })).toHaveCount(0);
});

test("with calls saved, Delete all calls stays even when search matches none", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByTestId("search-button").click();
  await page.getByTestId("call-search-input").fill("no-such-call");
  await expect(page.getByTestId("call-row")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete all calls" })).toBeVisible();
});

test("the confirm shows the real count, the ruled title, and Keep my calls first", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(TITLE);
  await expect(dialog).toContainText(LINE(2));
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete all", exact: true })).toBeVisible();
  const order = await dialog.evaluate((el) => {
    const buttons = Array.from(el.querySelectorAll("button")).map((b) => b.textContent?.trim());
    return buttons;
  });
  expect(order[0], "Keep my calls comes first").toBe("Keep my calls");
  expect(order[1], "Delete all comes second").toBe("Delete all");
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeFocused();
});

test("Keep my calls and closing the dialog leave both calls", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await page.getByRole("button", { name: "Keep my calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toHaveCount(0);
  await expect(page.getByTestId("call-row")).toHaveCount(2);

  await page.getByRole("button", { name: "Delete all calls" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: TITLE })).toHaveCount(0);
  await expect(page.getByTestId("call-row")).toHaveCount(2);
});

test("confirming Delete all clears the calls and keeps the helper", async ({ page }) => {
  await seedSettings(page, { textStep: 2, contrast: "normal" });
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("call-row")).toHaveCount(0);
  await expect(page.getByTestId("helper-line")).toBeVisible();
  await expect(page.getByTestId("helper-line")).toContainText("Sarah");
  const leftover = await page.evaluate(async () => {
    const db = (window as unknown as {
      __myCallHelperDb: { getAllCalls(): Promise<unknown[]>; getHelper(): Promise<{ name: string } | undefined> };
    }).__myCallHelperDb;
    return { calls: (await db.getAllCalls()).length, helper: (await db.getHelper())?.name ?? null };
  });
  expect(leftover.calls).toBe(0);
  expect(leftover.helper).toBe("Sarah");
  const settings = await page.evaluate(() => window.localStorage.getItem("mch.settings"));
  expect(settings, "text settings stay after Delete all").toContain('"textStep":2');
});

test("Delete all calls is at least 56px tall and 24px below the last call", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seedTwoCallsAndHelper(page);
  const metrics = await page.evaluate(() => {
    const button = document.querySelector<HTMLElement>('[data-testid="delete-all-calls"]');
    const rows = document.querySelectorAll<HTMLElement>('[data-testid="call-row"]');
    const last = rows[rows.length - 1];
    if (!button || !last) return null;
    const b = button.getBoundingClientRect();
    const r = last.getBoundingClientRect();
    return { height: b.height, gap: b.top - r.bottom };
  });
  expect(metrics, "button and last call are on the page").not.toBeNull();
  expect(metrics!.height, "Delete all calls is at least 56px tall").toBeGreaterThanOrEqual(56);
  expect(metrics!.gap, "Delete all calls sits 24px below the last call").toBeGreaterThanOrEqual(23);
  expect(metrics!.gap, "Delete all calls sits 24px below the last call").toBeLessThanOrEqual(25);
});

test("Delete all pictures at 390x844 100% and 320x568 200%", async ({ page }) => {
  const dir = process.env.MCH_394_PICS;
  test.skip(!dir, "pictures only when MCH_394_PICS is set");
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  for (const shot of [
    { width: 390, height: 844, textStep: 0, tag: "390x844-100" },
    { width: 320, height: 568, textStep: 4, tag: "320x568-200" },
  ] as const) {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
    await seedTwoCallsAndHelper(page);
    const button = page.getByRole("button", { name: "Delete all calls" });
    await page.getByTestId("call-list").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.screenshot({ path: path.join(dir, `394-list-${shot.tag}.png`) });
    await button.click();
    const dialog = page.getByRole("dialog", { name: TITLE });
    await expect(dialog).toBeVisible();
    await dialog.evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.screenshot({ path: path.join(dir, `394-confirm-${shot.tag}.png`) });
    await dialog.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.screenshot({ path: path.join(dir, `394-confirm-buttons-${shot.tag}.png`) });
    await page.getByRole("button", { name: "Keep my calls" }).click();
  }
});
