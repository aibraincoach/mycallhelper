import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { midWordBreaksIntl, previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { hear, installFakeCall, openRealListening, routeFakeCall } from "./73-real-path";

// Designer ruling on PR 539: the Be careful heading is 36px only when the window
// is at least 500px wide and at least 500px tall. Otherwise it is 30px. Both are
// times the text scale, capped by the heading ladder. The icon is 0.9em, 8px from
// the word, and the heading colour is the careful-head token.

const VIEWS = [
  [320, 568],
  [390, 844],
  [430, 932],
  [600, 800],
  [768, 1024],
  [1366, 768],
  [844, 390],
] as const;

const STEPS = [0, 1, 2, 3, 4] as const;
const SCALE = [1, 1.25, 1.5, 1.75, 2] as const;

function expectedSize(width: number, height: number, step: number): number {
  const base = width < 500 || height < 500 ? 30 : 36;
  const cap = width < 400 ? 40 : width < 500 ? 48 : 56;
  return Math.min(base * SCALE[step], cap);
}

async function openCareful(page: Page, width: number, height: number, contrast: "normal" | "high", lang: "en" | "fr" | "es" = "en") {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep: 0, contrast });
  if (lang !== "en") await previewLang(page, lang);
  await routeChecks(page, () => ({
    level: "careful",
    notes: ["Says my account will be cut off today."],
    reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }],
    highlight: 0,
  }));
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const head = document.querySelector<HTMLElement>(".v4-careful-head")!;
    const card = document.querySelector<HTMLElement>(".v4-careful")!;
    const icon = head.querySelector("svg")!;
    const cs = getComputedStyle(head);
    const hr = head.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    const text = [...head.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim());
    let lines = 0;
    if (text) {
      const range = document.createRange();
      range.selectNodeContents(text);
      lines = range.getClientRects().length;
    }
    const cut: string[] = [];
    const walker = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
    let node: Text | null;
    while ((node = walker.nextNode() as Text | null)) {
      const value = node.textContent ?? "";
      for (let i = 0; i < value.length; i += 1) {
        if (!value[i].trim()) continue;
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        // A letter is cut when it leaves the card, or when the heading clips it.
        const clips = cs.overflow !== "visible" || cs.overflowX !== "visible" || cs.overflowY !== "visible";
        if (box.left < cr.left - 0.5 || box.right > cr.right + 0.5) cut.push(value[i]);
        else if (clips && (box.top < hr.top - 1 || box.bottom > hr.bottom + 1)) cut.push(value[i]);
      }
    }
    return {
      size: parseFloat(cs.fontSize),
      color: cs.color,
      gap: parseFloat(cs.gap),
      icon: icon.getBoundingClientRect().width,
      font: parseFloat(cs.fontSize),
      lines,
      cut,
      sideways: document.documentElement.scrollWidth - window.innerWidth,
      title: (head.textContent ?? "").replace(/\s+/g, " ").trim(),
    };
  });
}

for (const [width, height] of VIEWS) {
  for (const contrast of ["normal", "high"] as const) {
    test(`Be careful heading ${width}x${height} ${contrast}`, async ({ page }) => {
      test.setTimeout(90_000);
      await openCareful(page, width, height, contrast);
      let previous = 0;
      for (const step of STEPS) {
        await page.evaluate((s) => {
          document.documentElement.dataset.textStep = String(s);
        }, step);
        await page.waitForTimeout(80);
        const m = await measure(page);
        const want = expectedSize(width, height, step);
        expect(m.size, `${width} step ${step} size`).toBeCloseTo(want, 1);
        expect(m.size, `${width} step ${step} not smaller than the step before`).toBeGreaterThanOrEqual(previous - 0.05);
        previous = m.size;
        expect(m.color, `${width} step ${step} colour`).toBe(contrast === "high" ? "rgb(0, 0, 0)" : "rgb(107, 74, 0)");
        expect(m.gap, `${width} step ${step} gap`).toBeCloseTo(8, 1);
        expect(m.icon, `${width} step ${step} icon`).toBeCloseTo(m.font * 0.9, 0);
        expect(m.lines, `${width} step ${step} English stays on one line`).toBe(1);
        expect(m.cut, `${width} step ${step} heading is not cut`).toEqual([]);
        expect(m.title).toBe("Be careful");
      }
    });
  }
}

test("restored Be careful after a reload uses the same heading size", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await installFakeCall(page);
  await routeFakeCall(page, (text) => {
    if (text.toLowerCase().includes("cut off today")) {
      return {
        level: "careful" as const,
        notes: ["Says my account will be cut off today."],
        reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }],
        highlight: 0,
      };
    }
    return { level: "ok" as const, notes: ["Says he is Kevin from the phone company."] };
  });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (helper) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
  }, SARAH);
  await openRealListening(page);
  await page.locator('[data-testid="said-it"]').click({ timeout: 10_000 }).catch(() => {});
  await hear(page, SAMPLE_LINES[0]);
  await hear(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15_000 });
  const before = await measure(page);
  expect(before.size).toBeCloseTo(30, 1);
  await page.reload();
  await page.getByTestId("listening").waitFor({ timeout: 15_000 });
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  const after = await measure(page);
  expect(after.size).toBeCloseTo(before.size, 1);
  expect(after.color).toBe("rgb(107, 74, 0)");
  expect(after.gap).toBeCloseTo(8, 1);
  expect(after.icon).toBeCloseTo(after.font * 0.9, 0);
});

for (const lang of ["fr", "es"] as const) {
  test(`${lang}: Be careful heading keeps whole words and no sideways scroll`, async ({ page }) => {
    test.setTimeout(120_000);
    for (const [width, height] of VIEWS) {
      await openCareful(page, width, height, "normal", lang);
      for (const step of [0, 4] as const) {
        await page.evaluate((s) => {
          document.documentElement.dataset.textStep = String(s);
        }, step);
        await page.waitForTimeout(80);
        const m = await measure(page);
        expect(m.cut, `${lang} ${width} step ${step} whole words stay in the card`).toEqual([]);
        expect(m.sideways, `${lang} ${width} step ${step} no sideways scroll`).toBeLessThanOrEqual(0);
        expect(await midWordBreaksIntl(page), `${lang} ${width} step ${step} no mid-word break`).toEqual([]);
      }
    }
  });
}
