import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings, waitForHydration } from "./helpers";

/** Issue 375, PR A: the helper form grows with the text, and what doesn't fit scrolls with "More below". */
const STEPS = [0, 1, 2, 3, 4] as const;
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

test.use({ returningVisitor: true });

for (const [width, height] of SIZES) {
  test(`every word grows and can be reached at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    await expect(page.getByTestId("welcome-save")).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    for (const step of STEPS) {
      const cell = `${width}x${height} ${100 + step * 25}%`;
      const scale = 1 + step * 0.25;
      await page.evaluate((s) => {
        document.documentElement.dataset.textStep = String(s);
        scrollTo({ top: 0, behavior: "instant" });
      }, step);
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const px = (sel: string) => [...document.querySelectorAll(sel)].map((el) => parseFloat(getComputedStyle(el).fontSize));
        const bar = document.querySelector<HTMLElement>('[data-testid="welcome-actions"]')!;
        const more = document.querySelector('[data-testid="more-below"][data-shown="true"] button');
        const inputs = [...document.querySelectorAll("form input")];
        const pinned = bar.dataset.dock !== "flow";
        const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        const floor = more ? more.getBoundingClientRect().top : pinned ? bar.getBoundingClientRect().top : innerHeight;
        return {
          why: px("h1 + p"),
          labels: px("form label"),
          hints: px("[data-hint]"),
          inputs: px("form input"),
          buttons: px('[data-testid="welcome-save"], [data-testid="welcome-not-now"]'),
          boxes: Math.min(...inputs.map((el) => el.getBoundingClientRect().height)),
          tallest: Math.max(...inputs.map((el) => el.getBoundingClientRect().height)),
          hintsShown: [...document.querySelectorAll("[data-hint]")].every((el) => el.getClientRects().length > 0),
          sideways: document.documentElement.scrollWidth - innerWidth,
          pinned,
          pill: !!more,
          room: floor - top,
          last: inputs.at(-1)!.getBoundingClientRect().bottom - (pinned ? bar.getBoundingClientRect().top : innerHeight),
          barIn: bar.getBoundingClientRect().bottom <= innerHeight + 1,
        };
      });
      console.log(`375a ${cell} ${m.pinned ? "pinned" : "flow"} pill=${m.pill} room=${Math.round(m.room)} last=${Math.round(m.last)}`);
      for (const [name, sizes, base] of [
        ["opening text", m.why, 18],
        ["labels", m.labels, 17],
        ["hints", m.hints, 16],
        ["field text", m.inputs, 19],
        ["Save and Not now", m.buttons, 20],
      ] as const) {
        expect(sizes.length, `${cell}: ${name}`).toBeGreaterThan(0);
        for (const s of sizes) expect(s, `${cell}: ${name}`).toBeCloseTo(base * scale, 1);
      }
      // Designer (PR 458): one line of its own text and 12px above and below, never under 48px.
      const line = Math.max(48, 1.4 * 19 * scale + 24);
      expect(m.boxes, `${cell}: the boxes grow`).toBeGreaterThanOrEqual(line - 0.5);
      expect(m.tallest, `${cell}: one line tall, not many`).toBeLessThanOrEqual(line + 6);
      expect(m.hintsShown, `${cell}: every hint shows`).toBe(true);
      expect(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
      if (m.pinned) {
        expect(m.barIn, `${cell}: Save and Not now are on screen`).toBe(true);
        expect(m.room, `${cell}: three lines show`).toBeGreaterThanOrEqual(3 * 18 * 1.35 * scale - 1);
        if (m.last > 1) expect(m.pill, `${cell}: words are hidden, so the pill shows`).toBe(true);
        if (m.last < -8) expect(m.pill, `${cell}: all of it shows, so no pill`).toBe(false);
      } else expect(m.pill, `${cell}: the pill until Save shows`).toBe(!m.barIn);
      // Wherever the form is scrolled to, the pill and its fade never lie over a box or button, and the
      // pill sits 12px above a box that is cut.
      const faults = await page.evaluate(async () => {
        const out: string[] = [];
        const root = document.documentElement;
        for (let y = 0; y <= root.scrollHeight - innerHeight; y += 23) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
          const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]');
          if (!frame || frame.dataset.shown !== "true" || getComputedStyle(frame).visibility !== "visible") continue;
          const bar = document.querySelector<HTMLElement>('[data-testid="welcome-actions"]')!;
          const edge = bar.dataset.dock === "flow" ? innerHeight : bar.getBoundingClientRect().top;
          const p = frame.querySelector("button")!.getBoundingClientRect();
          const end = frame.getBoundingClientRect().bottom;
          const start = end - parseFloat(getComputedStyle(frame, "::before").height);
          for (const el of document.querySelectorAll("form input, form button:not([tabindex='-1']), form a")) {
            if (bar.contains(el) && bar.dataset.dock !== "flow") continue;
            const b = el.getBoundingClientRect();
            const what = el.getAttribute("name") ?? el.getAttribute("data-testid");
            if (b.bottom > p.top && b.top < p.bottom) out.push(`${y}: pill over ${what}`);
            else if (b.bottom > start + 1 && b.top < end - 1) out.push(`${y}: fade over ${what}`);
            if (b.top < edge && b.bottom > edge + 1 && Math.abs(b.top - p.bottom - 12) > 1) out.push(`${y}: pill ${Math.round(b.top - p.bottom)}px above ${what}`);
          }
          if (Math.abs((p.left + p.right) / 2 - root.clientWidth / 2) > 1) out.push(`${y}: pill not centred`);
        }
        return out;
      });
      expect(faults, cell).toEqual([]);
      // A focused box is clear of the bar and the pill.
      for (const input of await page.locator("form input").all()) {
        await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        await input.focus();
        await page.waitForTimeout(250);
        const over = await input.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const bar = document.querySelector<HTMLElement>('[data-testid="welcome-actions"]')!;
          const more = document.querySelector('[data-testid="more-below"][data-shown="true"] button');
          const floor = Math.min(more?.getBoundingClientRect().top ?? innerHeight, bar.dataset.dock === "flow" ? innerHeight : bar.getBoundingClientRect().top);
          return r.bottom - floor;
        });
        expect(over, `${cell}: the focused box is clear of the pill and the bar`).toBeLessThanOrEqual(1);
      }
      // The end can be reached, clear of the bar.
      await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
      await expect(page.getByTestId("more-below").locator("button"), `${cell}: no pill at the end`).toBeHidden();
      await expect(page.getByTestId("welcome-not-now")).toBeInViewport({ ratio: 0.99 });
      if ((width === 390 || width === 320) && step === 4) {
        await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        await page.waitForTimeout(400);
        await page.screenshot({ path: proofPath(`375-helper-form-${width}x${height}-200.png`) });
      }
    }
  });
}

test("pressing the pill walks down the form, and an error clears the bar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(`${APP}welcome?mode=edit`);
  await waitForHydration(page);
  await expect(page.getByTestId("welcome-save")).toBeEnabled();
  const pill = page.getByTestId("more-below").locator("button");
  await expect(pill).toBeVisible();
  for (let i = 0; i < 12 && (await pill.isVisible()); i++) {
    await pill.click();
    await page.waitForTimeout(400);
  }
  await expect(pill).toBeHidden();
  await page.getByLabel("Their name").fill("Sarah");
  await page.locator('input[name="email"]').fill("not an address");
  await page.getByTestId("welcome-save").click();
  const error = page.getByTestId("email-error");
  await expect(error).toBeInViewport({ ratio: 0.99 });
  const m = await error.evaluate((el) => {
    const more = document.querySelector('[data-testid="more-below"][data-shown="true"] button');
    const floor = more ?? document.querySelector('[data-testid="welcome-actions"]')!;
    const box = document.querySelector('input[name="email"]')!.getBoundingClientRect();
    return {
      over: el.getBoundingClientRect().bottom - floor.getBoundingClientRect().top,
      // 1 is the whole box, clear of the top bar.
      box: Math.min(1, (box.bottom - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0)) / box.height),
    };
  });
  expect(m.over, "the error is above the bar and the pill").toBeLessThanOrEqual(1);
  // Box and message together are a little taller than the room here: the message comes first.
  expect(m.box, "most of its box shows too").toBeGreaterThanOrEqual(0.75);
  await expect(page.locator('input[name="email"]')).toBeFocused();
});
