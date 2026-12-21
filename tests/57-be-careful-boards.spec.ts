import path from "node:path";
import fs from "node:fs";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SARAH, say } from "./listening-script";

// Slice 36 (#86): the Be careful screen beside its boards (design/fixes/*Careful*.png),
// the same size, text step and call as each board.
const OUT = path.join(__dirname, "..", "proof", "be-careful", "after");
// G4: the drop level each board used (keys name the listening board each was made from).
const LEVELS: Record<string, number> = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "design", "fixes", "careful-levels.json"), "utf8"),
);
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
    // V3 card (hit list item 3): the taller 30px heading and 19px to-do change the fit on the
    // XL boards: LapCarefulXL now fits with no drops, PhoneCarefulXL needs the short to-do.
    const V3_LEVELS: Record<string, number> = { LapCarefulXL: 0, PhoneCarefulXL: 3 };
    const level = V3_LEVELS[b.name] ?? LEVELS[b.name.replace("Careful", "Listen")];
    expect(m.drops, `${b.name} uses the drop level ${level}`).toEqual(ORDER.slice(0, level));
    // The quote and the icon, as drawn.
    if (level < 1) await expect(page.getByTestId("reason")).toContainText("They said: “It'll be cut off today.”");
    await expect(page.locator(".careful-icon")).toHaveAttribute("aria-hidden", "true");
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
