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
    // The same with the date line back, for the bar as it is now.
    const meta = document.querySelector<HTMLElement>('[data-testid="listen-meta"]')!;
    const date = meta.getClientRects().length > 0;
    const bodyHeight = area.height;
    if (!date) meta.style.setProperty("display", "block", "important");
    const taken = bodyHeight - body.getBoundingClientRect().height;
    meta.style.removeProperty("display");
    const linesWithDate = count(lines.filter((r) => r.bottom <= area.bottom - pillRoom - taken + 0.5));
    const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]')!;
    const barRect = bar.getBoundingClientRect();
    const css = getComputedStyle(bar);
    const cardRect = card?.getBoundingClientRect();
    const available = barRect.width - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - parseFloat(css.columnGap);
    return { actions, available, date, linesWithDate, stacked: bar.dataset.stack === "true", stackFallback: bar.dataset.stackFallback === "true", cardLeft: cardRect?.left, cardRight: cardRect?.right, fit: root.dataset.barFit, visibleLines, pageOverflow: document.documentElement.scrollWidth - innerWidth };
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
      const sideBySideMultiline = !m.stacked && m.actions.some((action) => action.labelLines > 1);
      for (const action of m.actions) {
        if (action.cut > 0.5) failures.push(`${cell}: ${action.id} clips ${action.cut.toFixed(1)}px (${action.lost})`);
        if (action.clearance < 11.5) failures.push(`${cell}: ${action.id} has only ${action.clearance.toFixed(1)}px beside letters`);
        const expectedRadius = sideBySideMultiline || action.labelLines > 1 ? 24 : 999;
        if (action.radius !== expectedRadius) failures.push(`${cell}: ${action.id} radius ${action.radius}, expected ${expectedRadius}`);
        if (!action.inView) failures.push(`${cell}: ${action.id} outside first view`);
      }
      if (m.fit !== "fits" && m.fit !== "pinned") failures.push(`${cell}: bar is ${m.fit}`);
      if (m.fit === "pinned" && m.visibleLines < 3) failures.push(`${cell}: only ${m.visibleLines} lines above the pill`);
      // The date line goes only where the warning needs its room, and before the stack or the bar's own (designer, PR 489).
      if (!m.date && !m.stackFallback && !(width === 844 || width === 1366) && m.linesWithDate >= 3) failures.push(`${cell}: the date line is hidden, though ${m.linesWithDate} lines would show with it`);
      if (m.pageOverflow > 0) failures.push(`${cell}: page overflows sideways ${m.pageOverflow}px`);
      if (hung.text !== words.hungUp || call.text !== `${words.call.short}${name}`.trim()) failures.push(`${cell}: action words changed`);
      const hungMaxLines = m.stacked || hung.natural <= m.available / 2 ? 1 : 2;
      if (hung.labelLines > hungMaxLines) failures.push(`${cell}: primary action takes ${hung.labelLines} lines (maximum ${hungMaxLines})`);
      if (lang === "en" && name === LONG_NAME && width === 320 && height === 568 && step === 4 && !m.stacked) failures.push(`${cell}: long name should stack at 200% when the primary keeps its line`);
      if (!m.stacked) {
        if (Math.abs(hung.height - call.height) > 0.5) failures.push(`${cell}: unequal action heights`);
        if (hung.natural + call.natural <= m.available - 1 && (hung.labelLines !== 1 || call.labelLines !== 1)) failures.push(`${cell}: labels wrap despite both fitting`);
        if (Math.max(hung.natural, call.natural) <= m.available / 2 - 1 && Math.abs(hung.width - call.width) > 0.5) failures.push(`${cell}: unequal halves despite both fitting`);
        if (call.nameLineCount > 2 && !m.stackFallback) failures.push(`${cell}: name takes ${call.nameLineCount} lines beside I hung up`);
      } else {
        if (Math.abs(hung.left - call.left) > 0.5 || Math.abs(hung.right - call.right) > 0.5 || Math.abs(call.top - hung.bottom - 8) > 0.5) failures.push(`${cell}: incorrect stack edges, order or gap`);
      }
      if (width >= 1000 && height < 700 && (Math.abs(hung.left - m.cardLeft!) > 1 || Math.abs(call.right - m.cardRight!) > 1)) failures.push(`${cell}: bar does not share card edges`);
      if (width === 360 && step === 0 && lang === "en" && ["Sarah", "Jo"].includes(name) && (call.labelLines !== 1 || call.height !== 56 || hung.height !== 56)) failures.push(`${cell}: short name should keep 56px buttons`);
      if (name !== LONG_NAME && call.nameLineCount > name.split(/[\s-]+/).length) failures.push(`${cell}: a familiar short name breaks inside the word`);
      if (call.nameLineCount > 1 && call.naturalNameWidth <= call.minimumPaddingRoom + 0.5) failures.push(`${cell}: name breaks despite fitting at the smallest side padding`);
      const stage = process.env.STOP_NAMES_PROOF;
      if (stage && lang === "en" && contrast === "normal" && ((name === NAMES[0] || name === LONG_NAME) && width <= 360 && (step === 0 || step === 4 || m.stacked && width === 320) || name === "Sarah" && width === 360 && step === 0 || name === TITLED_NAME && width === 320 && height === 500 && step === 4)) {
        await page.screenshot({ path: `proof/488-stop-button-names/${stage}-${name.replace(/\W+/g, "-")}-${width}x${height}-${100 + step * 25}.png`, animations: "disabled" });
      }
    }
    saveMeasurements( `${lang}-${contrast}-${name}`, measurements);
    expect(failures).toEqual([]);
  });
}

const settled = (page: Page) =>
  page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
    let changes = 0;
    const watch = new MutationObserver((list) => (changes += list.length));
    watch.observe(root, { attributes: true, attributeFilter: ["data-date-line", "data-bar-fit"] });
    const seen = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      await new Promise(requestAnimationFrame);
      const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
      const card = document.querySelector<HTMLElement>('[data-testid="status-stop"], [data-testid="status-careful"], [data-testid="tip-card"]')!;
      const date = document.querySelector('[data-testid="listen-meta"]')!.getClientRects().length > 0;
      seen.add(JSON.stringify([date, root.dataset.barFit, Math.round(card.getBoundingClientRect().top), Math.round(bar?.getBoundingClientRect().top ?? -1)]));
    }
    watch.disconnect();
    return { changes, looks: [...seen], date: root.dataset.dateLine ?? "", dateShown: [...seen].every((x) => JSON.parse(x)[0]) };
  });

// Same count as useBarFit: whole STOP card lines above the pill.
const cardLines = (page: Page) =>
  page.evaluate(() => {
    const html = document.documentElement;
    const box = document.querySelector<HTMLElement>("[data-listening-body]")!;
    const text = document.querySelector<HTMLElement>('[data-testid="status-stop"]')!;
    const scale = parseFloat(getComputedStyle(html).getPropertyValue("--text-scale")) || 1;
    const pill = Math.max(44, Math.min(16 * scale, 20) * 1.2 + 19) + 12;
    const area = box.getBoundingClientRect();
    const seen: DOMRect[] = [];
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      range.selectNodeContents(node);
      for (const r of range.getClientRects())
        if (r.width > 1 && r.top >= area.top - 1 && r.bottom <= area.bottom - pill + 0.5) seen.push(r);
    }
    let lines = 0;
    let last: DOMRect | null = null;
    for (const r of seen.sort((a, b) => a.bottom - b.bottom)) {
      if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) lines += 1;
      last = r;
    }
    return lines;
  });

test("the date line goes only on STOP, once, and comes back with the room", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: LONG_NAME, email: "helper@example.com", phone: "416-555-0123" } });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("tip-card")).toBeVisible();
  await page.waitForTimeout(700);
  const calm = await settled(page);
  expect([calm.date, calm.dateShown]).toEqual(["", true]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(700);
  const careful = await settled(page);
  expect([careful.date, careful.dateShown]).toEqual(["", true]);
  for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-email-status")).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(700);
  // Hidden, and still: nothing is measured again and nothing moves for 30 frames.
  const stop = await settled(page);
  expect(stop).toMatchObject({ changes: 0, date: "off", dateShown: false });
  expect(stop.looks).toHaveLength(1);
  // Reading further down doesn't bring it back.
  await page.evaluate(() => (document.querySelector("[data-listening-body]")!.scrollTop = 80));
  expect(await settled(page)).toMatchObject({ changes: 0, date: "off", dateShown: false });
  // At 390x500 and 200% the date stays, and at least three card lines show.
  await page.setViewportSize({ width: 390, height: 500 });
  await page.waitForTimeout(400);
  const roomy = await settled(page);
  expect(roomy, "390x500").toMatchObject({ changes: 0, date: "", dateShown: true });
  expect(roomy.looks, "390x500").toHaveLength(1);
  expect(await cardLines(page), "390x500 card lines").toBeGreaterThanOrEqual(3);
  // With room for three lines it shows again; without it goes, every time.
  for (const [height, off] of [[844, false], [460, true], [844, false], [460, true]] as const) {
    await page.setViewportSize({ width: 390, height });
    await page.waitForTimeout(400);
    const now = await settled(page);
    expect(now, `390x${height}`).toMatchObject({ changes: 0, date: off ? "off" : "", dateShown: !off });
    expect(now.looks, `390x${height}`).toHaveLength(1);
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
        for (const action of m.actions) {
          if (action.cut > 0.5) failures.push(`${cell}: ${action.id} clips ${action.cut.toFixed(1)}px (${action.lost})`);
          if (action.clearance < 11.5) failures.push(`${cell}: ${action.id} has only ${action.clearance.toFixed(1)}px beside letters`);
          if (action.labelLines > 1 && action.radius !== 24) failures.push(`${cell}: ${action.id} multi-line radius ${action.radius}`);
          if (action.labelLines > 2) failures.push(`${cell}: ${action.id} takes more than two lines`);
        }
        if (m.actions.length === 2 && Math.abs(m.actions[0].height - m.actions[1].height) > 0.5) failures.push(`${cell}: unequal after-call heights`);
      }
    }
    saveMeasurements( `${lang}-${contrast}-after`, measurements);
    expect(failures).toEqual([]);
  });
}
