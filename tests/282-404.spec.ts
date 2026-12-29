import { expect, test } from "./fixtures";
import { APP, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// V5 section 11 replaces the old 404 band design with the shared Display,
// Body and main/plain buttons. Keep the original wording, destinations,
// multilingual fit, scrolling, and no-overlap checks.

test.describe("404 V5", () => {
  test.use({ allowedConsoleErrors: [/404/] });

  test("phone 390x844: V5 header, Display title, Body words and two full-width actions", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}missing-page`);
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
    await expect(page.getByTestId("top-bar-help")).toHaveText("Help");
    await expect(page.getByTestId("text-size-trigger")).toHaveAccessibleName("Text size");
    const root = page.getByTestId("not-found");
    const title = root.getByRole("heading", { level: 1 });
    await expect(title).toHaveText("I can't find this page.");
    await expect(title).toHaveCSS("font-size", "34px");
    await expect(title).toHaveCSS("font-weight", "700");
    expect(await title.evaluate(el => getComputedStyle(el).fontFamily)).toContain("Atkinson Hyperlegible Next");
    const line = root.locator(":scope > p");
    await expect(line).toHaveText("This page isn't here. The link may be old or typed wrong.");
    await expect(line).toHaveCSS("font-size", "20px");
    const lead = page.getByTestId("not-found-band-title");
    await expect(lead).toHaveCount(0);
    const main = page.getByTestId("not-found-go");
    const sample = page.getByTestId("not-found-sample");
    await expect(main).toHaveText("Go to My calls");
    await expect(main).toHaveAttribute("href", "/my-calls");
    await expect(main).toHaveAttribute("data-v5-button", "main");
    await expect(sample).toHaveText("Try a sample call");
    await expect(sample).toHaveAttribute("href", "/demo");
    await expect(sample).toHaveAttribute("data-v5-button", "plain");
    for (const action of [main, sample]) {
      await expect(action).toHaveCSS("border-radius", "12px");
      const box = (await action.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(56);
      expect(box.width).toBeCloseTo(350, 0);
    }
    const m = await page.evaluate(() => {
      const bounds = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const title = bounds('[data-testid="not-found"] h1');
      const line = bounds('[data-testid="not-found"] > p');
      const main = bounds('[data-testid="not-found-go"]');
      const sample = bounds('[data-testid="not-found-sample"]');
      return { titleTop: title.top, lineGap: line.top - title.bottom, buttonGap: main.top - sample.bottom,
        scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight };
    });
    expect(m.titleTop).toBeCloseTo(92, 0);
    expect(m.lineGap).toBeCloseTo(24, 0);
    expect(m.buttonGap).toBeCloseTo(16, 0);
    expect(m.scrollH).toBeLessThanOrEqual(m.innerH + 1);
  });

  test("430x932 V5 Display and Body grow without shrinking or cutting a word", async ({ page }) => {
    const sizes: number[] = [];
    const band: number[] = [];
    for (const step of [0, 1, 2, 3, 4] as const) {
      await page.setViewportSize({ width: 430, height: 932 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(`${APP}missing-page`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      sizes.push(await page.getByTestId("not-found").getByRole("heading", { level: 1 }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize)));
      band.push(await page.getByTestId("not-found").locator(":scope > p").evaluate((el) => parseFloat(getComputedStyle(el).fontSize)));
      expect(await midWordBreaks(page)).toEqual([]);
    }
    expect(sizes).toEqual([34, 42.5, 51, 59.5, 68]);
    expect(band).toEqual([20, 25, 30, 35, 40]);
    for (let i = 1; i < sizes.length; i++) {
      expect(sizes[i], `step ${i} never smaller than step ${i - 1}`).toBeGreaterThanOrEqual(sizes[i - 1]);
      expect(band[i], `lead step ${i} never smaller than step ${i - 1}`).toBeGreaterThanOrEqual(band[i - 1]);
    }
  });

  test("laptop 1280x800: Display heading and both actions on the first screen", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${APP}missing-page`);
    await waitForHydration(page);
    const m = await page.evaluate(() => {
      const title = document.querySelector('[data-testid="not-found"] h1')!;
      const band = document.querySelector('[data-testid="not-found-band"]')!;
      return { size: parseFloat(getComputedStyle(title).fontSize), top: title.getBoundingClientRect().top,
        bandW: band.getBoundingClientRect().width, bandBottom: band.getBoundingClientRect().bottom,
        innerH: window.innerHeight, scrollX: document.documentElement.scrollWidth - window.innerWidth };
    });
    expect(m.size).toBeCloseTo(44, 0);
    expect(m.top).toBeCloseTo(112, 0);
    expect(m.bandW).toBe(640);
    expect(m.bandBottom).toBeLessThanOrEqual(m.innerH);
    expect(m.scrollX).toBe(0);
    for (const id of ["not-found-go", "not-found-sample"]) expect((await page.getByTestId(id).boundingBox())!.width).toBe(280);
  });

  test("320x568 200%: Body lead follows the line, scrolls without sideways overflow or word breaks", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(`${APP}missing-page`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId("not-found-go").locator("..")).toHaveCSS("position", "static");
    const m = await page.evaluate(() => ({
      scrollX: document.documentElement.scrollWidth - window.innerWidth,
      scrollH: document.documentElement.scrollHeight - window.innerHeight,
      gap: document.querySelector('[data-testid="not-found-band"]')!.getBoundingClientRect().top -
        document.querySelector('[data-testid="not-found"] > p')!.getBoundingClientRect().bottom,
    }));
    expect(m.scrollX).toBe(0);
    expect(m.scrollH).toBeGreaterThan(0);
    expect(m.gap).toBeCloseTo(24, 0);
    expect(await midWordBreaks(page)).toEqual([]);
  });

  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "390x844", width: 390, height: 844 },
  ] as const) {
    for (const lang of ["en", "fr", "es"] as const) {
      test(`404 ${c.name} 200% ${lang}: signed phone gutter and no sideways scroll`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: 4, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await page.goto(`${APP}missing-page`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(() => {
          const q = (sel: string) => document.querySelector(`[data-testid="not-found"] ${sel}`)!.getBoundingClientRect();
          const t = q("h1");
          const l = q("p");
          const b = q("a");
          return {
            left: Math.min(t.left, l.left, b.left),
            right: Math.max(t.right, l.right, b.right),
            sideways: document.documentElement.scrollWidth - window.innerWidth,
          };
        });
        const cell = `404 ${c.name} 200% ${lang}`;
        expect(m.sideways, `${cell}: no sideways scroll`).toBe(0);
        const gutter = c.width < 360 ? 8 : 20;
        expect(m.left, `${cell}: signed gutter on the left`).toBeGreaterThanOrEqual(gutter);
        expect(m.right, `${cell}: signed gutter on the right`).toBeLessThanOrEqual(c.width - gutter);
      });
    }
  }

for (const c of [
  { name: "320x568", width: 320, height: 568 },
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
] as const) {
  for (const lang of ["en", "fr", "es"] as const) {
    test(`404 buttons ${c.name} 200% ${lang}: no word split in either button`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await page.goto(`${APP}missing-page`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      // Every word of each button's label renders on exactly one line. If a
      // French or Spanish word is wider than its button, that is reported here.
      const m = await page.evaluate(() => {
        const bad: string[] = [];
        for (const btn of [...document.querySelectorAll('[data-testid="not-found"] a')]) {
          const bb = btn.getBoundingClientRect();
          const node = btn.firstChild as Text | null;
          if (!node || node.nodeType !== Node.TEXT_NODE) continue;
          const text = node.textContent ?? "";
          let at = 0;
          for (const w of text.split(/\s+/)) {
            if (!w) continue;
            const start = text.indexOf(w, at);
            const r = document.createRange();
            r.setStart(node, start);
            r.setEnd(node, start + w.length);
            const wr = r.getBoundingClientRect();
            if (r.getClientRects().length !== 1) bad.push(`${w} (${Math.round(wr.width)}px of ${Math.round(bb.width)}px)`);
            else if (wr.left < bb.left - 1 || wr.right > bb.right + 1) {
              bad.push(`${w} (${Math.round(wr.width)}px of ${Math.round(bb.width)}px)`);
            }
            at = start + w.length;
          }
        }
        return { bad, sideways: document.documentElement.scrollWidth - window.innerWidth };
      });
      expect(m.sideways, "no sideways scroll").toBe(0);
      expect(m.bad, `404 buttons ${c.name} 200% ${lang}: split words`).toEqual([]);
    });
  }
}

  // V5 Body lead follows the explanation by the signed 24px section gap.
  for (const c of [
    { name: "390x844", width: 390, height: 844 },
    { name: "320x568", width: 320, height: 568 },
    { name: "768x1024", width: 768, height: 1024 },
    { name: "1440x900", width: 1440, height: 900 },
  ] as const) {
    for (const step of [0, 4] as const) {
      for (const lang of ["en", "fr", "es"] as const) {
        test(`404 gap ${c.name} ${step === 0 ? "100" : "200"}% ${lang}: lead follows the explanation`, async ({ page }) => {
          await page.setViewportSize({ width: c.width, height: c.height });
          await seedSettings(page, { textStep: step, contrast: "normal" });
          if (lang !== "en") await previewLang(page, lang);
          await page.goto(`${APP}missing-page`);
          await waitForHydration(page);
          await page.evaluate(() => document.fonts.ready);
          const gap = await page.evaluate(() => {
            const line = document.querySelector('[data-testid="not-found"] > p')!.getBoundingClientRect();
            const band = document.querySelector('[data-testid="not-found-band"]')!.getBoundingClientRect();
            return band.top - line.bottom;
          });
          expect(gap, `404 gap ${c.name} ${lang}`).toBeCloseTo(24, 0);
        });
      }
    }
  }

  // Designer (404): at 100% on these screens the whole page fits in English: no
  // scroll, no pill. French and Spanish overflow (longer words), so there the pill
  // shows.
  for (const c of [
    { name: "390x844", width: 390, height: 844 },
    { name: "360x780", width: 360, height: 780 },
    { name: "430x932", width: 430, height: 932 },
  ] as const) {
    for (const lang of ["en", "fr", "es"] as const) {
      test(`404 fits ${c.name} 100% ${lang}: whole page on screen, no pill`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: 0, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await page.goto(`${APP}missing-page`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(() => {
          const frame = document.querySelector('[data-testid="more-below"]');
          const pillR = frame?.querySelector("button")?.getBoundingClientRect() ?? null;
          const links = [...document.querySelectorAll('[data-testid="not-found-go"], [data-testid="not-found-sample"]')].map((a) => a.getBoundingClientRect());
          return {
            overflow: document.documentElement.scrollHeight - window.innerHeight,
            sideways: document.documentElement.scrollWidth - window.innerWidth,
            bandBottom: document.querySelector('[data-testid="not-found-band"]')!.getBoundingClientRect().bottom,
            innerH: window.innerHeight,
            shown: frame?.getAttribute("data-shown") ?? null,
            overlap:
              !!pillR &&
              pillR.width > 0 &&
              links.some((b) => b.bottom > pillR.top && b.top < pillR.bottom && b.right > pillR.left && b.left < pillR.right),
          };
        });
        const cell = `404 fits ${c.name} 100% ${lang}`;
        expect(m.sideways, `${cell}: no sideways scroll`).toBe(0);
        if (lang === "en") {
          expect(m.overflow, `${cell}: whole page fits`).toBeLessThanOrEqual(1);
          await expect(page.getByTestId("more-below")).toBeHidden();
        } else if (m.bandBottom > m.innerH + 1) {
          expect(m.shown, `${cell}: pill shows`).toBe("true");
          expect(m.overlap, `${cell}: pill clear of both links`).toBe(false);
        }
      });
    }
  }

  // Designer (404): at 390x844 200% the page scrolls; the box top is on the first
  // screen, the pill shows, and it is gone at the end. It never covers a link.
  for (const lang of ["en", "fr", "es"] as const) {
    test(`404 scrolls 390x844 200% ${lang}: pill shows, then gone at the end`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await page.goto(`${APP}missing-page`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      const pill = page.getByTestId("more-below");
      await expect(pill).toHaveAttribute("data-shown", "true");
      const top = await page.evaluate(() => ({
        bandTop: document.querySelector('[data-testid="not-found-band"]')!.getBoundingClientRect().top,
        innerH: window.innerHeight,
      }));
      expect(top.bandTop, "box top on the first screen").toBeLessThan(top.innerH);
      // Ride down: wherever the pill shows, it covers neither link.
      const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      expect(max, "page scrolls").toBeGreaterThan(0);
      for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        await page.evaluate((y) => window.scrollTo(0, y), max * f);
        await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
        const state = await page.evaluate(() => {
          const frame = document.querySelector('[data-testid="more-below"]');
          if (!frame || frame.getAttribute("data-shown") !== "true" || frame.getAttribute("data-place") === "wait") return "hidden";
          const p = frame.querySelector("button")!.getBoundingClientRect();
          const links = [...document.querySelectorAll('[data-testid="not-found-go"], [data-testid="not-found-sample"]')].map((a) => a.getBoundingClientRect());
          return links.some((b) => b.bottom > p.top && b.top < p.bottom && b.right > p.left && b.left < p.right) ? "OVERLAP" : "clear";
        });
        expect(state, `no pill over a link at ${Math.round(f * 100)}% down`).not.toBe("OVERLAP");
      }
      await expect(pill).toHaveAttribute("data-shown", "false");
    });
  }

  // Designer (404): growing the text on the page from 100 to 200% without a reload. On a laptop it all
  // still fits, since headings stop at 56px (issue 455). In a short window the pill shows, clear of
  // both links. The phones are in 450-pill-above-buttons.spec.ts.
  for (const [width, height, fits] of [[1366, 768, true], [1366, 600, false]] as const) {
    test(`404 grows 100 to 200% at ${width}x${height} without reload: ${fits ? "all of it on screen, no pill" : "pill shows, clear of both links"}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await page.goto(`${APP}missing-page`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        document.documentElement.dataset.textStep = "4";
      });
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const box = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
        const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]');
        const shown = !!frame && frame.dataset.shown === "true" && getComputedStyle(frame).visibility === "visible";
        const p = frame?.querySelector("button")!.getBoundingClientRect();
        const links = [box("not-found-go"), box("not-found-sample")];
        const overlapping = shown ? links.filter((b) => b.bottom > p!.top && b.top < p!.bottom && b.right > p!.left && b.left < p!.right) : [];
        const row = frame?.dataset.mode === "row";
        return {
          shown, row,
          overlap: overlapping.length > 0,
          rowSafe: row && getComputedStyle(document.querySelector("main.page")!).clipPath !== "none" &&
            getComputedStyle(frame!, "::before").display === "none" && overlapping.every(b => {
              const x = (Math.max(b.left, p!.left) + Math.min(b.right, p!.right)) / 2;
              const y = (Math.max(b.top, p!.top) + Math.min(b.bottom, p!.bottom)) / 2;
              return frame!.contains(document.elementFromPoint(x, y));
            }),
          out: [box("not-found-band"), ...links].filter((b) => b.top < 0 || b.bottom > innerHeight + 0.5).length,
        };
      });
      expect(m.shown, "the pill").toBe(!fits);
      if (m.row) expect(m.rowSafe, "row clips the action area at the new page edge").toBe(true);
      else expect(m.overlap, "the floating pill over a link").toBe(false);
      if (fits) expect(m.out, "band and links on screen").toBe(0);
    });
  }
});
