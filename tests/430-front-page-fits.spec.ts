import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 430: on the smallest phones at the largest text, the front page's
// "where to report" lines ran off the right edge, and the figures section
// overflowed in French and Spanish. Designer ruling: words wrap, web addresses
// may break after a dot or slash, phone numbers and figures never break inside
// the number, and the page never scrolls sideways at 320 wide.
const WIDTHS = [320, 344, 360, 390, 768, 1366] as const;

for (const lang of ["en", "fr", "es"] as const) {
  test(`front page fits 320 to 390, ${lang}`, async ({ page }) => {
    test.setTimeout(120_000);
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    for (const step of [0, 1, 2, 3, 4]) {
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      for (const width of WIDTHS) {
        const cell = `${width} wide, ${100 + step * 25}%, ${lang}`;
        await page.setViewportSize({ width, height: 780 });
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForTimeout(150);
        const m = await page.evaluate((lang) => {
          const root = document.querySelector('[data-testid="front-page"]')!;
          const over: string[] = [];
          const tag = root.querySelector('[class*="tag__"]');
          for (const el of root.querySelectorAll("p, li, a, h1, h2, button")) {
            // French tag: issue #432, before the languages are switched on.
            if (lang === "fr" && tag && (el === tag || tag.contains(el))) continue;
            const html = el as HTMLElement;
            const r = html.getBoundingClientRect();
            if (r.width > 0 && r.right > window.innerWidth + 0.5)
              over.push(
                `${el.tagName}.${html.className.toString().split(" ")[0]} right=${Math.round(r.right)} text=${(html.textContent ?? "").trim().slice(0, 40)}`,
              );
          }
          // Numbers: digit runs and phone links render on one line each.
          const split: string[] = [];
          for (const el of root.querySelectorAll(
            '[data-testid="front-stat"] p:first-child span, a[href^="tel"]',
          )) {
            const html = el as HTMLElement;
            if (html.getBoundingClientRect().width > 0 && html.getClientRects().length > 1)
              split.push(html.textContent ?? "?");
          }
          return {
            over,
            split,
            sideways: document.documentElement.scrollWidth - window.innerWidth,
          };
        }, lang);
        expect(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
        expect(m.over, `${cell}: no text past the right edge`).toEqual([]);
        expect(m.split, `${cell}: no number on two lines`).toEqual([]);
      }
    }
  });
}
