import { expect, test } from "./fixtures";
import { APP, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 282 item 8: the 404 keeps the full top bar, puts "I can't find this page." in Literata
// 400 56px (36px phones) 120px from the top with the 18px line 12px below and the black pill
// 24px under the line, and the olive band below the fold; 404 is the one page allowed to scroll.

test.describe("404 band", () => {
  test.use({ allowedConsoleErrors: [/404/] });

  test("phone 390x844: full top bar, 36px title at 120px, pill 24px below, band below the fold", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}missing-page`);
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
    await expect(page.getByTestId("top-bar-my-calls")).toHaveText("My calls");
    const m = await page.evaluate(() => {
      const title = document.querySelector('[data-testid="not-found"] h1')!;
      const line = document.querySelector('[data-testid="not-found"] p')!;
      const pill = document.querySelector('[data-testid="not-found"] a')!;
      const band = document.querySelector('[data-testid="not-found-band"]')!;
      const card = band.firstElementChild as HTMLElement;
      const bandTitle = card.querySelector("p")!;
      const bandPill = card.querySelector("a")!;
      const tcs = getComputedStyle(title);
      const bcs = getComputedStyle(band);
      const ccs = getComputedStyle(card);
      const pcs = getComputedStyle(bandPill);
      return {
        title: {
          family: tcs.fontFamily.toLowerCase(),
          weight: tcs.fontWeight,
          size: parseFloat(tcs.fontSize),
          top: title.getBoundingClientRect().top,
        },
        line: {
          gap: line.getBoundingClientRect().top - title.getBoundingClientRect().bottom,
          size: parseFloat(getComputedStyle(line).fontSize),
          text: line.textContent?.trim(),
        },
        pill: {
          gap: pill.getBoundingClientRect().top - line.getBoundingClientRect().bottom,
          bg: getComputedStyle(pill).backgroundColor,
          radius: getComputedStyle(pill).borderTopLeftRadius,
        },
        band: {
          bg: bcs.backgroundColor,
          radius: bcs.borderTopLeftRadius,
          margin: bcs.margin,
          top: band.getBoundingClientRect().top,
        },
        card: { bg: ccs.backgroundColor, radius: ccs.borderTopLeftRadius, padding: ccs.padding },
        bandTitle: {
          family: getComputedStyle(bandTitle).fontFamily.toLowerCase(),
          size: parseFloat(getComputedStyle(bandTitle).fontSize),
          text: bandTitle.textContent?.trim(),
        },
        bandPill: {
          bg: pcs.backgroundColor,
          radius: pcs.borderTopLeftRadius,
          text: bandPill.textContent?.trim(),
          href: bandPill.getAttribute("href"),
        },
        innerH: window.innerHeight,
        scrollH: document.documentElement.scrollHeight,
      };
    });
    expect(m.title.family).toContain("literata");
    expect(m.title.weight).toBe("400");
    expect(m.title.size).toBeCloseTo(36, 0);
    expect(m.title.top).toBeCloseTo(120, 0);
    expect(m.line.gap).toBeCloseTo(12, 0);
    expect(m.line.text).toBe("This page isn't here. The link may be old or typed wrong.");
    expect(m.line.size).toBeCloseTo(18, 0);
    expect(m.pill.gap).toBeCloseTo(24, 0);
    expect(m.pill.bg).toBe("rgb(70, 82, 26)");
    expect(m.pill.radius).toBe("999px");
    expect(m.band.bg).toBe("rgb(201, 214, 91)");
    expect(m.band.radius).toBe("24px");
    expect(m.band.margin).toBe("64px 16px");
    expect(m.band.top, "band starts below the fold").toBeGreaterThan(m.innerH);
    expect(m.scrollH, "the page scrolls to the band").toBeGreaterThan(m.innerH);
    expect(m.card.bg).toBe("rgb(255, 255, 255)");
    expect(m.card.radius).toBe("16px");
    expect(m.card.padding).toBe("24px");
    expect(m.bandTitle.family).toContain("literata");
    expect(m.bandTitle.size).toBeCloseTo(40, 0);
    expect(m.bandTitle.text).toBe("Hear how it works in one minute.");
    expect(m.bandPill.bg).toBe("rgb(70, 82, 26)");
    expect(m.bandPill.radius).toBe("999px");
    expect(m.bandPill.text).toBe("Try a sample call");
    expect(m.bandPill.href).toBe("/demo");
  });

  test("430x932 headline stops growing at 48px", async ({ page }) => {
    const sizes: number[] = [];
    const band: number[] = [];
    for (const step of [0, 1, 2, 3, 4] as const) {
      await page.setViewportSize({ width: 430, height: 932 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(`${APP}missing-page`);
      await waitForHydration(page);
      sizes.push(await page.getByTestId("not-found").getByRole("heading", { level: 1 }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize)));
      band.push(await page.getByTestId("not-found-band-title").evaluate((el) => parseFloat(getComputedStyle(el).fontSize)));
    }
    expect(sizes.map((s) => Math.round(s))).toEqual([36, 45, 48, 48, 48]);
    expect(band.map((s) => Math.round(s))).toEqual([40, 48, 48, 48, 48]);
    for (let i = 1; i < sizes.length; i++) {
      expect(sizes[i], `step ${i} never smaller than step ${i - 1}`).toBeGreaterThanOrEqual(sizes[i - 1]);
      expect(band[i], `band step ${i} never smaller than step ${i - 1}`).toBeGreaterThanOrEqual(band[i - 1]);
    }
  });

  test("laptop 1280x800: 56px title, band margin 64px 40px", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${APP}missing-page`);
    await waitForHydration(page);
    const m = await page.evaluate(() => {
      const title = document.querySelector('[data-testid="not-found"] h1')!;
      const band = document.querySelector('[data-testid="not-found-band"]')!;
      return {
        size: parseFloat(getComputedStyle(title).fontSize),
        top: title.getBoundingClientRect().top,
        bandW: band.getBoundingClientRect().width,
        bandTop: band.getBoundingClientRect().top,
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.size).toBeCloseTo(56, 0);
    expect(m.top).toBeCloseTo(120, 0);
    expect(m.bandW).toBeCloseTo(m.innerW - 80, 0);
    expect(m.bandTop).toBeGreaterThan(m.innerH);
    expect(m.scrollX).toBe(0);
  });

  test("320x568 200%: scrolls down without sideways scroll or mid-word breaks", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(`${APP}missing-page`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const m = await page.evaluate(() => ({
      scrollX: document.documentElement.scrollWidth - window.innerWidth,
      scrollH: document.documentElement.scrollHeight - window.innerHeight,
      band: document.querySelector('[data-testid="not-found-band"]')!.getBoundingClientRect().top,
    }));
    expect(m.scrollX).toBe(0);
    expect(m.scrollH).toBeGreaterThan(0);
    expect(m.band).toBeGreaterThan(568);
    expect(await midWordBreaks(page)).toEqual([]);
  });

  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "390x844", width: 390, height: 844 },
  ] as const) {
    for (const lang of ["en", "fr", "es"] as const) {
      test(`404 ${c.name} 200% ${lang}: 16px clear at both sides, no sideways scroll`, async ({ page }) => {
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
        expect(m.left, `${cell}: 16px clear on the left`).toBeGreaterThanOrEqual(16);
        expect(m.right, `${cell}: 16px clear on the right`).toBeLessThanOrEqual(c.width - 16);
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
});
