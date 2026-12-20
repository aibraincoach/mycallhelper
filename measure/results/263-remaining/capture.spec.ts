import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../../tests/helpers";

// Issue 263 remaining screens: after captures (phone 360x780, iPad 820x1180, laptop 1280x800,
// and phone/laptop at 200% text). Viewport captures show whether a screen fits one viewport.
const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "after");

const SIZES = [
  { tag: "phone-360x780", width: 360, height: 780 },
  { tag: "phone-390x844", width: 390, height: 844 },
  { tag: "ipad-820x1180", width: 820, height: 1180 },
  { tag: "laptop-1280x800", width: 1280, height: 800 },
] as const;

async function shot(page: import("@playwright/test").Page, name: string, fullPage = false) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: "disabled" });
}

test.describe("263 remaining: front page", () => {
  test.use({ returningVisitor: false });

  for (const size of SIZES) {
    test(`front page ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${APP}welcome`);
      await waitForHydration(page);
      await page.getByTestId("welcome-onboarding").waitFor();
      await shot(page, `front-page-${size.tag}`);
      await shot(page, `front-page-${size.tag}-full`, true);
    });
  }

  for (const size of [SIZES[0], SIZES[2]]) {
    test(`front page ${size.tag} 200%`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await page.goto(`${APP}welcome`);
      await waitForHydration(page);
      await page.getByTestId("welcome-onboarding").waitFor();
      await shot(page, `front-page-${size.tag}-200`);
    });
  }
});

test.describe("263 remaining: person form", () => {
  test.use({ returningVisitor: true });

  for (const size of SIZES) {
    test(`person ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${APP}welcome?mode=edit`);
      await waitForHydration(page);
      await page.getByTestId("helper-form").waitFor();
      await shot(page, `person-${size.tag}`);
    });
  }

  for (const size of [SIZES[0], SIZES[3]]) {
    test(`person ${size.tag} 200%`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await page.goto(`${APP}welcome?mode=edit`);
      await waitForHydration(page);
      await page.getByTestId("helper-form").waitFor();
      await shot(page, `person-${size.tag}-200`);
    });
  }
});

test.describe("263 remaining: Display sheet", () => {
  test.use({ returningVisitor: true });

  for (const size of [SIZES[1], SIZES[3]]) {
    test(`settings ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("text-size-trigger").click();
      await page.locator('[data-testid="readability-controls"][data-open="true"]').waitFor();
      await shot(page, `settings-${size.tag}`);
    });
  }

  for (const size of [SIZES[0], SIZES[3]]) {
    test(`settings ${size.tag} 200%`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("text-size-trigger").click();
      await page.locator('[data-testid="readability-controls"][data-open="true"]').waitFor();
      await shot(page, `settings-${size.tag}-200`);
    });
  }
});
