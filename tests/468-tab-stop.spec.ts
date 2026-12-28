// Issue 468: the scroll box is a tab stop only while it scrolls. When everything
// fits it is not a stop; when it scrolls there is exactly one stop on it and the
// arrow keys move it.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

test.use({ returningVisitor: false });

type Stop = { label: string; isBox: boolean; repeat: boolean };

// Tabs until the same element comes back, so a page is walked exactly once.
// Elements are marked in the page itself, by identity, not by name. isBox is
// true only when the box itself has focus, not one of its children.
async function tabStops(page: Page, box: string, max = 30): Promise<Stop[]> {
  const stops: Stop[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press("Tab");
    const stop: Stop = await page.evaluate((boxTestid: string) => {
      const w = window as unknown as { __tabSeen?: Element[] };
      w.__tabSeen = w.__tabSeen ?? [];
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return { label: "(page: focus left the controls)", isBox: false, repeat: false };
      if (w.__tabSeen.includes(el)) return { label: "repeat", isBox: false, repeat: true };
      w.__tabSeen.push(el);
      const testid = el.dataset.testid ?? el.tagName.toLowerCase();
      return {
        label: `${el.tagName.toLowerCase()}: ${testid}`,
        isBox: el.matches(`[data-testid="${boxTestid}"]`),
        repeat: false,
      };
    }, box);
    if (stop.repeat) break;
    stops.push(stop);
  }
  return stops;
}

const SCREENS = [
  { name: "welcome", url: `${APP}welcome`, box: "welcome-scroll" },
  { name: "call-not-found", url: `${APP}call?id=nope`, box: "call-not-found-scroll" },
  { name: "problem", url: `${APP}problem?kind=a`, box: "problem-scroll" },
] as const;

const LAYOUT = {
  welcome: "welcome-onboarding",
  "call-not-found": "call-not-found",
  problem: "problem-page",
} as const;

for (const s of SCREENS) {
  test(`${s.name}: fits means no stop on the scroll box`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(s.url);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId(LAYOUT[s.name])).toHaveAttribute("data-bar-fit", "fits");
    await expect(page.getByTestId(s.box)).toBeVisible();
    const stops = await tabStops(page, s.box, 20);
    expect(stops.filter((x) => x.isBox)).toEqual([]);
  });

  test(`${s.name}: one stop on the box at 360x640 200%, and arrows scroll it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(s.url);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId(LAYOUT[s.name])).toHaveAttribute("data-bar-fit", /^(pinned|split)$/);
    await expect(page.getByTestId(s.box)).toBeVisible();
    const stops = await tabStops(page, s.box, 30);
    expect(stops.filter((x) => x.isBox)).toHaveLength(1);
    const box = page.getByTestId(s.box);
    await box.focus();
    const scrollable = await box.evaluate(
      (el) => el.scrollHeight > el.clientHeight + 1,
    );
    expect(scrollable, "the box scrolls at 360x640 200%").toBe(true);
    await expect
      .poll(async () => {
        await page.keyboard.press("ArrowDown");
        return box.evaluate((el) => el.scrollTop);
      })
      .toBeGreaterThan(0);
  });

  test(`${s.name}: held focus survives the resize, then the box is no stop`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(s.url);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId(LAYOUT[s.name])).toHaveAttribute("data-bar-fit", /^(pinned|split)$/);
    const box = page.getByTestId(s.box);
    await box.focus();
    await expect(box).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    // The fit hook writes data-bar-fit on the screen root; wait until it has caught up.
    await expect(page.getByTestId(LAYOUT[s.name])).toHaveAttribute("data-bar-fit", /^(fits|unpinned)$/);
    // Fits now, but focus never left the box, so it kept its tabIndex.
    await expect(box).toBeFocused();
    const stops = await tabStops(page, s.box, 30);
    // Tab moved on and the blur dropped the held tabIndex: no return visit.
    expect(stops.filter((x) => x.isBox)).toHaveLength(0);
  });
}

const UNPINNED = [
  { name: "welcome", url: `${APP}welcome`, box: "welcome-scroll", width: 844, height: 390 },
  { name: "call-not-found", url: `${APP}call?id=nope`, box: "call-not-found-scroll", width: 320, height: 568 },
  { name: "problem", url: `${APP}problem?kind=a`, box: "problem-scroll", width: 844, height: 390 },
] as const;

for (const s of UNPINNED) {
  test(`${s.name}: unpinned means the page scrolls, so no stop on the box`, async ({ page }) => {
    await page.setViewportSize({ width: s.width, height: s.height });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(s.url);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    // Precondition: this size really does un-pin this screen.
    await expect(page.getByTestId(LAYOUT[s.name])).toHaveAttribute("data-bar-fit", "unpinned");
    const stops = await tabStops(page, s.box, 30);
    expect(stops.filter((x) => x.isBox)).toHaveLength(0);
  });
}
