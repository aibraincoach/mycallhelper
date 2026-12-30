import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 375, the designer's one rule (components/useBarFit.ts), on the start page,
// call not found and the problem card: every word fits above the bar, or the More
// below pill shows. The bar is pinned only while at least three lines of the words
// show above the pill. Checked by measuring, at every size, text step and language.

// The problem kinds with their own page (c happens inside the listening screen).
const SCREENS = [
  { name: "start", url: "", layout: "front-page", scroll: "front-page", words: "front-page", button: "welcome-try-sample" },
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
  [1366, 480],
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

// V5 front page uses the full example and information sections; reachability
// replaces V4's one-screen onboarding picture contract.
for (const width of [320, 390, 844, 1366]) {
  test(`front content and actions remain reachable at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    for (const id of ["welcome-try-sample", "front-open-app", "front-example", "front-lost-money"]) {
      const el = page.getByTestId(id);
      await expect(el).toBeVisible();
      await el.scrollIntoViewIfNeeded();
      await expect(el).toBeInViewport();
    }
  });
}

for (const screen of SCREENS) for (const lang of ["en", "fr", "es"] as const) {
  test(`${screen.name}: nothing is hidden without the cue, ${lang}`, async ({ context }) => {
    test.setTimeout(240_000);
    for (const step of [0, 1, 2, 3, 4]) for (const [width, height] of SIZES) {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width, height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await page.goto(`${APP}${screen.url}`);
        await waitForHydration(page);
        await expect(page.getByTestId(screen.layout)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const cell = `${screen.name} ${width}x${height} ${step} ${lang}`;
        const m = await page.getByTestId(screen.layout).evaluate(el => {
          const box = el.querySelector('[data-testid="problem-scroll"]');
          const dock = el.querySelector('[data-v5-page-dock]');
          const edge = dock && getComputedStyle(dock).position === "fixed" ? dock.getBoundingClientRect().top : innerHeight;
          const cut = [...el.querySelectorAll('h1,h2,p,li,a,button')].some(node => {
            if(node.closest('[data-testid="more-below"],[data-v5-page-dock]') && dock && getComputedStyle(dock).position === "fixed") return false;
            const r = node.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.bottom > edge + 1;
          });
          return {cut: cut || !!box && box.scrollHeight > box.clientHeight + 1, sideways: document.documentElement.scrollWidth-innerWidth};
        });
        expect.soft(m.sideways, cell).toBeLessThanOrEqual(1);
        const cue=page.locator('[data-testid="more-below"][data-shown="true"] button');
        if(m.cut) await expect.soft(cue, cell).toBeVisible();
        const button=page.getByTestId(screen.button);
        await button.scrollIntoViewIfNeeded();
        await expect.soft(button, cell).toBeInViewport();
      } finally { await page.close(); }
    }
  });
}
