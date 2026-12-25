import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 375, the designer's one rule (components/useBarFit.ts), on the start page,
// call not found and the problem card: every word fits above the bar, or the More
// below pill shows. The bar is pinned only while at least three lines of the words
// show above the pill. Checked by measuring, at every size, text step and language.

// The problem kinds with their own page (c happens inside the listening screen).
const SCREENS = [
  { name: "start", url: "welcome", layout: "welcome-onboarding", scroll: "welcome-scroll", words: "welcome-words", button: "welcome-try-sample" },
  { name: "call-not-found", url: "call?id=not-on-this-device", layout: "call-not-found", scroll: "call-not-found-scroll", words: "call-not-found-words", button: "call-not-found-go" },
  { name: "problem-a", url: "problem?kind=a", layout: "problem-page", scroll: "problem-scroll", words: "problem-words", button: "problem-try-again" },
  { name: "problem-b", url: "problem?kind=b", layout: "problem-page", scroll: "problem-scroll", words: "problem-words", button: "problem-try-again" },
  { name: "problem-d", url: "problem?kind=d", layout: "problem-page", scroll: "problem-scroll", words: "problem-words", button: "problem-try-again" },
  { name: "problem-e", url: "problem?kind=e", layout: "problem-page", scroll: "problem-scroll", words: "problem-words", button: "problem-go-to-my-calls" },
] as const;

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

test("after a failed Try again the problem title keeps focus and is in view", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md) md.getUserMedia = () => Promise.reject(new DOMException("denied in test", "NotAllowedError"));
  });
  await page.goto(`${APP}problem?kind=a`);
  await waitForHydration(page);
  await page.getByTestId("problem-try-again").click();
  const title = page.getByTestId("problem-title");
  await expect(title, "the failed press moves focus to the problem title").toBeFocused();
  await expect(title, "the title scrolls into view").toBeInViewport({ ratio: 1 });
});

for (const screen of [SCREENS[0], SCREENS[1], SCREENS[2]]) {
  test(`${screen.name}: Aa from 100 to 200% re-measures without resizing`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}${screen.url}`);
    await waitForHydration(page);
    await expect(page.getByTestId(screen.layout)).toHaveAttribute("data-bar-fit", "fits");
    // Through the app's own Aa setting, not a direct attribute write.
    await page.getByTestId("text-size-trigger").click();
    const sheet = page.getByTestId("readability-controls");
    await expect(sheet).toHaveAttribute("data-open", "true");
    for (let i = 0; i < 4; i++) await sheet.getByRole("button", { name: "Bigger" }).click();
    await page.getByTestId("display-close").click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId(screen.layout), "Aa alone changes the fit").not.toHaveAttribute(
      "data-bar-fit",
      "fits",
    );
  });
}

for (const screen of SCREENS) {
  for (const lang of ["en", "fr", "es"] as const) {
    test(`${screen.name}: nothing is hidden without the pill, ${lang}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await page.goto(`${APP}${screen.url}`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      const seen = new Set<string>();
      for (const step of [0, 1, 2, 3, 4]) {
        await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
        for (const [width, height] of SIZES) {
          const cell = `${screen.name} ${width}x${height} ${100 + step * 25}%`;
          await page.setViewportSize({ width, height });
          await page.evaluate(() => scrollTo(0, 0));
          await page.waitForTimeout(100);
          const m = await page.evaluate(
            ({ layout, scroll, words, button }) => {
              const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
              const box = q(scroll);
              const more = document.querySelector<HTMLElement>(
                '[data-testid="more-below"][data-shown="true"] button',
              );
              const top = box.getBoundingClientRect().top;
              const moreTop = more ? more.getBoundingClientRect().top : 0;
              // Every text line in the words, card titles included, like the hook counts.
              const lines = new Set<number>();
              const walker = document.createTreeWalker(q(words), NodeFilter.SHOW_TEXT);
              let t: Text | null;
              while ((t = walker.nextNode() as Text | null)) {
                if (!t.nodeValue || !t.nodeValue.trim()) continue;
                const range = document.createRange();
                range.selectNodeContents(t);
                for (const r of range.getClientRects()) {
                  if (r.width <= 1 || r.height <= 1) continue;
                  if (more && r.top >= top - 1 && r.bottom <= moreTop)
                    lines.add(Math.round(r.bottom));
                }
              }
              return {
                fit: q(layout).dataset.barFit!,
                pill: !!more,
                lines: lines.size,
                boxHides: box.scrollHeight - box.clientHeight > 1,
                pageHides: document.documentElement.scrollHeight - innerHeight > 1,
                buttonIn:
                  q(button).getBoundingClientRect().bottom <= innerHeight + 1,
                sideways: document.documentElement.scrollWidth - innerWidth,
              };
            },
            { layout: screen.layout, scroll: screen.scroll, words: screen.words, button: screen.button },
          );
          seen.add(m.fit);
          if (m.fit === "unpinned") expect.soft(m.pill, `${cell}: the pill until the button shows`).toBe(!m.buttonIn);
          else {
            expect.soft(m.pageHides, `${cell}: the bar is on screen`).toBe(false);
            expect.soft(m.pill, `${cell}: the pill only when words are hidden`).toBe(m.boxHides);
          }
          if (m.fit === "pinned")
            expect.soft(m.lines, `${cell}: three lines above the pill`).toBeGreaterThanOrEqual(3);
          expect.soft(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
        }
      }
    });
  }
}
