import { waitForWarningScrollHold } from "./helpers";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, sampleReply, SARAH, say } from "./listening-script";
import { installFakeCall, openRealListening, routeFakeCall, hear } from "./73-real-path";

// V5 Text size: focus and dismissal, shared type and sheet edge tokens,
// bottom sheet under 700px and centred 480px panel above, shared Help scrim,
// 56px buttons and 16px row clearance; More below while needed. Fake providers only.

async function openDisplay(
  page: Page,
  width: number,
  height: number,
  textStep = 0,
  contrast: "normal" | "high" = "normal",
  url = MY_CALLS,
) {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep, contrast });
  await page.goto(url);
  await waitForHydration(page);
  await page.getByTestId("text-size-trigger").click();
  const sheet = page.getByTestId("readability-controls");
  await expect(sheet).toHaveAttribute("data-open", "true");
  return sheet;
}

/** Full sheet: Language row shows under a ?lang= preview, as on the designer board. */
const FULL_SHEET = `${MY_CALLS}?lang=fr`;

function rgba(color: string): { r: number; g: number; b: number; a: number } {
  const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
  if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
  const srgb = color.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/);
  if (srgb) {
    return {
      r: Number(srgb[1]) * 255,
      g: Number(srgb[2]) * 255,
      b: Number(srgb[3]) * 255,
      a: srgb[4] === undefined ? 1 : Number(srgb[4]),
    };
  }
  throw new Error(`unparsed colour ${color}`);
}

test("opening Display moves focus into the sheet", async ({ page }) => {
  const sheet = await openDisplay(page, 390, 844);
  const inside = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="readability-controls"]'));
  expect(inside, "focus is inside the sheet, not left on Aa").toBe(true);
  await expect(sheet).toHaveAttribute("data-open", "true");
});

test("a scrim press closes Display and returns focus to Aa", async ({ page }) => {
  await openDisplay(page, 390, 844);
  const trigger = page.getByTestId("text-size-trigger");
  await page.getByTestId("display-backdrop").click({ position: { x: 10, y: 10 } });
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "false");
  await expect(trigger).toBeFocused();
});

test("Tab into the sheet then a scrim press still returns focus to Aa", async ({ page }) => {
  await openDisplay(page, 390, 844);
  await page.keyboard.press("Tab");
  const inside = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="readability-controls"]'));
  expect(inside).toBe(true);
  await page.getByTestId("display-backdrop").click({ position: { x: 8, y: 8 } });
  await expect(page.getByTestId("text-size-trigger")).toBeFocused();
});

test("at 600px wide the sheet is a bottom sheet, not a centred panel", async ({ page }) => {
  await openDisplay(page, 600, 800);
  const m = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const r = el.getBoundingClientRect();
    return {
      width: Math.round(r.width),
      bottom: Math.round(r.bottom),
      left: Math.round(r.left),
      centreX: Math.abs(r.left + r.width / 2 - window.innerWidth / 2),
      centreY: Math.abs(r.top + r.height / 2 - window.innerHeight / 2),
      radius: getComputedStyle(el).borderTopLeftRadius,
    };
  });
  expect(m.width).toBe(600);
  expect(m.left).toBe(0);
  expect(m.bottom).toBeGreaterThanOrEqual(799);
  expect(m.radius).toBe("16px");
  expect(m.centreY, "not a centred panel").toBeGreaterThan(40);
});

test("row labels use V5 Body and the size status uses Small", async ({ page }) => {
  for (const step of [0, 4] as const) {
    await openDisplay(page, 390, 844, step);
    const m = await page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
      const scale = Number(getComputedStyle(document.documentElement).getPropertyValue("--text-scale"));
      const label = sheet.querySelector<HTMLElement>('[data-testid="display-row"] > span')!;
      const hint = sheet.querySelector<HTMLElement>("[data-testid='text-size-value']")!;
      return {
        scale,
        labelPx: parseFloat(getComputedStyle(label).fontSize),
        hintPx: parseFloat(getComputedStyle(hint).fontSize),
      };
    });
    expect(m.labelPx).toBeCloseTo(20 * m.scale, 1);
    expect(m.hintPx).toBeGreaterThanOrEqual(17);
    expect(m.hintPx).toBeCloseTo(17 * m.scale, 1);
  }
});

async function pillOverlap(page: Page) {
  return page.evaluate(() => {
    const sheetEl = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const wrap = sheetEl.querySelector<HTMLElement>('[data-testid="more-below"]');
    const pillEl = wrap?.querySelector("button");
    if (!pillEl || getComputedStyle(wrap!).visibility === "hidden") return { hits: [] as string[] };
    const pr = pillEl.getBoundingClientRect();
    const scroll = sheetEl.querySelector<HTMLElement>('[data-testid="display-scroll"]')!;
    const clip = scroll.getBoundingClientRect();
    const row = wrap?.dataset.mode === "row";
    const hit = (el: Element) => {
      const r = el.getBoundingClientRect();
      const top = row && scroll.contains(el) ? Math.max(r.top, clip.top) : r.top;
      const bottom = row && scroll.contains(el) ? Math.min(r.bottom, clip.bottom) : r.bottom;
      return r.width > 2 && bottom > top && bottom > pr.top + 1 && top < pr.bottom - 1 && r.right > pr.left + 1 && r.left < pr.right - 1;
    };
    const names: string[] = [];
    for (const el of sheetEl.querySelectorAll("button, select")) {
      if (wrap?.contains(el)) continue;
      if (hit(el)) names.push((el.getAttribute("aria-label") || el.textContent || el.tagName).trim());
    }
    if (row && (clip.bottom > pr.top + 1 || getComputedStyle(wrap!, "::before").display !== "none")) names.push("row does not form the visible scroll boundary");
    return { hits: names };
  });
}

async function expectMoreBelowRule(page: Page) {
  const sheet = page.getByTestId("readability-controls");
  const taller = await page.getByTestId("display-scroll").evaluate((el) => ({
    taller: el.scrollHeight > el.clientHeight + 1,
    client: el.clientHeight,
    scroll: el.scrollHeight,
  }));
  const pill = sheet.locator('[data-testid="more-below"][data-shown="true"] button');
  if (!taller.taller) {
    await expect(pill, `where everything fits, no pill (scroller ${taller.client}/${taller.scroll})`).toHaveCount(0);
    return;
  }
  await expect(pill, "More below shows while the end is below").toBeVisible();
  await expect(pill).toContainText("↓");
  const overlap = await pillOverlap(page);
  expect(overlap.hits, "the pill does not sit over the close button or a row control").toEqual([]);
  await page.getByTestId("display-scroll").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(sheet.locator('[data-testid="more-below"][data-shown="true"]')).toHaveCount(0);
}

test("high contrast phone sheet: V5 black edge and clearance above the sheet", async ({ page }) => {
  await openDisplay(page, 320, 568, 4, "high", FULL_SHEET);
  const m = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const scroller = document.querySelector<HTMLElement>('[data-testid="display-scroll"]');
    const lang = document.querySelector<HTMLElement>('[data-testid="language-row"]');
    const langBox = lang?.getBoundingClientRect();
    return {
      topBorder: parseFloat(cs.borderTopWidth),
      topColor: cs.borderTopColor,
      height: r.height,
      maxH: window.innerHeight - 16,
      bg: cs.backgroundColor,
      color: cs.color,
      scrollerOverflow: scroller ? getComputedStyle(scroller).overflowY : "",
      langInSheet: !!langBox && langBox.bottom <= r.bottom + 1 && langBox.top >= r.top - 1,
      sheetScrolls: !!scroller && scroller.scrollHeight > scroller.clientHeight + 1,
    };
  });
  expect(m.topBorder).toBe(1);
  expect(m.topColor).toBe("rgb(0, 0, 0)");
  expect(m.height).toBeLessThanOrEqual(m.maxH + 1);
  expect(m.bg).toBe("rgb(255, 255, 255)");
  expect(m.color).toBe("rgb(0, 0, 0)");
  expect(m.scrollerOverflow).toMatch(/auto|scroll/);
  if (!m.sheetScrolls) {
    expect(m.langInSheet, "Language row stays inside the sheet").toBe(true);
  }
  await expectMoreBelowRule(page);
  await page.getByTestId("language-row").scrollIntoViewIfNeeded();
  const langReached = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const lang = document.querySelector<HTMLElement>('[data-testid="language-row"]')!;
    const r = el.getBoundingClientRect();
    const langBox = lang.getBoundingClientRect();
    return langBox.bottom <= r.bottom + 1 && langBox.top >= r.top - 1;
  });
  expect(langReached, "Language row can be brought inside the sheet").toBe(true);
});

for (const cell of [
  { w: 320, h: 568 },
  { w: 390, h: 844 },
] as const) {
  test(`Display at ${cell.w}x${cell.h} 200% shows More below only while the sheet scrolls`, async ({ page }) => {
    await openDisplay(page, cell.w, cell.h, 4, "normal", FULL_SHEET);
    await expect(page.getByTestId("language-row")).toBeVisible();
    await expectMoreBelowRule(page);
  });
}

test("Help sheet scrim equals Display sheet scrim in both contrasts", async ({ page }) => {
  for (const contrast of ["normal", "high"] as const) {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    const displayBg = await page.getByTestId("display-backdrop").evaluate(el => ({ color: getComputedStyle(el).backgroundColor, opacity: Number(getComputedStyle(el).opacity) }));
    await page.keyboard.press("Escape");

    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
    await expect(page.getByTestId("status-quiet")).toBeVisible();
    await page.getByTestId("quiet-more-help").click();
    const helpBg = await page.getByTestId("help-backdrop").evaluate(el => ({ color: getComputedStyle(el).backgroundColor, opacity: Number(getComputedStyle(el).opacity) }));
    expect(helpBg, `${contrast}: Help and Text size share one scrim`).toEqual(displayBg);

    const c = rgba(displayBg.color);
    if (contrast === "normal") {
      expect(c.r).toBeCloseTo(28, 0);
      expect(c.g).toBeCloseTo(27, 0);
      expect(c.b).toBeCloseTo(24, 0);
    } else {
      expect(c.r).toBeCloseTo(0, 0);
      expect(c.g).toBeCloseTo(0, 0);
      expect(c.b).toBeCloseTo(0, 0);
    }
    expect(c.a * displayBg.opacity).toBeCloseTo(0.5, 2);
  }
});

test("under reduced motion the sheet still takes focus and a scrim press returns it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDisplay(page, 390, 844);
  const inside = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="readability-controls"]'));
  expect(inside).toBe(true);
  await page.getByTestId("display-backdrop").click({ position: { x: 10, y: 10 } });
  await expect(page.getByTestId("text-size-trigger")).toBeFocused();
});

/** Words' own boxes in a Display row, not the row or the controls. */
async function rowWordGaps(page: Page) {
  return page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const rows = [...sheet.querySelectorAll<HTMLElement>('[data-testid="display-row"], [data-testid="language-row"]')];
    return rows.map((row) => {
      const box = row.getBoundingClientRect();
      const words: { text: string; top: number; bottom: number }[] = [];
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
        if (!text) continue;
        if (node.parentElement?.closest("button, select")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.width < 1 || rect.height < 1) continue;
          words.push({ text, top: rect.top, bottom: rect.bottom });
        }
      }
      const top = words.length ? Math.min(...words.map((w) => w.top)) : box.top;
      const bottom = words.length ? Math.max(...words.map((w) => w.bottom)) : box.bottom;
      return {
        name: words.map((w) => w.text).join(" ") || row.textContent?.trim() || "row",
        height: box.height,
        above: top - box.top,
        below: box.bottom - bottom,
        wordCount: words.length,
      };
    });
  });
}

for (const size of [
  { w: 320, h: 568 },
  { w: 390, h: 844 },
  { w: 600, h: 800 },
  { w: 1366, h: 768 },
] as const) {
  for (const contrast of ["normal", "high"] as const) {
    test(`row words keep 16px from the lines at ${size.w}x${size.h} ${contrast}`, async ({ page }) => {
      test.setTimeout(120_000);
      for (const step of [0, 1, 2, 3, 4] as const) {
        const pct = [100, 125, 150, 175, 200][step];
        await openDisplay(page, size.w, size.h, step, contrast, FULL_SHEET);
        await expect(page.getByTestId("language-row")).toBeVisible();
        const rows = await rowWordGaps(page);
        expect(rows.length, `${size.w}x${size.h} ${pct}% ${contrast}: contrast and language rows`).toBe(2);
        const stepper = page.getByTestId("readability-controls").locator('[data-stacked] button');
        await expect(stepper).toHaveCount(2);
        for (const button of await stepper.all()) expect((await button.boundingBox())!.height, "stepper button height").toBeGreaterThanOrEqual(56);
        for (const row of rows) {
          expect(row.wordCount, `${row.name}: words' own boxes`).toBeGreaterThan(0);
          expect(row.height, `${row.name}: every row at least 56px`).toBeGreaterThanOrEqual(56);
          expect(row.above, `${row.name} at ${pct}% ${contrast}: 16px above the words`).toBeGreaterThanOrEqual(16);
          expect(row.below, `${row.name} at ${pct}% ${contrast}: 16px below the words`).toBeGreaterThanOrEqual(16);
        }
      }
    });
  }
}

/** Language row only: space above and below the words' own boxes. */
async function languageWordGaps(page: Page) {
  return page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('[data-testid="language-row"]')!;
    const box = row.getBoundingClientRect();
    const words: { top: number; bottom: number }[] = [];
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (!text) continue;
      if (node.parentElement?.closest("button, select")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width < 1 || rect.height < 1) continue;
        words.push({ top: rect.top, bottom: rect.bottom });
      }
    }
    const top = words.length ? Math.min(...words.map((w) => w.top)) : box.top;
    const bottom = words.length ? Math.max(...words.map((w) => w.bottom)) : box.bottom;
    const select = row.querySelector("select")!.getBoundingClientRect();
    return {
      above: top - box.top,
      below: box.bottom - bottom,
      wordCount: words.length,
      stacked: select.top >= bottom,
      gap: select.top - bottom,
      controlBelow: box.bottom - select.bottom,
      withinWidth: select.left >= box.left && select.right <= box.right,
    };
  });
}

for (const size of [
  { w: 320, h: 568 },
  { w: 390, h: 844 },
  { w: 600, h: 800 },
  { w: 1366, h: 768 },
] as const) {
  test(`Language row words sit even at ${size.w}x${size.h}`, async ({ page }) => {
    test.setTimeout(120_000);
    for (const step of [0, 1, 2, 3, 4] as const) {
      const pct = [100, 125, 150, 175, 200][step];
      await openDisplay(page, size.w, size.h, step, "normal", FULL_SHEET);
      await expect(page.getByTestId("language-row")).toBeVisible();
      const gap = await languageWordGaps(page);
      expect(gap.wordCount, `${size.w}x${size.h} ${pct}%: Language words' own boxes`).toBeGreaterThan(0);
      expect(gap.withinWidth).toBe(true);
      if (gap.stacked) {
        expect(gap.above).toBeGreaterThanOrEqual(16);
        expect(gap.controlBelow).toBeGreaterThanOrEqual(16);
        expect(gap.gap).toBeGreaterThanOrEqual(8);
      } else {
        expect(Math.abs(gap.above - gap.below), `${size.w}x${size.h} ${pct}%: Language words ${gap.above.toFixed(2)}px above, ${gap.below.toFixed(2)}px below`).toBeLessThanOrEqual(2);
      }
    }
  });
}

async function expectWidePanel(page: Page, width: number, height: number, textStep: number) {
  await openDisplay(page, width, height, textStep, "normal", FULL_SHEET);
  await expect(page.getByTestId("language-row")).toBeVisible();
  const m = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const scroller = document.querySelector<HTMLElement>('[data-testid="display-scroll"]')!;
    const r = el.getBoundingClientRect();
    const content = scroller.scrollHeight;
    const room = scroller.clientHeight;
    return {
      top: r.top,
      bottom: r.bottom,
      height: r.height,
      maxH: window.innerHeight - 32,
      taller: content > room + 1,
      overflowY: getComputedStyle(scroller).overflowY,
    };
  });
  expect(m.top, "at most the screen height less 16px above").toBeGreaterThanOrEqual(16 - 1);
  expect(m.bottom, "at most the screen height less 16px below").toBeLessThanOrEqual(height - 16 + 1);
  expect(m.height, "panel at most the screen height less 16px above and below").toBeLessThanOrEqual(m.maxH + 1);
  expect(m.overflowY).toMatch(/auto|scroll/);
  if (!m.taller) {
    expect(m.height, "wide panel hugs its content").toBeLessThan(m.maxH - 1);
  }
  await expectMoreBelowRule(page);
}

test("wide Display panel at 1366x768 200% hugs its content or scrolls with the pill", async ({ page }) => {
  await expectWidePanel(page, 1366, 768, 4);
});

test("wide Display panel at 844x390 hugs its content or scrolls with the pill", async ({ page }) => {
  await expectWidePanel(page, 844, 390, 4);
});

test("Language option labels use Atkinson V5 Body", async ({ page }) => {
  for (const step of [0, 4] as const) {
    await openDisplay(page, 390, 844, step, "normal", FULL_SHEET);
    await expect(page.getByTestId("language-row")).toBeVisible();
    const m = await page.evaluate(() => {
      const select = document.querySelector<HTMLElement>("#language-select")!;
      const scale = Number(getComputedStyle(document.documentElement).getPropertyValue("--text-scale"));
      const cs = getComputedStyle(select);
      return { scale, weight: cs.fontWeight, size: parseFloat(cs.fontSize), family: cs.fontFamily };
    });
    expect(m.weight, "option labels use V5 normal Body").toBe("400");
    expect(m.size).toBeCloseTo(20 * m.scale, 1);
    expect(m.family.toLowerCase()).toContain("atkinson");
  }
});

async function openLiveDisplay(page: Page, width: number, height: number, textStep: number) {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.getByTestId("text-size-trigger").click();
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
}

async function expectSheetGoneAndWarningInView(page: Page, level: "careful" | "stop") {
  const sheet = page.getByTestId("readability-controls");
  await expect(sheet).toHaveAttribute("data-open", "false");
  await expect(page.getByTestId("display-backdrop")).toHaveCount(0);
  await expect(sheet).not.toHaveAttribute("aria-modal", "true");
  const card = page.getByTestId(level === "stop" ? "status-stop" : "status-careful");
  await expect(card).toBeVisible();
  await expect(card).toBeInViewport();
  if (level === "stop") {
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("i-hung-up")).toBeInViewport();
    await expect(page.getByTestId("status-stop").getByText("Hang up now.", { exact: true })).toBeInViewport({ ratio: 1 });
    const helper = page.getByTestId("stop-call");
    await expect(helper).toBeVisible();
    const shortLarge = await page.evaluate(() => innerWidth < 600 && innerHeight < 600 && Number(document.documentElement.dataset.textStep) >= 3);
    if (shortLarge) { await waitForWarningScrollHold(page); await helper.scrollIntoViewIfNeeded(); }
    await expect(helper).toBeInViewport();
    await expect(page.getByTestId("advice")).toHaveAttribute("aria-live", "polite");
    await expect(page.getByTestId("status-stop")).toContainText("Hang up now.");
  } else {
    await expect(page.getByTestId("stop-listening")).toBeVisible();
    await expect(page.getByTestId("stop-listening")).toBeInViewport();
  }
  const focus = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return {
      inSheet: !!el?.closest('[data-testid="readability-controls"][data-open="true"]'),
      onAa: el?.getAttribute("data-testid") === "text-size-trigger",
    };
  });
  expect(focus.inSheet, "the keyboard is not held in the closed sheet").toBe(false);
  expect(focus.onAa, "a warning close does not send focus back to Aa").toBe(false);
}

for (const cell of [
  { w: 320, h: 568, step: 4 },
  { w: 390, h: 844, step: 0 },
] as const) {
  const pct = cell.step === 4 ? "200%" : "100%";
  test(`Be careful closes Display at ${cell.w}x${cell.h} ${pct}`, async ({ page }) => {
    await openLiveDisplay(page, cell.w, cell.h, cell.step);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15_000 });
    await expectSheetGoneAndWarningInView(page, "careful");
  });

  test(`STOP closes Display at ${cell.w}x${cell.h} ${pct}`, async ({ page }) => {
    await openLiveDisplay(page, cell.w, cell.h, cell.step);
    await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await expectSheetGoneAndWarningInView(page, "stop");
  });
}

test("Display opened by hand during Be careful stays until STOP", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("text-size-trigger").click();
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
  await say(page, SAMPLE_LINES[2]);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await expectSheetGoneAndWarningInView(page, "stop");
});

test("Display opened by hand on a restored STOP after reload stays open", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (helper) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
  }, SARAH);
  await openRealListening(page);
  await page.locator('[data-testid="said-it"]').click({ timeout: 10_000 }).catch(() => {});
  for (const line of SAMPLE_LINES) await hear(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });

  let release!: () => void;
  let intercepted!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const requestSeen = new Promise<void>(resolve => { intercepted = resolve; });
  const pattern = "**/api/transcription/secret";
  await page.route(pattern, async (route) => {
    intercepted();
    await held;
    await route.fulfill({ status: 502, body: "" });
  });
  try {
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 5_000 });
    await page.getByTestId("text-size-trigger").click();
    await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "false");
    await requestSeen;
  } finally {
    release();
    await page.unroute(pattern);
  }
});

test("STOP closes Display when it arrives with another bar update", async ({ page }) => {
  await openLiveDisplay(page, 390, 844, 0);
  await page.evaluate(() => window.__myCallHelperScript!.problem("c"));
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await expectSheetGoneAndWarningInView(page, "stop");
  const bar = await page.evaluate(() => {
    const store = (
      window as unknown as {
        __mchListeningBarStore?: { get(): { level?: string; stopShowing?: boolean; problem?: string | null } | null };
      }
    ).__mchListeningBarStore;
    return store?.get() ?? null;
  });
  expect(bar?.level, "the bar carries STOP with the other fields").toBe("stop");
  expect(bar?.stopShowing).toBe(true);
});

test("Escape closes Display and leaves the Help sheet under it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await expect(page.getByTestId("status-quiet")).toBeVisible();
  await page.getByTestId("quiet-more-help").click();
  const help = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(help).toBeVisible();
  // Help covers the whole page, including Aa, and Tab stays in Help, so Display
  // cannot open while Help is up. Escape on Display therefore has no Help sheet
  // under it. Display still stops Escape so a later sheet under it would stay.
  const covered = await page.getByTestId("text-size-trigger").evaluate((el) => {
    const box = el.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return top?.getAttribute("data-testid") ?? top?.tagName ?? "";
  });
  expect(covered, "Help's scrim covers Aa").toBe("help-backdrop");
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "false");
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() => {
      const sheet = document.querySelector('[data-testid="listening-help-sheet"]');
      return !!sheet && sheet.contains(document.activeElement);
    });
    expect(inside, "Tab stays in Help").toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await page.getByTestId("text-size-trigger").click();
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "false");
  await expect(page.getByTestId("text-size-trigger")).toBeFocused();
});

const PICS = process.env.MCH_493_PICS;
if (PICS) {
  for (const size of [
    { w: 320, h: 568 },
    { w: 390, h: 844 },
    { w: 600, h: 800 },
    { w: 1366, h: 768 },
  ] as const) {
    for (const step of [0, 4] as const) {
      for (const contrast of ["normal", "high"] as const) {
        const pct = step === 0 ? "100" : "200";
        const tag = contrast === "high" ? "-high" : "";
        test(`picture ${size.w}x${size.h} ${pct}%${tag}`, async ({ page }) => {
          await openDisplay(page, size.w, size.h, step, contrast);
          await page.waitForTimeout(200);
          const dir = path.resolve(PICS);
          fs.mkdirSync(dir, { recursive: true });
          await page.screenshot({ path: path.join(dir, `${size.w}x${size.h}-${pct}${tag}.png`) });
        });
      }
    }
  }
}
