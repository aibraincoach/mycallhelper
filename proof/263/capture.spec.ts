import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../tests/helpers";
import { previewLang } from "../../tests/i18n-helpers";

// Issue 263: the first-visit front page (all three steps visible) and the empty My calls
// screen at phone, iPad and laptop. Captures are the "after" set.
const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "out");

const SIZES = [
  { tag: "phone-360x780", width: 360, height: 780 },
  { tag: "ipad-820x1180", width: 820, height: 1180 },
  { tag: "laptop-1280x800", width: 1280, height: 800 },
] as const;

async function shot(page: import("@playwright/test").Page, name: string, fullPage = true) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: "disabled" });
}

test.describe("263 front page", () => {
  test.use({ returningVisitor: false });
  for (const size of SIZES) {
    test(`onboarding ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${APP}welcome`);
      await waitForHydration(page);
      await page.getByTestId("welcome-onboarding").waitFor();
      await shot(page, `onboarding-${size.tag}`);
    });
  }

  test("onboarding 390x780 phone: button on screen without scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(`${APP}welcome`);
    await waitForHydration(page);
    const start = page.getByTestId("welcome-try-sample");
    await start.waitFor();
    await shot(page, "onboarding-phone-390x780", false);
    const m = await start.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
    });
    expect(m.bottom, `Try a sample call bottom ${m.bottom} in ${m.vh}`).toBeLessThanOrEqual(m.vh);
  });

  test("onboarding phone 200% and high contrast", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(`${APP}welcome`);
    await waitForHydration(page);
    await page.getByTestId("welcome-onboarding").waitFor();
    await shot(page, "onboarding-phone-360x780-200");
  });

  test("onboarding phone high contrast", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await page.goto(`${APP}welcome`);
    await waitForHydration(page);
    await page.getByTestId("welcome-onboarding").waitFor();
    await shot(page, "onboarding-phone-360x780-high");
  });

  for (const lang of ["fr", "es"] as const) {
    test(`onboarding phone ${lang}`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await previewLang(page, lang);
      await page.goto(`${APP}welcome`);
      await waitForHydration(page);
      await page.getByTestId("welcome-onboarding").waitFor();
      await shot(page, `onboarding-phone-360x780-${lang}`);
    });
  }
});

test.describe("263 empty My calls", () => {
  test.use({ returningVisitor: true });
  for (const size of SIZES) {
    test(`empty my calls ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("call-list-empty").waitFor();
      await shot(page, `my-calls-empty-${size.tag}`);
    });
  }
});
