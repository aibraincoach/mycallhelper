import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, waitForHydration } from "./helpers";

// Issue 390 (designer, 2026-12-26): a failed helper load must not let an empty
// Save delete the stored person. Fake providers only.

const EDIT = "/welcome?mode=edit";
const CARD =
  "I couldn't read the person you saved. They haven't been deleted. Please try again later, or add them again here.";
const SARAH = { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" };

async function getHelper(page: Page) {
  return page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { getHelper(): Promise<unknown> } }).__myCallHelperDb;
    return db.getHelper();
  });
}

async function seedHelper(page: Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (helper) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
  }, SARAH);
}

async function failHelperReads(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __failHelperGet?: boolean }).__failHelperGet = true;
    const orig = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function get(query: IDBValidKey | IDBKeyRange) {
      if ((window as unknown as { __failHelperGet?: boolean }).__failHelperGet && this.name === "helper") {
        throw new DOMException("Forced helper read failure", "UnknownError");
      }
      return orig.call(this, query);
    };
  });
}

async function allowHelperReads(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __failHelperGet?: boolean }).__failHelperGet = false;
  });
}

test.describe("390 helper load", () => {
  test("a failed load shows the white card, Save stays off, and an empty Save cannot delete", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHelper(page);
    await failHelperReads(page);
    await page.goto(EDIT);
    await waitForHydration(page);

    const card = page.getByTestId("helper-unreadable");
    await expect(card).toHaveText(CARD);
    const look = await card.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        bg: cs.backgroundColor,
        edge: `${cs.borderTopStyle} ${cs.borderTopColor}`,
        radius: cs.borderTopLeftRadius,
        size: cs.fontSize,
      };
    });
    expect(look.bg).toBe("rgb(255, 255, 255)");
    expect(look.edge).toBe("solid rgb(110, 104, 92)");
    expect(look.radius).toBe("16px");
    expect(look.size).toBe("18px");

    await expect(page.getByLabel("Their name")).toHaveValue("");
    await expect(page.getByLabel("Their email")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();

    await page.getByTestId("helper-form").evaluate((form: HTMLFormElement) => form.requestSubmit());
    await expect(page).toHaveURL(/\/welcome\?mode=edit$/);
    await allowHelperReads(page);
    expect(await getHelper(page)).toEqual(SARAH);
  });

  test("filling name and email and saving replaces the unreadable entry", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHelper(page);
    await failHelperReads(page);
    await page.goto(EDIT);
    await waitForHydration(page);
    await expect(page.getByTestId("helper-unreadable")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();

    await page.getByLabel("Their name").fill("Jordan");
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await page.getByLabel("Their email").fill("jordan@example.com");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await allowHelperReads(page);
    expect(await getHelper(page)).toEqual({ name: "Jordan", email: "jordan@example.com", phone: "" });
  });

  test("Not now leaves the stored helper untouched after a failed load", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHelper(page);
    await failHelperReads(page);
    await page.goto(EDIT);
    await waitForHydration(page);
    await expect(page.getByTestId("helper-unreadable")).toBeVisible();
    await page.getByTestId("welcome-not-now").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await allowHelperReads(page);
    expect(await getHelper(page)).toEqual(SARAH);
  });

  test("when the load succeeds, clearing the fields still removes the helper", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHelper(page);
    await page.goto(EDIT);
    await waitForHydration(page);
    await expect(page.getByLabel("Their name")).toHaveValue("Sarah");
    await expect(page.getByTestId("helper-unreadable")).toHaveCount(0);
    await page.getByLabel("Their name").fill("");
    await page.getByLabel("Their email").fill("");
    await page.getByLabel("Their phone number (optional)").fill("");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-calls$/);
    expect(await getHelper(page)).toBeUndefined();
  });
});
