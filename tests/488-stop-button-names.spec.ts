import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";
import { messages } from "../lib/i18n";

const NAMES = ["Christopher", "Margaret", "Jo", "Alexanderchristophermontgomery"];
const SIZES = [[320, 568], [360, 640], [390, 844], [844, 390]] as const;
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
          const outside = Math.max(left - r.left, r.right - right, top - r.top, r.bottom - bottom, 0);
          cut = Math.max(cut, outside);
          if (outside > 0.5) lost += node.textContent![i];
        }
      }
      const nameElement = el.querySelector<HTMLElement>(".v4-stop-call-name");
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
      const smallestSidePadding = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-2"));
      return { id, text: el.textContent!.replace(/\s+/g, " ").trim(), cut, lost, labelTop, nameTop, width: rect.width, height: rect.height,
        nameLineCount, naturalNameWidth, minimumPaddingRoom: el.clientWidth - 2 * smallestSidePadding,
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
    let visibleLines = 0;
    let last: DOMRect | null = null;
    for (const r of lines.sort((a, b) => a.bottom - b.bottom)) {
      if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) visibleLines += 1;
      last = r;
    }
    return { actions, fit: root.dataset.barFit, visibleLines, pageOverflow: document.documentElement.scrollWidth - innerWidth };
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
      for (const action of m.actions) {
        if (action.cut > 0.5) failures.push(`${cell}: ${action.id} clips ${action.cut.toFixed(1)}px (${action.lost})`);
        if (!action.inView) failures.push(`${cell}: ${action.id} outside first view`);
      }
      if (m.fit !== "fits" && m.fit !== "pinned") failures.push(`${cell}: bar is ${m.fit}`);
      if (m.fit === "pinned" && m.visibleLines < 3) failures.push(`${cell}: only ${m.visibleLines} lines above the pill`);
      if (m.pageOverflow > 0) failures.push(`${cell}: page overflows sideways ${m.pageOverflow}px`);
      if (hung.text !== words.hungUp || call.text !== `${words.call.short}${name}`.trim()) failures.push(`${cell}: action words changed`);
      if (call.labelTop === null || call.nameTop === null || call.nameTop <= call.labelTop + 2) failures.push(`${cell}: Call and name share the same line`);
      if (name !== NAMES[3] && call.nameLineCount !== 1) failures.push(`${cell}: a familiar short name breaks inside the word`);
      if (call.nameLineCount > 1 && call.naturalNameWidth <= call.minimumPaddingRoom + 0.5) failures.push(`${cell}: name breaks despite fitting at the smallest side padding`);
      const stage = process.env.STOP_NAMES_PROOF;
      if (stage && lang === "en" && contrast === "normal" && (name === NAMES[0] || name === NAMES[3]) && width <= 360 && (step === 0 || step === 4)) {
        await page.screenshot({ path: `proof/488-stop-button-names/${stage}-${name}-${width}x${height}-${100 + step * 25}.png`, animations: "disabled" });
      }
    }
    saveMeasurements( `${lang}-${contrast}-${name}`, measurements);
    expect(failures).toEqual([]);
  });
}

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
    await page.evaluate(() => {
      const desc = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
      Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
        configurable: true,
        get() { return desc.get!.call(this); },
        set(fn: ((this: IDBTransaction, event: Event) => unknown) | null) {
          desc.set!.call(this, this.mode === "readwrite" && fn ? () => {} : fn);
        },
      });
    });
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page.getByTestId("after-stay")).toBeVisible();
    const measurements = [];
    const failures: string[] = [];
    for (const ids of [["after-stay", "after-open"], ["after-see"]]) {
      if (ids.length === 1) {
        await page.getByTestId("after-stay").click();
        await expect(page.getByTestId("after-see")).toBeVisible();
      }
      for (const [width, height] of SIZES) for (const step of STEPS) {
        await setCell(page, width, height, step);
        const cell = `${lang} ${contrast} ${width}x${height} ${100 + step * 25}%`;
        const m = await measure(page, ids);
        measurements.push({ cell, ...m });
        for (const action of m.actions) if (action.cut > 0.5) failures.push(`${cell}: ${action.id} clips ${action.cut.toFixed(1)}px (${action.lost})`);
      }
    }
    saveMeasurements( `${lang}-${contrast}-after`, measurements);
    expect(failures).toEqual([]);
  });
}
