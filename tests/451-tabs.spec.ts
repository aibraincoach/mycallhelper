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
      checked: true, summaryFailed: false,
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
  { name: "1366x768", width: 1366, height: 768 },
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
        const list = page.getByTestId("call-summary").locator('[role="group"]:has([data-call-action="saved-summary-tab"])');
        if (c.width >= 1024) { await expect(list).toHaveCount(0); return; }
        const tabs = list.getByRole("button");
        await expect(tabs).toHaveCount(2);
        const cell = `tabs ${c.name} step ${step} ${lang}`;
        const m = await list.evaluate((el) => {
          const btns = [...el.querySelectorAll('[data-call-action^="saved-"]')] as HTMLElement[];
          const rs = btns.map((b) => b.getBoundingClientRect());
          return {
            stacked: el.getAttribute("data-stacked"),
            tops: rs.map((r) => Math.round(r.top)),
            heights: rs.map((r) => r.height),
            radii: btns.map((b) => getComputedStyle(b).borderTopLeftRadius),
            groupRadius: getComputedStyle(el as HTMLElement).borderTopLeftRadius,
            selectedBg: getComputedStyle(btns.find((b) => b.getAttribute("aria-pressed") === "true")!).backgroundColor,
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
          expect(m.groupRadius, `${cell}: group control radius`).toBe("12px");
          expect(m.selectedBg, `${cell}: selected tab filled ink`).toBe("rgb(28, 27, 24)");
        } else {
          expect(Math.abs(m.tops[0] - m.tops[1]), `${cell}: one row as today`).toBeLessThanOrEqual(1);
        }
        // Keyboard: Tab moves between the tabs, Enter switches.
        await tabs.first().focus();
        await page.keyboard.press("Tab");
        await expect(tabs.nth(1)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(tabs.nth(1)).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Shift+Tab");
        await expect(tabs.first()).toBeFocused();
      });
    }
  }
}

// Issue 454: the measure runs when the tabs appear and goes back to one row.
// (a) Named cells: 390x844 at 100% en is one row, 320x568 at 200% en is stacked.
test("tabs 390x844 100% en is one row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seed(page);
  await page.goto(`${APP}call?id=tabs-1`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const list = page.getByTestId("call-summary").locator('[role="group"]:has([data-call-action="saved-summary-tab"])');
  await expect(list).toHaveAttribute("data-stacked", "false");
  const tops = await list.getByRole("button").evaluateAll((btns) =>
    btns.map((b) => Math.round(b.getBoundingClientRect().top)),
  );
  expect(Math.abs(tops[0] - tops[1]), "one row as today").toBeLessThanOrEqual(1);
});

test("tabs 320x568 200% en is stacked", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seed(page);
  await page.goto(`${APP}call?id=tabs-1`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const list = page.getByTestId("call-summary").locator('[role="group"]:has([data-call-action="saved-summary-tab"])');
  await expect(list).toHaveAttribute("data-stacked", "true");
  const m = await list.evaluate((el) => {
    const btns = [...el.querySelectorAll('[data-call-action^="saved-"]')] as HTMLElement[];
    const rs = btns.map((b) => b.getBoundingClientRect());
    return { tops: rs.map((r) => Math.round(r.top)), heights: rs.map((r) => r.height) };
  });
  expect(Math.abs(m.tops[0] - m.tops[1]), "two rows").toBeGreaterThan(10);
  for (const [i, h] of m.heights.entries()) {
    expect(h, `row ${i} at least 48px tall`).toBeGreaterThanOrEqual(48);
  }
});

// (b) One page, no reload: 200% stacked -> 100% one row -> 200% stacked.
test("tabs unstack on the same page when the text gets smaller", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seed(page);
  await page.goto(`${APP}call?id=tabs-1`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const list = page.getByTestId("call-summary").locator('[role="group"]:has([data-call-action="saved-summary-tab"])');
  await expect(list).toHaveAttribute("data-stacked", "true");
  await page.evaluate(() => {
    document.documentElement.dataset.textStep = "0";
  });
  await expect(list).toHaveAttribute("data-stacked", "false");
  await page.evaluate(() => {
    document.documentElement.dataset.textStep = "4";
  });
  await expect(list).toHaveAttribute("data-stacked", "true");
});

// (c) 390x844 at 200% stacked, then 1366x768 on the same page: one row.
test("tabs unstack on the same page when the window gets wider", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seed(page);
  await page.goto(`${APP}call?id=tabs-1`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const list = page.getByTestId("call-summary").locator('[role="group"]:has([data-call-action="saved-summary-tab"])');
  await expect(list).toHaveAttribute("data-stacked", "true");
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(list).toHaveCount(0);
});

// Issue 454 follow-up: the group's own padding counts, so near the switch the
// tabs never wrap inside the pill. At 100% en, narrow 1px at a time over the
// last 20px: every width is one row XOR stacked.
test("tabs switch cleanly with no wrapped pill", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seed(page);
  const settle = () =>
    page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const read = () =>
    page.getByTestId("call-summary").locator('[role="group"]:has([data-call-action="saved-summary-tab"])').evaluate((el) => {
      const btns = [...el.querySelectorAll('[data-call-action^="saved-"]')] as HTMLElement[];
      const tops = btns.map((b) => Math.round(b.getBoundingClientRect().top));
      return { stacked: el.getAttribute("data-stacked"), oneRow: Math.abs(tops[0] - tops[1]) <= 1 };
    });
  // Find the switch coarsely from a width that fits one row.
  await page.setViewportSize({ width: 500, height: 800 });
  await page.goto(`${APP}call?id=tabs-1`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  let w = 500;
  for (let i = 0; i < 25; i++) {
    await page.setViewportSize({ width: w, height: 800 });
    await settle();
    if ((await read()).stacked === "true") break;
    w -= 10;
  }
  expect(w, "a switch width exists above 260px").toBeGreaterThan(260);
  for (let x = w + 20; x >= w - 2; x--) {
    await page.setViewportSize({ width: x, height: 800 });
    await settle();
    const m = await read();
    expect(
      (m.stacked === "false") === m.oneRow,
      `width ${x}: one row XOR stacked (stacked=${m.stacked} oneRow=${m.oneRow})`,
    ).toBe(true);
  }
});

// (d) High contrast stacked: the selected tab matches one row today.
test("tabs high contrast stacked matches one row", async ({ page }) => {
  const pair = async () => {
    const list = page.getByTestId("call-summary").locator('[role="group"]:has([data-call-action="saved-summary-tab"])');
    return list.evaluate((el) => {
      const btns = [...el.querySelectorAll('[data-call-action^="saved-"]')] as HTMLElement[];
      const sel = btns.find((b) => b.getAttribute("aria-pressed") === "true")!;
      const unsel = btns.find((b) => b.getAttribute("aria-pressed") === "false")!;
      const props = (b: HTMLElement) => {
        const cs = getComputedStyle(b);
        return [cs.backgroundColor, cs.color, cs.fontWeight, cs.borderTopWidth, cs.boxShadow].join("|");
      };
      return { stacked: el.getAttribute("data-stacked"), sel: props(sel), unsel: props(unsel) };
    });
  };
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await seed(page);
  await page.goto(`${APP}call?id=tabs-1`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const stackedPair = await pair();
  expect(stackedPair.stacked, "stacked at 320x568 200%").toBe("true");
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "high" });
  await page.goto(`${APP}call?id=tabs-1`);
  await waitForHydration(page);
  const rowPair = await pair();
  expect(rowPair.stacked, "one row at 390x844 100%").toBe("false");
  expect(stackedPair.sel, "selected differs from unselected when stacked").not.toBe(stackedPair.unsel);
  expect(stackedPair.sel, "stacked selected matches one row").toBe(rowPair.sel);
  expect(stackedPair.unsel, "stacked unselected matches one row").toBe(rowPair.unsel);
});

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
