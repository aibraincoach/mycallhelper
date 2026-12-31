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
    test.setTimeout(120_000);
    for (const step of STEPS) {
      const cellPage=await page.context().newPage();
      await cellPage.setViewportSize({width,height});
      await seedSettings(cellPage,{textStep:step,contrast:"normal"});
      await cellPage.goto(`${APP}welcome?mode=edit`);
      await waitForHydration(cellPage);
      await expect(cellPage.getByTestId("welcome-save")).toBeEnabled();
      await cellPage.evaluate(()=>document.fonts.ready);
      let scrolled=false;
      const cell = `${width}x${height} ${100 + step * 25}%`;
      const scale = 1 + step * 0.25;
      await cellPage.evaluate((s) => {
        document.documentElement.dataset.textStep = String(s);
        scrollTo({ top: 0, behavior: "instant" });
      }, step);
      await cellPage.waitForTimeout(400);
      const m = await cellPage.evaluate(() => {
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
        ["opening text", m.why, 20],
        ["labels", m.labels, 20],
        ["hints", m.hints, 17],
        ["field text", m.inputs, 20],
        ["Save and Cancel", m.buttons, 20],
      ] as const) {
        expect(sizes.length, `${cell}: ${name}`).toBeGreaterThan(0);
        for (const s of sizes) expect(s, `${cell}: ${name}`).toBeCloseTo(base * scale, 1);
      }
      // V5 inputs keep the 56px minimum and grow with a full Body line,
      // the signed 8px block padding and the control edge.
      const line = Math.max(56, 1.5 * 20 * scale + 16 + 2);
      expect(m.boxes, `${cell}: the boxes grow`).toBeGreaterThanOrEqual(line - 0.5);
      expect(m.tallest, `${cell}: one line tall, not many`).toBeLessThanOrEqual(line + 6);
      expect(m.hintsShown, `${cell}: every hint shows`).toBe(true);
      expect(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
      if (m.pinned) {
        expect(m.barIn, `${cell}: Save and Cancel are on screen`).toBe(true);
        expect(m.room, `${cell}: three Body lines show`).toBeGreaterThanOrEqual(3 * 20 * 1.5 * scale - 1);
        if (!scrolled && m.last > 1) expect(m.pill, `${cell}: hidden words before the first scroll`).toBe(true);
        if (m.last < -8) expect(m.pill, `${cell}: all of it shows, so no cue`).toBe(false);
      } else if (!scrolled) expect(m.pill, `${cell}: cue when the in-flow actions are below`).toBe(!m.barIn);
      if (scrolled) expect(m.pill, `${cell}: cue stays dismissed after the first scroll`).toBe(false);
      // At the first view and during scrolling, the V5 cue must not cover
      // a field or action. It leaves on the first scroll.
      const faults = await cellPage.evaluate(async () => {
        const out: string[] = [];
        const root = document.documentElement;
        for (let y = 0; y <= root.scrollHeight - innerHeight; y += 23) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
          const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]');
          if (!frame || frame.dataset.shown !== "true" || getComputedStyle(frame).visibility !== "visible") continue;
          const bar = document.querySelector<HTMLElement>('[data-testid="welcome-actions"]')!;
          const p = frame.querySelector("button")!.getBoundingClientRect();
          const end = frame.getBoundingClientRect().bottom;
          const row = frame.dataset.mode === "row";
          const start = end - parseFloat(getComputedStyle(frame, "::before").height);
          if (row && getComputedStyle(frame, "::before").display !== "none") out.push(`${y}: row has a fade`);
          for (const el of document.querySelectorAll("form input, form button:not([tabindex='-1']), form a")) {
            if (bar.contains(el) && bar.dataset.dock !== "flow") continue;
            const b = el.getBoundingClientRect();
            const what = el.getAttribute("name") ?? el.getAttribute("data-testid");
            if (b.bottom > p.top && b.top < p.bottom) {
              if (!row) out.push(`${y}: pill over ${what}`);
              else {
                // A row is a separate visible page edge. Even if a field's
                // DOM box continues below it, the section is clipped there.
                const content = bar.dataset.dock !== "flow" ? el.closest("section") : document.querySelector("main.page");
                if (!content || getComputedStyle(content).clipPath === "none") out.push(`${y}: row did not clip ${what}`);
                const x = (Math.max(b.left, p.left) + Math.min(b.right, p.right)) / 2;
                const overlapY = (Math.max(b.top, p.top) + Math.min(b.bottom, p.bottom)) / 2;
                if (!frame.contains(document.elementFromPoint(x, overlapY))) out.push(`${y}: row hit area did not replace ${what}`);
              }
            } else if (!row && b.bottom > start + 1 && b.top < end - 1) out.push(`${y}: fade over ${what}`);
          }
          if (Math.abs((p.left + p.right) / 2 - root.clientWidth / 2) > 1) out.push(`${y}: pill not centred`);
        }
        return out;
      });
      expect(faults, cell).toEqual([]);
      // A focused box is clear of the bar and the pill.
      for (const input of await cellPage.locator("form input").all()) {
        await cellPage.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        await input.focus();
        await cellPage.waitForTimeout(250);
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
      await cellPage.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
      await expect(cellPage.getByTestId("more-below").locator("button"), `${cell}: no pill at the end`).toBeHidden();
      await expect(cellPage.getByTestId("welcome-not-now")).toBeInViewport({ ratio: 0.99 });
      scrolled ||= await cellPage.evaluate(() => window.scrollY > 1);
      if ((width === 390 || width === 320) && step === 4) {
        await cellPage.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        await cellPage.waitForTimeout(400);
        await cellPage.screenshot({ path: proofPath(`375-helper-form-${width}x${height}-200.png`) });
      }
      await cellPage.close();
    }
  });
}

test("pressing More below dismisses the cue, and an error clears the bar", async ({ page }) => {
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
      boxHeight: box.height, boxTop: box.top, boxBottom: box.bottom, errorBottom: el.getBoundingClientRect().bottom, floor: floor.getBoundingClientRect().top,
    };
  });
  console.log("375 error position", JSON.stringify(m));
  expect(m.over, "the error is above the bar and the pill").toBeLessThanOrEqual(1);
  // Box and message together are a little taller than the room here: the message comes first.
  expect(m.box, "most of its box shows too").toBeGreaterThanOrEqual(0.75);
  await expect(page.locator('input[name="email"]')).toBeFocused();
});
