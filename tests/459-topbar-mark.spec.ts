import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// The app name touches the first button on narrow phones. Measured, not a width
// list: when the words would come within 8px of the first button, only the mark
// shows; the clipped words stay the brand's accessible name, and the mark and
// the buttons keep their size.

const PAGES = [
  { name: "front", path: "" },
  { name: "help", path: "help" },
  { name: "welcome", path: "welcome" },
] as const;

for (const p of PAGES) {
  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "360x640", width: 360, height: 640 },
    { name: "390x844", width: 390, height: 844 },
  ] as const) {
    for (const step of [0, 1, 2, 3, 4] as const) {
      for (const lang of ["en", "fr", "es"] as const) {
        test(`topbar ${p.name} ${c.name} step ${step} ${lang}: words clear or mark only`, async ({ page }) => {
          await page.setViewportSize({ width: c.width, height: c.height });
          await seedSettings(page, { textStep: step, contrast: "normal" });
          if (lang !== "en") await previewLang(page, lang);
          await page.goto(`${APP}${p.path}`);
          await waitForHydration(page);
          await page.evaluate(() => document.fonts.ready);
          const header = page.getByTestId("top-bar");
          const brand = page.getByTestId("top-bar-brand");
          if ((await brand.count()) === 0 || !(await brand.isVisible())) {
            // No brand on this bar (narrow Help): nothing to hide.
            await expect(header.getByTestId("top-bar-title")).toHaveCount(0);
            return;
          }
          const m = await header.evaluate((el) => {
            const words = el.querySelector('[data-testid="top-bar-title"]')!.getBoundingClientRect();
            const right = el.lastElementChild as HTMLElement;
            const first = right.firstElementChild!.getBoundingClientRect();
            const mark = el.querySelector("svg")!.getBoundingClientRect();
            return {
              markOnly: el.getAttribute("data-mark-only"),
              gap: first.left - words.right,
              wordsW: words.width,
              markW: mark.width,
              markH: mark.height,
            };
          });
          const cell = `topbar ${p.name} ${c.name} step ${step} ${lang}`;
          // The mark keeps its designed size: 20px on narrow phones, 26 above.
          expect(m.markW, `${cell}: mark keeps its width`).toBeCloseTo(c.width < 420 ? 20 : 26, 0);
          expect(m.markH, `${cell}: mark keeps its height`).toBeCloseTo(c.width < 420 ? 20 : 26, 0);
          if (m.markOnly === "true") {
            expect(m.wordsW, `${cell}: words hidden, mark only`).toBeLessThanOrEqual(2);
            await expect(brand).toContainText("My Call Helper");
          } else {
            expect(m.wordsW, `${cell}: words visible`).toBeGreaterThan(10);
            expect(m.gap, `${cell}: words 8px clear of the first button`).toBeGreaterThanOrEqual(8);
          }
        });
      }
    }
  }
}

test("topbar buttons never shrink when the text grows", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const widths: number[][] = [];
  for (const step of [0, 4] as const) {
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(`${APP}`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    widths.push(
      await page.getByTestId("top-bar").evaluate((el) => {
        const right = el.lastElementChild as HTMLElement;
        return [...right.children].map((b) => b.getBoundingClientRect().width);
      }),
    );
  }
  expect(widths[0].length).toBeGreaterThan(0);
  expect(widths[1]).toHaveLength(widths[0].length);
  for (const [i, w] of widths[0].entries()) {
    expect(widths[1][i], `button ${i} never shrinks at 200%`).toBeGreaterThanOrEqual(w - 1);
  }
});
