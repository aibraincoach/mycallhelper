import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { fr } from "../lib/i18n/fr";
import { es } from "../lib/i18n/es";
import { frReviewed } from "../lib/i18n/fr.reviewed";
import { esReviewed } from "../lib/i18n/es.reviewed";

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

async function rawHelper(page: Page) {
  return page.evaluate(async () => new Promise<unknown>((resolve,reject)=>{
    const open=indexedDB.open("mycallhelper");
    open.onsuccess=()=>{const db=open.result;const req=db.transaction("helper").objectStore("helper").getAll();req.onsuccess=()=>{resolve(req.result);db.close();};req.onerror=()=>{reject(req.error);db.close();};};
    open.onerror=()=>reject(open.error);
  }));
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
  test("a failed load shows the white card, Save checks the required fields, and an empty Save cannot delete", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHelper(page);
    const original = await rawHelper(page);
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
        padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft],
      };
    });
    expect(look.bg).toBe("rgb(255, 255, 255)");
    expect(look.edge).toBe("solid rgb(226, 221, 211)");
    expect(look.radius).toBe("16px");
    expect(look.size).toBe("20px");
    expect(look.padding).toEqual(["24px", "24px", "24px", "24px"]);

    await expect(page.getByLabel("Their name")).toHaveValue("");
    await expect(page.getByLabel("Their email")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();

    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("name-error")).toHaveText("Please type their name.");
    await expect(page.getByTestId("email-error")).toHaveText("Please type their email.");
    await expect(page.getByLabel("Their name")).toBeFocused();
    await expect(page).toHaveURL(/\/\?mode=edit$/);
    expect(await rawHelper(page)).toEqual(original);
    await allowHelperReads(page);
    expect(await getHelper(page)).toEqual(SARAH);
  });

  test("filling name and email and saving replaces the unreadable entry", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHelper(page);
    const original = await rawHelper(page);
    await failHelperReads(page);
    await page.goto(EDIT);
    await waitForHydration(page);
    await expect(page.getByTestId("helper-unreadable")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();

    await page.getByLabel("Their name").fill("Jordan");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("email-error")).toHaveText("Please type their email.");
    await expect(page.getByLabel("Their email")).toBeFocused();
    await page.getByLabel("Their email").fill("wrong");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("email-error")).toHaveText("Please check the email address.");
    expect(await rawHelper(page)).toEqual(original);
    await allowHelperReads(page);
    expect(await getHelper(page)).toEqual(SARAH);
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

  test("French and Spanish unreadable-helper lines match the reviewed wording", () => {
    expect(fr.welcome.unreadable).toBe(
      "Je n'ai pas pu lire les coordonnées de la personne que vous avez ajoutée. Elles n'ont pas été supprimées. Veuillez réessayer plus tard ou ajouter la personne de nouveau ici.",
    );
    expect(es.welcome.unreadable).toBe(
      "No pude leer los datos de la persona que guardó. No se han eliminado. Por favor inténtelo más tarde o agregue a la persona de nuevo aquí.",
    );
    expect(frReviewed["welcome.unreadable"]).toBe(true);
    expect(esReviewed["welcome.unreadable"]).toBe(true);
  });

  test("the white card fits at 390x844 100% and 320x568 200%", async ({ page }) => {
    test.setTimeout(120_000);
    const pics = process.env.MCH_390_PICS;
    if (pics) fs.mkdirSync(pics, { recursive: true });
    await seedHelper(page);
    await failHelperReads(page);
    for (const cell of [
      { w: 390, h: 844, step: 0, name: "390x844-100" },
      { w: 320, h: 568, step: 4, name: "320x568-200" },
    ] as const) {
      await page.setViewportSize({ width: cell.w, height: cell.h });
      await seedSettings(page, { textStep: cell.step, contrast: "normal" });
      await page.goto(EDIT);
      await waitForHydration(page);
      const card = page.getByTestId("helper-unreadable");
      await expect(card).toHaveText(CARD);
      await expect(card).toBeVisible();
      const padding = cell.w < 360 && cell.step >= 3 ? "12px" : "24px";
      for (const side of ["top", "right", "bottom", "left"]) await expect(card).toHaveCSS(`padding-${side}`, padding);
      const box = await card.boundingBox();
      expect(box, cell.name).toBeTruthy();
      expect(box!.x, cell.name).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, cell.name).toBeLessThanOrEqual(cell.w + 0.5);
      if (pics) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await card.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(pics, `390-form-${cell.name}.png`) });
        // At 320x568 200% the white card is taller than the gap between the top
        // bar and Save, so the viewport shot cannot show every line. Grow the
        // screen from the top of the form for a second picture of the whole card.
        if (cell.name === "320x568-200") {
          await page.evaluate(() => window.scrollTo(0, 0));
          const need = await page.evaluate(() => {
            const cardEl = document.querySelector('[data-testid="helper-unreadable"]')!;
            const bar = document.querySelector('[class*="welcomeActions"]');
            const cardBottom = cardEl.getBoundingClientRect().bottom + window.scrollY;
            const barH = bar ? bar.getBoundingClientRect().height : 0;
            return Math.ceil(cardBottom + barH + 24);
          });
          await page.setViewportSize({ width: cell.w, height: Math.max(cell.h, need) });
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: path.join(pics, "390-form-320x568-200-whole-card.png") });
        }
      }
    }
  });
});
