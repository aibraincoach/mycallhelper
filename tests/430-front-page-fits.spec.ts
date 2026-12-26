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
  test(`h1 stays 72px on a laptop at 100%, ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 800 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const fs = await page.locator("#hero-title").evaluate((el) => getComputedStyle(el).fontSize);
    expect(fs, `h1 is 72px at 1366, 100%, ${lang}`).toBe("72px");
  });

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
        const m = await page.evaluate(({ lang, width }) => {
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
          // Headlines: no word split over two lines, none past the edge.
          // French and Spanish headlines above 820 wide: issue #432, before
          // the languages are switched on. English stays checked at every width.
          const heads: string[] = [];
          const skipHeads = lang !== "en" && width > 820;
          for (const h of root.querySelectorAll("h1, h2")) {
            if (skipHeads) break;
            const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
            let node: Text | null;
            while ((node = walker.nextNode() as Text | null)) {
              const text = node.textContent ?? "";
              for (const m of text.matchAll(/\S+/g)) {
                const r = document.createRange();
                r.setStart(node, m.index!);
                r.setEnd(node, m.index! + m[0].length);
                const rects = [...r.getClientRects()].filter((c) => c.width > 0);
                if (rects.length !== 1) heads.push(`${m[0]} split in ${rects.length}`);
                else if (rects[0].right > window.innerWidth + 0.5)
                  heads.push(`${m[0]} right=${Math.round(rects[0].right)}`);
              }
            }
          }
          return {
            over,
            split,
            heads,
            sideways: document.documentElement.scrollWidth - window.innerWidth,
          };
        }, { lang, width });
        expect(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
        expect(m.over, `${cell}: no text past the right edge`).toEqual([]);
        expect(m.split, `${cell}: no number on two lines`).toEqual([]);
        expect(m.heads, `${cell}: no headline word split or past the edge`).toEqual([]);
      }
    }
  });
}
