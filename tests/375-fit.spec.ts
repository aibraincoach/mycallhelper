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

// The owner's one-screen rule: at 100% the start page needs no scroll and no pill, on phones held
// upright or on their side, tablets and laptops. The picture shows whole or not at all.
test("the start page is one screen at 100%, and its picture is never cut", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  const sizes: Array<[number, number, "whole" | "short" | "absent"]> = [
    [320, 568, "absent"], [320, 640, "absent"], [360, 640, "short"], [360, 740, "short"], [360, 780, "short"],
    [360, 800, "short"], [375, 667, "short"], [375, 812, "short"], [390, 844, "whole"], [393, 851, "whole"],
    [412, 732, "short"], [412, 915, "whole"], [430, 932, "whole"], [667, 375, "absent"], [844, 390, "absent"],
    [932, 430, "absent"], [768, 1024, "whole"], [1024, 768, "whole"], [1280, 800, "whole"], [1366, 768, "whole"],
  ];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${APP}welcome`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height, want] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => {
      const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      const frame = q("onboarding-capture").getBoundingClientRect();
      const slot = q("onboarding-capture").parentElement!.getBoundingClientRect();
      const seen = frame.width > 0 && frame.left < slot.right - 1;
      const cut = seen && (frame.bottom > Math.min(slot.bottom, innerHeight) + 1 || frame.right > slot.right + 1);
      const short = q("scene-newest-note").getBoundingClientRect().height === 0;
      const ids = ["onboarding-subline", "welcome-try-sample", "welcome-start-real-call", "onboarding-privacy", "welcome-help-link"];
      return {
        fit: q("welcome-onboarding").dataset.barFit,
        pill: !!document.querySelector('[data-testid="more-below"][data-shown="true"]'),
        scrolls: document.documentElement.scrollHeight - innerHeight,
        out: ids.filter((id) => q(id).getBoundingClientRect().bottom > innerHeight + 0.5 || q(id).getBoundingClientRect().height === 0),
        picture: !seen ? "absent" : cut ? "cut" : short ? "short" : "whole",
      };
    });
    expect.soft(m, `${width}x${height}`).toEqual({ fit: "fits", pill: false, scrolls: 0, out: [], picture: want });
  }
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

// Where both buttons leave fewer than three lines, only the sample button stays pinned (designer, PR 438).
test("start at 200% on small phones: one button pinned, the order as seen, focus kept", async ({ page }) => {
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(`${APP}welcome`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const layout = page.getByTestId("welcome-onboarding");
  const real = page.getByTestId("welcome-start-real-call");
  const tabbed = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-testid="welcome-onboarding"] :is(a, button)')]
        .filter((el) => el.getClientRects().length && !el.closest('[data-testid="more-below"]'))
        .map((el) => el.textContent!.trim()),
    );
  const [sample, start, help] = ["Try a sample call", "Start on a real call", "Questions? Read the help"];
  for (const [width, height] of [[360, 640], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await expect(layout).toHaveAttribute("data-bar-fit", "split");
    await expect(page.getByTestId("welcome-try-sample")).toBeInViewport({ ratio: 1 });
    expect(await tabbed(), `${width}x${height}: order`).toEqual([start, help, sample]);
    expect(await real.evaluate((el) => {
      const words = document.querySelector('[data-testid="onboarding-subline"]')!.getBoundingClientRect();
      const free = document.querySelector('[data-testid="onboarding-privacy"]')!.getBoundingClientRect();
      const at = el.getBoundingClientRect();
      return at.top >= words.bottom && at.bottom <= free.top && !!el.closest('[data-testid="welcome-scroll"]');
    }), "after the words, above Free").toBe(true);
  }
  // Every change of state, both ways, with each button or link focused.
  for (const id of ["welcome-start-real-call", "welcome-help-link", "welcome-try-sample"]) {
    await page.setViewportSize({ width: 360, height: 640 });
    await expect(layout).toHaveAttribute("data-bar-fit", "split");
    await page.getByTestId(id).focus();
    for (const [height, step, state] of [[844, 4, "pinned"], [640, 4, "split"], [844, 0, "fits"], [844, 4, "pinned"], [640, 4, "split"], [640, 0, "fits"], [640, 4, "split"]] as const) {
      await page.setViewportSize({ width: height === 844 ? 390 : 360, height });
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      await expect(layout).toHaveAttribute("data-bar-fit", state);
      await page.waitForTimeout(100);
      await expect(page.getByTestId(id), `${id} keeps focus in ${state}`).toBeFocused();
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(layout).toHaveAttribute("data-bar-fit", "pinned");
  expect(await tabbed(), "both pinned: order").toEqual([help, sample, start]);
});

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
          // The pill comes from an IntersectionObserver, a moment after the layout.
          await page.waitForTimeout(250);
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
          if (m.fit === "pinned" || m.fit === "split")
            expect.soft(m.lines, `${cell}: three lines above the pill`).toBeGreaterThanOrEqual(3);
          expect.soft(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
        }
      }
    });
  }
}
