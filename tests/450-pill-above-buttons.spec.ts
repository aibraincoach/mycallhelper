import { expect, test, type Page } from "@playwright/test";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Designer, Dec 26 (PR 450): where a button is cut by the screen's edge, the fade stops at its top
// edge and the pill sits 12px above it, never over a button. It waits only where there is less than
// 56px to the button before.

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1366, height: 768 },
  { width: 844, height: 390 },
];

type Look = { y: number; place: string | null; shown: boolean; gap: number | null; faults: string[] };

/** What the screen shows at each scroll position, checked against the rule from the real boxes. */
async function look(page: Page, by: number | null): Promise<Look[]> {
  return page.evaluate(async (by) => {
    const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    const read = () => {
      const vh = window.innerHeight;
      const faults: string[] = [];
      const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      const links = ["not-found-go", "not-found-sample"].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect());
      const more = document.querySelector('[data-testid="not-found-band"]')!.lastElementChild!.getBoundingClientRect().bottom > vh + 1;
      const place = frame?.dataset.place ?? null;
      const shown = !!frame && frame.dataset.shown === "true" && getComputedStyle(frame).visibility === "visible";
      const cut = links.findIndex((b) => b.top < vh && b.bottom > vh + 1);
      const room = cut < 0 ? Infinity : links[cut].top - Math.max(links[cut - 1]?.bottom ?? 0, parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
      if (more && room >= 56 && !shown) faults.push("more below, but no pill");
      let gap: number | null = null;
      if (frame && shown) {
        const p = frame.querySelector("button")!.getBoundingClientRect();
        const end = frame.getBoundingClientRect().bottom;
        const start = end - parseFloat(getComputedStyle(frame, "::before").height);
        for (const [i, b] of links.entries()) {
          if (b.right > p.left && b.left < p.right && b.bottom > p.top && b.top < p.bottom) faults.push(`pill over button ${i}`);
          if (b.bottom > start + 1 && b.top < end - 1) faults.push(`fade over button ${i}`);
        }
        if (Math.abs((p.left + p.right) / 2 - document.documentElement.clientWidth / 2) > 1) faults.push("pill not centred");
        if (p.bottom > vh) faults.push("pill past the edge");
        if (cut >= 0) {
          gap = Math.round(links[cut].top - p.bottom);
          if (Math.abs(gap - 12) > 1) faults.push(`pill ${gap}px above the cut button`);
        }
      }
      return { y: Math.round(window.scrollY), place, shown, gap, faults };
    };
    await document.fonts.ready;
    await frames();
    const out = [read()];
    if (by === null) return out;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    // Down to the end and back up.
    for (const to of [...Array(Math.ceil(max / by)).keys()].map((i) => Math.min(max, (i + 1) * by)).flatMap((y, _i, all) => (y === max ? [y, ...all.slice(0, -1).reverse(), 0] : [y]))) {
      window.scrollTo(0, to);
      await frames();
      out.push(read());
    }
    return out;
  }, by);
}

for (const size of SIZES) {
  test(`404 pill ${size.width}x${size.height} 200%: above a cut button, steady while scrolling`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const lang of ["en", "fr", "es"] as const) {
      const cell = `${size.width}x${size.height} ${lang}`;
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await page.goto(`${APP}missing-page`);
      await waitForHydration(page);
      // The one first view that already shows every word and button: English at 430x932.
      const pill = page.getByTestId("more-below");
      const whole = size.width === 430 && lang === "en";
      await expect(pill, `${cell}: first view says there is more`).toBeVisible({ visible: !whole });
      const seen = await look(page, 9);
      expect(seen.filter((s) => s.faults.length), cell).toEqual([]);
      // Each button makes it change sides at most once on the way down and once on the way up.
      const changes = seen.slice(1).filter((s, i) => s.place !== seen[i].place).length;
      expect(changes, `${cell}: ${seen.map((s) => `${s.y}:${s.place}`).join(" ")}`).toBeLessThanOrEqual(8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);

      // The text grows on the page, without a reload: the same first view.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        document.documentElement.dataset.textStep = "0";
      });
      await look(page, null);
      await page.evaluate(() => (document.documentElement.dataset.textStep = "4"));
      await expect(pill, `${cell}: after a text change`).toBeVisible({ visible: !whole });
      const [again] = await look(page, null);
      expect(again, `${cell}: after a text change`).toEqual(seen[0]);
    }
  });
}

test("404 pill: pressing it walks down to the end without skipping a line", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await page.goto(`${APP}missing-page`);
  await waitForHydration(page);
  const pill = page.getByTestId("more-below").getByRole("button", { includeHidden: true });
  for (let i = 0; i < 12 && (await page.getByTestId("more-below").getAttribute("data-shown")) === "true"; i += 1) {
    const [now] = await look(page, null);
    expect(now.faults).toEqual([]);
    expect(now.shown, `press ${i}: the pill is there to press`).toBe(true);
    const top = (await pill.boundingBox())!.y;
    const from = await page.evaluate(() => window.scrollY);
    await pill.click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(from);
    const to = await page.evaluate(async () => {
      let last = -1;
      while (last !== window.scrollY) {
        last = window.scrollY;
        await new Promise((r) => setTimeout(r, 120));
      }
      return last;
    });
    expect(to - from, `press ${i}: no words skipped`).toBeLessThan(Math.max(65, top));
  }
  await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown", "false");
});
