import path from "node:path";
import fs from "node:fs";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SARAH, say } from "./listening-script";

// Slice 36 (#86): the Be careful screen beside its boards (design/fixes/*Careful*.png),
// the same size, text step and call as each board.
const OUT = path.join(__dirname, "..", "proof", "be-careful", "after");

const BOARDS = [
  { name: "PadLCareful", width: 1180, height: 740, step: 0 },
  { name: "PadPCareful", width: 820, height: 1100, step: 0 },
  { name: "LapCareful", width: 1366, height: 630, step: 0 },
  { name: "PhoneCareful", width: 360, height: 700, step: 0 },
  { name: "PadLCarefulXL", width: 1180, height: 740, step: 4 },
  { name: "PadPCarefulXL", width: 820, height: 1100, step: 4 },
  { name: "LapCarefulXL", width: 1366, height: 630, step: 4 },
  { name: "PhoneCarefulXL", width: 360, height: 700, step: 4 },
] as const;

/** The call the boards draw. */
export const BOARD_NOTES = [
  "Says he is Kevin from Public Mobile billing",
  "Says my account has a problem",
  "Asked me to confirm my address",
  "Says my account will be cut off today",
];

for (const b of BOARDS) {
  test(`be careful beside ${b.name}`, async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: b.width, height: b.height });
    await seedSettings(page, { textStep: b.step, contrast: "normal" });
    await routeChecks(page, () => ({
      level: "careful",
      notes: BOARD_NOTES,
      reasons: [{ quote: "It'll be cut off today.", why: "Real companies don't rush you like this." }],
      highlight: 3,
    }));
    await openScripted(page, { helper: SARAH });
    await say(page, "It'll be cut off today.");
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, `${b.name}.png`) });
    const m = await page.evaluate(() => {
      const px = (sel: string) => {
        const el = document.querySelector(sel);
        return el ? parseFloat(getComputedStyle(el).fontSize) : null;
      };
      const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
      return {
        title: px(".careful-title"),
        body: px(".what-to-do"),
        drops: Array.from(root.classList).filter((c) => /^(drop-|short-)/.test(c)),
      };
    });
    fs.writeFileSync(path.join(OUT, `${b.name}.json`), JSON.stringify(m));
    // #437: a warning never gives up a word, at any size.
    expect(m.drops, `${b.name} uses no drop or short step`).toEqual([]);
    await expect(page.getByTestId("status-careful").locator(":scope > p")).toHaveText("Don't give out any information. Please ask who they are and say you'll call back.");
    await expect(page.getByTestId("status-careful").locator(":scope > p")).toBeVisible();
    for (const words of [".reason-quote", ".reason-why"])
      await expect(page.locator(`[data-testid="status-careful"] ${words}`).first()).toBeVisible();
    // The quote and the icon, as drawn.
    await expect(page.getByTestId("reason")).toContainText("They said: “It'll be cut off today.”");
    await expect(page.getByTestId("status-careful").getByRole("heading",{name:"Be careful"})).toBeVisible();
    const hot = page.getByTestId("note").filter({hasText:"Says my account will be cut off today"});
    await expect(hot).toContainText("Says my account will be cut off today");
    await expect(hot).toHaveCSS("font-weight", "700");
  });
}

// No board draws high contrast: captures for the designer (the highlighted note keeps an outline there).
for (const b of [BOARDS[0], BOARDS[3]]) {
  test(`be careful high contrast ${b.name}`, async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: b.width, height: b.height });
    await seedSettings(page, { textStep: b.step, contrast: "high" });
    await routeChecks(page, () => ({
      level: "careful",
      notes: BOARD_NOTES,
      reasons: [{ quote: "It'll be cut off today.", why: "Real companies don't rush you like this." }],
      highlight: 3,
    }));
    await openScripted(page, { helper: SARAH });
    await say(page, "It'll be cut off today.");
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, `${b.name}-hc.png`) });
  });
}
