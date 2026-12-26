import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 475 (designer on PR 474): beside a label that wraps, the icon sits 0.4em from the longest line,
// and icon and label are centred in the button as one group.

const SIZES = [[320, 568], [344, 700], [360, 640], [390, 844], [430, 932], [844, 390], [1366, 768]] as const;

const read = (page: Page, button: string) =>
  page.locator(button).first().evaluate((el) => {
    const label = el.querySelector("span")!;
    const range = document.createRange();
    range.selectNodeContents(label);
    const lines = [...range.getClientRects()].filter((r) => r.width > 1);
    const [icon, b] = [el.querySelector("svg")!.getBoundingClientRect(), el.getBoundingClientRect()];
    const left = Math.min(...lines.map((r) => r.left));
    const right = Math.max(...lines.map((r) => r.right));
    const middle = (Math.min(...lines.map((r) => r.top)) + Math.max(...lines.map((r) => r.bottom))) / 2;
    // The same words in a box as wide as the button allows: hugging must not break a line anew.
    const now = new Set(lines.map((r) => Math.round(r.top))).size;
    const width = label.style.width;
    label.style.width = "";
    const free = new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size;
    label.style.width = width;
    return {
      lines: now,
      free,
      gap: (left - icon.right) / parseFloat(getComputedStyle(el).fontSize),
      group: Math.abs((icon.left + right) / 2 - (b.left + b.right) / 2),
      linesOff: Math.max(...lines.map((r) => Math.abs((r.left + r.right) / 2 - (left + right) / 2))),
      iconOff: Math.abs((icon.top + icon.bottom) / 2 - middle),
      font: parseFloat(getComputedStyle(el).fontSize),
      inside: left >= b.left && right <= b.right + 0.5 && icon.left >= b.left,
    };
  });

for (const [name, path, button] of [
  ["Start listening", "my-calls", '[data-testid="start-card"] button'],
  ["the sample call", "demo", '[data-testid="demo-start-button"]'],
] as const)
  for (const lang of ["en", "fr", "es"] as const)
    test(`${name}, ${lang}: icon and label are one centred group`, async ({ page }) => {
      // The sample page waits for a press only where the browser holds sound back.
      await page.addInitScript(() => {
        Object.defineProperty(AudioContext.prototype, "state", { get: () => "suspended" });
        AudioContext.prototype.resume = () => new Promise(() => {});
      });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await page.goto(`${APP}${path}`);
      await waitForHydration(page);
      await expect(page.locator(button).first()).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => document.fonts.ready);
      const wrapped: string[] = [];
      let font = 0;
      for (const [width, height] of SIZES)
        // Up and down again, on the open page: the width follows both ways.
        for (const [i, step] of [0, 1, 2, 3, 4, 0].entries()) {
          await page.setViewportSize({ width, height });
          await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
          await page.waitForTimeout(80);
          const cell = `${name} ${lang} ${width}x${height} ${100 + step * 25}%`;
          const m = await read(page, button);
          expect.soft(m.gap, `${cell}: 0.4em from the longest line`).toBeCloseTo(0.4, 1);
          expect.soft(m.group, `${cell}: centred as one group`).toBeLessThanOrEqual(1.5);
          expect.soft(m.linesOff, `${cell}: the lines are centred on each other`).toBeLessThanOrEqual(1.5);
          expect.soft(m.iconOff, `${cell}: the icon is centred on the lines`).toBeLessThanOrEqual(1.5);
          expect.soft(m.lines, `${cell}: no extra line`).toBe(m.free);
          expect.soft(m.inside, `${cell}: inside the button`).toBe(true);
          if (i < 5) expect.soft(m.font, `${cell}: the label never gets smaller`).toBeGreaterThanOrEqual(i ? font : 0);
          font = m.font;
          if (m.lines > 1) {
            wrapped.push(`${width}@${100 + step * 25}`);
            if (width === 320 && step === 4) await page.screenshot({ path: proofPath(`475-${path}-${lang}-320-200.png`) });
          }
        }
      console.log("475 wraps", name, lang, wrapped.join(" ") || "never");
    });

// Nothing hidden under the pinned button without the pill (designer, issue 413): the taller button can
// cover the ticks whole. Pressing the pill brings the last one up.
for (const lang of ["en", "fr", "es"] as const)
  test(`the sample page, ${lang}: every word shows, or More below leads to it`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(AudioContext.prototype, "state", { get: () => "suspended" });
      AudioContext.prototype.resume = () => new Promise(() => {});
    });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await page.goto(`${APP}demo`);
    await waitForHydration(page);
    const start = page.getByTestId("demo-start-button");
    await expect(start).toBeVisible({ timeout: 15_000 });
    const pill = page.locator('[data-testid="more-below"][data-shown="true"] button');
    const under = () =>
      page.evaluate(() => {
        const button = document.querySelector<HTMLElement>('[data-testid="demo-start-button"]')!;
        const pin = button.parentElement!;
        const pinned = getComputedStyle(pin).position === "fixed";
        const last = pinned ? [...document.querySelectorAll('[data-testid="demo-start-screen"] li')].pop()! : button;
        return Math.round(last.getBoundingClientRect().bottom - (pinned ? pin.getBoundingClientRect().top : window.innerHeight));
      });
    const shown: string[] = [];
    for (const [width, height] of SIZES)
      for (const step of [0, 1, 2, 3, 4]) {
        await page.setViewportSize({ width, height });
        await page.evaluate((s) => {
          document.documentElement.dataset.textStep = String(s);
          window.scrollTo(0, 0);
        }, step);
        await page.waitForTimeout(250);
        const cell = `${lang} ${width}x${height} ${100 + step * 25}%`;
        const look = await page.evaluate(() => {
          const button = document.querySelector<HTMLElement>('[data-testid="demo-start-button"]')!;
          const range = document.createRange();
          range.selectNodeContents(button.querySelector("span")!);
          const lines = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.width);
          const hint = button.nextElementSibling!;
          return { hint: parseFloat(getComputedStyle(hint).fontSize), color: getComputedStyle(hint).color, wrap: getComputedStyle(button.querySelector("span")!).textWrap, uneven: Math.min(...lines) / Math.max(...lines), over: hint.scrollWidth - hint.clientWidth };
        });
        expect.soft(look, `${cell}: the volume line grows with the text; the label wraps evenly`).toMatchObject({ hint: [17, 21.25, 22, 22, 22][step], color: "rgb(74, 75, 70)", wrap: "balance", over: 0 });
        expect.soft(look.uneven, `${cell}: no short last line`).toBeGreaterThan(0.4);
        const hidden = (await under()) > 2;
        await expect.soft(pill, `${cell}: the pill shows exactly when words are hidden`).toHaveCount(hidden ? 1 : 0);
        if (!hidden || !(await pill.count())) continue;
        shown.push(`${width}@${100 + step * 25}`);
        if (width === 320 && step === 4) await page.screenshot({ path: proofPath(`475-demo-pill-${lang}-320-200.png`) });
        const clear = await pill.evaluate((el) => {
          const [a, b] = [el.getBoundingClientRect(), document.querySelector('[data-testid="demo-start-button"]')!.getBoundingClientRect()];
          return getComputedStyle(el).visibility === "hidden" || a.bottom <= b.top || a.top >= b.bottom;
        });
        expect.soft(clear, `${cell}: the pill is not on the button`).toBe(true);
        for (let i = 0; i < 6 && (await pill.count()); i++) {
          await pill.click({ force: true });
          await page.waitForTimeout(500);
        }
        expect.soft(await under(), `${cell}: the pill leads to the end`).toBeLessThanOrEqual(2);
      }
    console.log("475 pill", lang, shown.join(" ") || "never");
  });
