// Issue 468: the scroll box is a tab stop only while it scrolls. When everything
// fits it is not a stop; when it scrolls there is exactly one stop on it and the
// arrow keys move it. Code and tests, no runs yet.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

test.use({ returningVisitor: false });

async function tabStops(page: Page, count: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press("Tab");
    seen.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return "(page: focus left the controls)";
        const testid =
          el.closest<HTMLElement>("[data-testid]")?.dataset.testid ?? el.tagName.toLowerCase();
        return `${el.tagName.toLowerCase()}: ${testid}`;
      }),
    );
  }
  return seen;
}

const SCREENS = [
  { name: "welcome", url: `${APP}welcome`, box: "welcome-scroll" },
  { name: "call-not-found", url: `${APP}call?id=nope`, box: "call-not-found-scroll" },
  { name: "problem", url: `${APP}problem?kind=a`, box: "problem-scroll" },
] as const;

for (const s of SCREENS) {
  test(`${s.name}: fits means no stop on the scroll box`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(s.url);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const stops = await tabStops(page, 10);
    expect(stops.filter((x) => x.endsWith(`: ${s.box}`))).toEqual([]);
  });

  test(`${s.name}: one stop on the box at 360x640 200%, and arrows scroll it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(s.url);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const stops = await tabStops(page, 12);
    expect(stops.filter((x) => x.endsWith(`: ${s.box}`))).toHaveLength(1);
    const box = page.getByTestId(s.box);
    await box.focus();
    const scrollable = await box.evaluate(
      (el) => el.scrollHeight > el.clientHeight + 1,
    );
    expect(scrollable, "the box scrolls at 360x640 200%").toBe(true);
    const before = await box.evaluate((el) => el.scrollTop);
    await page.keyboard.press("ArrowDown");
    const after = await box.evaluate((el) => el.scrollTop);
    expect(after, "ArrowDown moves the box").toBeGreaterThan(before);
  });
}
