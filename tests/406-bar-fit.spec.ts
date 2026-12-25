import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 406, the designer's one rule (components/useBarFit.ts), on the microphone step: every word
// fits above the bar, or the More below pill shows. The bar is pinned only while at least three
// lines of the notice show above the pill. Checked by measuring, at every size, text step and language.

const SIZES = [
  [320, 568],
  [360, 640],
  [360, 780],
  [390, 844],
  [412, 732],
  [844, 390],
  [768, 1024],
  [1366, 768],
] as const;

for (const lang of ["en", "fr", "es"] as const) {
  test(`nothing is hidden without the pill, ${lang}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const seen = new Set<string>();
    for (const step of [0, 1, 2, 3, 4]) {
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      for (const [width, height] of SIZES) {
        const cell = `${width}x${height} ${100 + step * 25}%`;
        await page.setViewportSize({ width, height });
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForTimeout(100);
        const m = await page.evaluate(() => {
          const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
          const box = q("allow-scroll");
          const more = document.querySelector<HTMLElement>('[data-testid="more-below"][data-shown="true"] button');
          const top = box.getBoundingClientRect().top;
          const lines = new Set<number>();
          for (const p of q("allow-notice").querySelectorAll("p")) {
            const range = document.createRange();
            range.selectNodeContents(p);
            for (const r of range.getClientRects())
              if (more && r.top >= top - 1 && r.bottom <= more.getBoundingClientRect().top) lines.add(Math.round(r.bottom));
          }
          return {
            fit: q("allow-microphone-screen").dataset.barFit!,
            pill: !!more,
            lines: lines.size,
            boxHides: box.scrollHeight - box.clientHeight > 1,
            pageHides: document.documentElement.scrollHeight - innerHeight > 1,
            allowIn: q("allow-continue").getBoundingClientRect().bottom <= innerHeight + 1,
            sideways: document.documentElement.scrollWidth - innerWidth,
          };
        });
        seen.add(m.fit);
        if (m.fit === "unpinned") expect(m.pill, `${cell}: the pill until Allow shows`).toBe(!m.allowIn);
        else {
          expect(m.pageHides, `${cell}: the bar is on screen`).toBe(false);
          expect(m.pill, `${cell}: the pill only when words are hidden`).toBe(m.boxHides);
        }
        if (m.fit === "pinned") expect(m.lines, `${cell}: three lines above the pill`).toBeGreaterThanOrEqual(3);
        expect(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
      }
    }
    expect([...seen].sort()).toEqual(["fits", "pinned", "unpinned"]);
  });
}

test("the pill text stops at 20px, the pill stays 44px tall", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const pill = page.getByTestId("more-below").locator("button");
  await expect(pill, "the pill shows at 200%").toBeVisible();
  const m = await pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { font: getComputedStyle(el).fontSize, h: r.height };
  });
  expect(m.font, "pill text is 20px at 200%").toBe("20px");
  expect(m.h, "pill is at least 44px tall").toBeGreaterThanOrEqual(44);
});

test("a little less height, such as the browser's own bar: the pill comes when words stop fitting", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const screen = page.getByTestId("allow-microphone-screen");
  await expect(screen).toHaveAttribute("data-bar-fit", "fits");
  await page.setViewportSize({ width: 360, height: 570 });
  await expect(screen).toHaveAttribute("data-bar-fit", "pinned");
  await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown", "true");
  await page.setViewportSize({ width: 360, height: 640 });
  await expect(screen).toHaveAttribute("data-bar-fit", "fits");
});

// Issue 432: the pill compared two positions from different moments, so now and then it stayed away.
test("the pill shows on every one of 20 fresh loads, 360x640 at 200%", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  for (let load = 1; load <= 20; load += 1) {
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await expect(page.locator('[data-testid="more-below"][data-shown="true"] button'), `load ${load}`).toBeVisible();
  }
});
