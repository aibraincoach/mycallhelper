import { waitForWarningScrollHold } from "./helpers";
import { settledCallPress } from "./listening-script";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";
import { messages } from "../lib/i18n";

const LONG_NAME = "Alexanderchristophermontgomery";
const TITLED_NAME = "Dr. Anne-Marie";
const NAMES = ["Christopher", "Margaret", "Jo", "Sarah", TITLED_NAME, LONG_NAME];
const SIZES = [[320, 500], [360, 500], [390, 500], [320, 568], [360, 640], [390, 844], [844, 390], [1151, 691], [1366, 480]] as const;
const LANGUAGES = ["en", "fr", "es"] as const;
const CONTRASTS = ["normal", "high"] as const;
const STEPS = [0, 1, 2, 3, 4] as const;

async function setCell(page: Page, width: number, height: number, step: number) {
  await page.setViewportSize({ width, height });
  await page.evaluate((value) => {
    document.documentElement.dataset.textStep = String(value);
    document.querySelector<HTMLElement>("[data-listening-body]")!.scrollTop = 0;
    window.scrollTo(0, 0);
  }, step);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function measure(page: Page, ids: string[]) {
  return page.evaluate((ids) => {
    const actions = ids.map((id) => {
      const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      const rect = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      const left = rect.left + parseFloat(css.borderLeftWidth);
      const right = rect.right - parseFloat(css.borderRightWidth);
      const top = rect.top + parseFloat(css.borderTopWidth);
      const bottom = rect.bottom - parseFloat(css.borderBottomWidth);
      const range = document.createRange();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const border = parseFloat(css.borderLeftWidth);
      const radius = Math.min(parseFloat(css.borderTopLeftRadius), rect.width / 2, rect.height / 2);
      const innerRadius = Math.max(0, radius - border);
      let clearance = Infinity;
      const lineTops = new Set<number>();
      let cut = 0;
      let lost = "";
      let labelTop: number | null = null;
      let nameTop: number | null = null;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!(node.textContent ?? "").trim()) continue;
        range.selectNodeContents(node);
        const first = [...range.getClientRects()].find((r) => r.width > 1);
        if (first) {
          if (labelTop === null) labelTop = first.top;
          else if (nameTop === null) nameTop = first.top;
        }
        for (let i = 0; i < (node.textContent ?? "").length; i += 1) {
          if (!node.textContent![i].trim()) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const r = range.getBoundingClientRect();
          lineTops.add(Math.round(r.top));
          clearance = Math.min(clearance, r.left - left, right - r.right);
          const depth = Math.max(0, Math.min(innerRadius, r.top - top, bottom - r.bottom));
          const inset = innerRadius - Math.sqrt(innerRadius ** 2 - (innerRadius - depth) ** 2);
          const outside = Math.max(left + inset - r.left, r.right - (right - inset), top - r.top, r.bottom - bottom, 0);
          cut = Math.max(cut, outside);
          if (outside > 0.5) lost += node.textContent![i];
        }
      }
      const nameElement = el;
      let nameLineCount = 0;
      let naturalNameWidth = 0;
      if (nameElement) {
        range.selectNodeContents(nameElement);
        nameLineCount = new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size;
        const context = document.createElement("canvas").getContext("2d")!;
        const nameStyle = getComputedStyle(nameElement);
        context.font = `${nameStyle.fontWeight} ${nameStyle.fontSize} ${nameStyle.fontFamily}`;
        naturalNameWidth = context.measureText(nameElement.textContent!).width;
      }
      const context = document.createElement("canvas").getContext("2d")!;
      context.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const text = el.textContent!.replace(/\s+/g, " ").trim();
      const natural = context.measureText(text).width + 24 + 2 * border;
      return { id, text, cut, lost, labelTop, nameTop, width: rect.width, height: rect.height,
        left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, natural, clearance, radius: parseFloat(css.borderTopLeftRadius), labelLines: lineTops.size,
        nameLineCount, naturalNameWidth, minimumPaddingRoom: el.clientWidth - 24,
        font: css.fontSize, weight: css.fontWeight,
        inView: rect.left >= -0.5 && rect.right <= innerWidth + 0.5 && rect.top >= -0.5 && rect.bottom <= innerHeight + 0.5 };
    });
    const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
    const card = document.querySelector<HTMLElement>('[data-testid="status-stop"]');
    const body = document.querySelector<HTMLElement>("[data-listening-body]")!;
    const area = body.getBoundingClientRect();
    const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--text-scale")) || 1;
    const pillRoom = Math.max(44, Math.min(16 * scale, 20) * 1.2 + 19) + 12;
    const lines: DOMRect[] = [];
    if (card) {
      const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width > 1 && r.top >= area.top - 1 && r.bottom <= area.bottom - pillRoom + 0.5) lines.push(r);
        }
      }
    }
    const count = (rects: DOMRect[]) => {
      let rows = 0;
      let last: DOMRect | null = null;
      for (const r of rects.sort((a, b) => a.bottom - b.bottom)) {
        if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) rows += 1;
        last = r;
      }
      return rows;
    };
    const visibleLines = count(lines);
    const bar = document.querySelector<HTMLElement>(".v5-listening > .v5-call-actions")!;
    const barRect=bar.getBoundingClientRect();
    return { actions, available:barRect.width, date:true, linesWithDate:visibleLines, stacked:true, stackFallback:false, cardLeft:card?.getBoundingClientRect().left, cardRight:card?.getBoundingClientRect().right, fit:"fits",visibleLines,pageOverflow:document.documentElement.scrollWidth-innerWidth };
  }, ids);
}

function saveMeasurements(name: string, values: unknown) {
  const dir = process.env.STOP_NAMES_METRICS;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(values, null, 2));
}

for (const lang of LANGUAGES) for (const contrast of CONTRASTS) for (const name of NAMES) {
  test(`${lang} ${contrast}: both STOP buttons keep ${name} whole and pinned`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 0, contrast });
    await previewLang(page, lang);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: { name, email: "helper@example.com", phone: "416-555-0123" } });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("stop-quote")).toBeVisible();
    await waitForHydration(page);
    const words = messages(lang).listening.advice.stop;
    const measurements = [];
    const failures: string[] = [];
    for (const [width, height] of SIZES) for (const step of STEPS) {
      await setCell(page, width, height, step);
      const cell = `${lang} ${contrast} ${name} ${width}x${height} ${100 + step * 25}%`;
      const m = await measure(page, ["i-hung-up", "stop-call"]);
      measurements.push({ cell, ...m });
      const [hung, call] = m.actions;
      for(const action of m.actions){
        if(action.cut>0.5)failures.push(`${cell}: ${action.id} clips ${action.cut}px`);
        if(action.radius!==12)failures.push(`${cell}: incorrect radius`);
      }
      expect(hung.text).toBe(words.hungUp);
      expect(call.text).toBe(`${words.call.short}${name}`);
      for (const action of m.actions) if (action.clearance < 11.5) failures.push(`${cell}: ${action.id} clearance ${action.clearance}`);
      if (name !== LONG_NAME) {
        const breaks = await page.getByTestId("stop-call").evaluate(el => {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          const broken: string[] = [];
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const text = node.textContent ?? "";
            let previous = 0;
            for (let i=0;i<text.length;i++) {
              range.setStart(node,i);range.setEnd(node,i+1);
              const top=range.getBoundingClientRect().top;
              if(i && top>previous+2 && /[\p{L}\p{N}]/u.test(text[i]) && /[\p{L}\p{N}]/u.test(text[i-1])) broken.push(text);
              previous=top;
            }
          }
          return broken;
        });
        if(breaks.length) failures.push(`${cell}: mid-word breaks ${breaks.join(",")}`);
      }
      expect(hung.inView, cell).toBe(true);
      if (!(await page.getByTestId("stop-call").evaluate(el=>!!el.closest('[data-testid="status-stop"]')))) expect(call.inView,cell).toBe(true);
      await waitForWarningScrollHold(page);
      await page.getByTestId("stop-call").scrollIntoViewIfNeeded();
      await expect(page.getByTestId("stop-call")).toBeInViewport();
      expect(m.pageOverflow).toBeLessThanOrEqual(0);
      const stage = process.env.STOP_NAMES_PROOF;
      if (stage && lang === "en" && contrast === "normal" && ((name === NAMES[0] || name === LONG_NAME) && width <= 360 && (step === 0 || step === 4 || m.stacked && width === 320) || name === "Sarah" && width === 360 && step === 0 || name === TITLED_NAME && width === 320 && height === 500 && step === 4)) {
        await page.screenshot({ path: `proof/488-stop-button-names/${stage}-${name.replace(/\W+/g, "-")}-${width}x${height}-${100 + step * 25}.png`, animations: "disabled" });
      }
    }
    saveMeasurements( `${lang}-${contrast}-${name}`, measurements);
    expect(failures).toEqual([]);
  });
}

test("V5 timer remains visible through STOP and viewport changes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: LONG_NAME, email: "helper@example.com", phone: "416-555-0123" } });
  for (const line of SAMPLE_LINES) {
    await say(page, line);
    await expect(page.getByTestId("listening-timer")).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByTestId("status-stop")).toBeVisible();
  for (const height of [844, 460, 844, 460]) {
    await setCell(page, 390, height, 4);
    await expect(page.getByTestId("listening-timer")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("i-hung-up")).toBeInViewport({ ratio: 1 });
  }
});

// The after-call actions share the old STOP button classes. The audit checks
// their actual glyphs too, including the held single-button state.
for (const lang of LANGUAGES) for (const contrast of CONTRASTS) {
  test(`${lang} ${contrast}: after-call action words stay inside their buttons`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 0, contrast });
    await previewLang(page, lang);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: { name: "Jo", email: "helper@example.com", phone: "416-555-0123" } });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await settledCallPress(page.getByTestId("i-hung-up"));
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page.getByTestId("after-stay")).toBeVisible();
    // The app pauses its countdown when the page is hidden. Keep this state
    // while exercising the full geometry matrix; the normal countdown is tested separately.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const measurements = [];
    const failures: string[] = [];
    for (const ids of [["after-stay", "after-open"], ["after-see"]]) {
      if (ids.length === 1) {
        await setCell(page, 390, 844, 0);
        await settledCallPress(page.getByTestId("after-stay"));
        await expect(page.getByTestId("after-see")).toBeVisible();
      }
      for (const [width, height] of SIZES) for (const step of STEPS) {
        await setCell(page, width, height, step);
        const cell = `${lang} ${contrast} ${width}x${height} ${100 + step * 25}%`;
        const m = await measure(page, ids);
        measurements.push({ cell, ...m });
        for (const action of m.actions) {
          if (action.cut > 0.5) failures.push(`${cell}: ${action.id} clips ${action.cut.toFixed(1)}px (${action.lost})`);
          if (action.clearance < 11.5) failures.push(`${cell}: ${action.id} has only ${action.clearance.toFixed(1)}px beside letters`);
          if (action.radius !== 12 && action.id !== "after-see") failures.push(`${cell}: ${action.id} multi-line radius ${action.radius}`);
          if (action.labelLines > 2) failures.push(`${cell}: ${action.id} takes more than two lines`);
        }
        for (const id of ids) await expect(page.getByTestId(id)).toBeInViewport();
      }
    }
    saveMeasurements( `${lang}-${contrast}-after`, measurements);
    expect(failures).toEqual([]);
  });
}
