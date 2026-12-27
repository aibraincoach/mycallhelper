import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SARAH } from "./listening-script";

// Display sheet: focus on open, focus back to Aa on close, and the designer
// look (bottom sheet under 700px, 16px top corners, 90% height, 18px row
// labels, 15px hint floor, shared 40%/60% scrim, 3px high-contrast edge,
// More below while the sheet scrolls). Fake providers only.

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

test("row labels are 18px times scale and hints never fall below 15px", async ({ page }) => {
  for (const step of [0, 4] as const) {
    await openDisplay(page, 390, 844, step);
    const m = await page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
      const scale = Number(getComputedStyle(document.documentElement).getPropertyValue("--text-scale"));
      const label = [...sheet.querySelectorAll<HTMLElement>("[class*='rowLabel']")].find(
        (el) => !el.className.includes("rowLabelCol"),
      )!;
      const hint = sheet.querySelector<HTMLElement>("[data-testid='text-size-value']")!;
      return {
        scale,
        labelPx: parseFloat(getComputedStyle(label).fontSize),
        hintPx: parseFloat(getComputedStyle(hint).fontSize),
      };
    });
    expect(m.labelPx).toBeCloseTo(18 * m.scale, 1);
    expect(m.hintPx).toBeGreaterThanOrEqual(15);
    expect(m.hintPx).toBeCloseTo(Math.max(15, 15 * m.scale), 1);
  }
});

async function pillOverlap(page: Page) {
  return page.evaluate(() => {
    const sheetEl = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const wrap = sheetEl.querySelector<HTMLElement>('[data-testid="more-below"]');
    const pillEl = wrap?.querySelector("button");
    if (!pillEl || getComputedStyle(wrap!).visibility === "hidden") return { hits: [] as string[] };
    const pr = pillEl.getBoundingClientRect();
    const hit = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.bottom > pr.top + 1 && r.top < pr.bottom - 1 && r.right > pr.left + 1 && r.left < pr.right - 1;
    };
    const names: string[] = [];
    for (const el of sheetEl.querySelectorAll("button, select")) {
      if (wrap?.contains(el)) continue;
      if (hit(el)) names.push((el.getAttribute("aria-label") || el.textContent || el.tagName).trim());
    }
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

test("high contrast phone sheet: 3px black edge, at most 90% of the screen", async ({ page }) => {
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
      maxH: window.innerHeight * 0.9,
      bg: cs.backgroundColor,
      color: cs.color,
      scrollerOverflow: scroller ? getComputedStyle(scroller).overflowY : "",
      langVisible: !!langBox && langBox.bottom <= r.bottom + 1 && langBox.top >= r.top - 1,
    };
  });
  expect(m.topBorder).toBeGreaterThanOrEqual(3);
  expect(m.topColor).toBe("rgb(0, 0, 0)");
  expect(m.height).toBeLessThanOrEqual(m.maxH + 1);
  expect(m.bg).toBe("rgb(255, 255, 255)");
  expect(m.color).toBe("rgb(0, 0, 0)");
  expect(m.scrollerOverflow).toMatch(/auto|scroll/);
  expect(m.langVisible, "Language row stays inside the sheet").toBe(true);
  await expectMoreBelowRule(page);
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
    const displayBg = await page.getByTestId("display-backdrop").evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.keyboard.press("Escape");

    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
    await expect(page.getByTestId("status-quiet")).toBeVisible();
    await page.getByTestId("quiet-more-help").click();
    const helpBg = await page.getByTestId("help-backdrop").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(helpBg, `${contrast}: Help and Display share one scrim`).toBe(displayBg);

    const c = rgba(displayBg);
    if (contrast === "normal") {
      expect(c.r).toBeCloseTo(19, 0);
      expect(c.g).toBeCloseTo(20, 0);
      expect(c.b).toBeCloseTo(15, 0);
      expect(c.a).toBeCloseTo(0.4, 2);
    } else {
      expect(c.r).toBeCloseTo(0, 0);
      expect(c.g).toBeCloseTo(0, 0);
      expect(c.b).toBeCloseTo(0, 0);
      expect(c.a).toBeCloseTo(0.6, 2);
    }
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
