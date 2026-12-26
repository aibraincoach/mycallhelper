import path from "node:path";
import fs from "node:fs";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SARAH, say } from "./listening-script";

// Slice 36 (#86): the Be careful screen beside its boards (design/fixes/*Careful*.png),
// the same size, text step and call as each board.
const OUT = path.join(__dirname, "..", "proof", "be-careful", "after");
// #437 removed the drop and short steps, so every board keeps every word. These
// are the four steps that must never appear again.
const ORDER = ["drop-reason", "drop-careful-line", "short-todo", "drop-hearing"];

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
    await say(page, "Your account will be cut off today.");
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
    // #437: no board drops or shortens a Be careful word any more.
    expect(
      m.drops.filter((c) => ORDER.includes(c)),
      `${b.name} drops no Be careful words`,
    ).toEqual([]);
    // The quote and the icon, as drawn.
    await expect(page.getByTestId("reason")).toContainText("They said: “It'll be cut off today.”");
    await expect(page.locator('[data-testid="status-careful"] h2 svg')).toHaveAttribute("aria-hidden", "true");
    const hot = page.locator(".note-hot");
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
    await say(page, "Your account will be cut off today.");
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, `${b.name}-hc.png`) });
  });
}
