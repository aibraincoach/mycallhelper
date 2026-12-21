import { expect, test } from "./fixtures";
import { APP, midWordBreaks, seedSettings, waitForHydration } from "./helpers";

// Issue 282 item 9: at 175-200% the microphone step's privacy box keeps only the two short
// lines plus a 16px underlined "More about privacy" link to Help -> "Is it recorded?", and the
// Allow button sits below the box, not pinned, so it never covers the box.

test.describe("allow microphone at 175-200%", () => {
  test("100%: four privacy lines, no Help link, the button stays pinned on phones", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    const box = page.getByTestId("allow-privacy-note");
    await expect(box.locator("li").filter({ hasText: "I only listen while this page is open." })).toBeVisible();
    await expect(box.locator("li").filter({ hasText: "What I hear is sent over the internet" })).toBeVisible();
    await expect(page.getByTestId("mic-more-privacy")).toBeHidden();
    const pos = await page
      .getByTestId("allow-continue")
      .evaluate((el) => getComputedStyle(el.parentElement!).position);
    expect(pos).toBe("fixed");
  });

  for (const vp of [
    { width: 390, height: 844 },
    { width: 360, height: 780 },
    { width: 320, height: 568 },
  ])
    for (const step of [3, 4] as const) {
      const pct = step === 3 ? 175 : 200;
      test(`${vp.width}x${vp.height} ${pct}%: short privacy box + Help link, button below it, no overlap`, async ({ page }) => {
        await page.setViewportSize(vp);
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(`${APP}allow-microphone`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(() => {
          const box = document.querySelector('[data-testid="allow-privacy-note"]')!;
          const items = [...box.querySelectorAll("li")].filter((li) => getComputedStyle(li).display !== "none");
          const link = document.querySelector<HTMLAnchorElement>('[data-testid="mic-more-privacy"]')!;
          const btn = document.querySelector('[data-testid="allow-continue"]')!;
          const bar = btn.parentElement!;
          const br = box.getBoundingClientRect();
          const lr = link.getBoundingClientRect();
          const tr = btn.getBoundingClientRect();
          const brBar = bar.getBoundingClientRect();
          const lcs = getComputedStyle(link);
          return {
            visible: items.map((li) => (li.textContent ?? "").trim()),
            link: {
              text: link.textContent?.trim(),
              href: link.getAttribute("href"),
              fontSize: parseFloat(lcs.fontSize),
              decoration: lcs.textDecorationLine,
              h: lr.height,
              w: lr.width,
            },
            boxBottom: br.bottom,
            barTop: brBar.top,
            btnTop: tr.top,
            btnBottom: tr.bottom,
            barPosition: getComputedStyle(bar).position,
            overlap: tr.top < br.bottom - 0.5 && tr.bottom > br.top + 0.5 && tr.left < br.right && tr.right > br.left,
            scrollX: document.documentElement.scrollWidth - window.innerWidth,
            scrollH: document.documentElement.scrollHeight - window.innerHeight,
          };
        });
        expect(m.visible).toEqual([
          "I don't keep the recording.",
          "Notes stay on this phone.",
          "More about privacy",
        ]);
        expect(m.link.text).toBe("More about privacy");
        expect(m.link.href).toBe("/mycallhelper/help#recorded");
        expect(m.link.fontSize).toBeCloseTo(16, 0);
        expect(m.link.decoration ?? m.link.decoration).toContain("underline");
        expect(m.link.h).toBeGreaterThanOrEqual(44);
        expect(m.link.w).toBeGreaterThanOrEqual(44);
        expect(m.barPosition, "the button is not pinned at 175%+").toBe("static");
        expect(m.overlap, "the button does not cover the privacy box").toBe(false);
        expect(m.barTop, "the button sits below the box").toBeGreaterThanOrEqual(m.boxBottom - 0.5);
        expect(m.btnTop).toBeGreaterThanOrEqual(m.boxBottom - 0.5);
        expect(m.scrollX, "no sideways scroll").toBe(0);
        expect(await midWordBreaks(page), "no mid-word breaks").toEqual([]);
      });
    }
});
