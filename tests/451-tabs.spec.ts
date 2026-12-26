import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 451: when Summary and Everything said don't fit one row, two
// full-width rows (48px+, radius 12, selected white) in a 16px group.
// Stacking follows the real width of the words.

async function seed(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "tabs-1",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Call from 555-0119",
      about: [],
      notes: ["Said hello."],
      fullText: "Hello? Are you there?",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });
}

const CELLS = [
  { name: "320x568", width: 320, height: 568 },
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "768x1024", width: 768, height: 1024 },
] as const;
const STEPS = [0, 2, 4] as const;

for (const c of CELLS) {
  for (const step of STEPS) {
    for (const lang of ["en", "fr", "es"] as const) {
      test(`tabs ${c.name} step ${step} ${lang}: one row or two full rows`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await seed(page);
        await page.goto(`${APP}call?id=tabs-1`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const list = page.getByTestId("call-summary").getByRole("tablist");
        const tabs = list.getByRole("tab");
        await expect(tabs).toHaveCount(2);
        const cell = `tabs ${c.name} step ${step} ${lang}`;
        const m = await list.evaluate((el) => {
          const btns = [...el.querySelectorAll('[role="tab"]')] as HTMLElement[];
          const rs = btns.map((b) => b.getBoundingClientRect());
          return {
            stacked: el.getAttribute("data-stacked"),
            tops: rs.map((r) => Math.round(r.top)),
            heights: rs.map((r) => r.height),
            radii: btns.map((b) => getComputedStyle(b).borderTopLeftRadius),
            groupRadius: getComputedStyle(el as HTMLElement).borderTopLeftRadius,
            selectedBg: getComputedStyle(btns.find((b) => b.getAttribute("aria-selected") === "true")!).backgroundColor,
            uncut: btns.map((b) => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1),
            sideways: document.documentElement.scrollWidth - window.innerWidth,
          };
        });
        expect(m.sideways, `${cell}: no sideways scroll`).toBe(0);
        expect(m.uncut, `${cell}: no tab word cut`).toEqual([true, true]);
        if (m.stacked === "true") {
          expect(Math.abs(m.tops[0] - m.tops[1]), `${cell}: two rows`).toBeGreaterThan(10);
          for (const [i, h] of m.heights.entries()) {
            expect(h, `${cell}: row ${i} at least 48px tall`).toBeGreaterThanOrEqual(48);
          }
          expect(m.radii, `${cell}: tab radius 12`).toEqual(["12px", "12px"]);
          expect(m.groupRadius, `${cell}: group radius 16`).toBe("16px");
          expect(m.selectedBg, `${cell}: selected tab filled white`).toBe("rgb(255, 255, 255)");
        } else {
          expect(Math.abs(m.tops[0] - m.tops[1]), `${cell}: one row as today`).toBeLessThanOrEqual(1);
        }
        // Keyboard: Tab moves between the tabs, Enter switches.
        await tabs.first().focus();
        await page.keyboard.press("Tab");
        await expect(tabs.nth(1)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
        await page.keyboard.press("Shift+Tab");
        await expect(tabs.first()).toBeFocused();
      });
    }
  }
}

test("tabs pictures", async ({ page }) => {
  for (const [w, h, step, name] of [
    [390, 844, 0, "390x844-100"],
    [390, 844, 2, "390x844-150"],
    [390, 844, 4, "390x844-200"],
    [320, 568, 4, "320x568-200"],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await seed(page);
    await page.goto(`${APP}call?id=tabs-1`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: proofPath(`451-tabs/call-${name}.png`), fullPage: true });
  }
});
