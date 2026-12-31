import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say, SARAH } from "./listening-script";

async function headingMetrics(page: Page, selector: string, word: string) {
  return page.locator(selector).evaluate((el, word) => {
    const style = getComputedStyle(el);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let width = 0, lines = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = node.textContent?.indexOf(word) ?? -1;
      if (start < 0) continue;
      const range = document.createRange(); range.setStart(node, start); range.setEnd(node, start + word.length);
      const rects = [...range.getClientRects()];
      width = Math.max(...rects.map(rect => rect.width)); lines = rects.length;
      break;
    }
    return { font: parseFloat(style.fontSize), width, lines, content: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      scroll: el.scrollWidth, client: el.clientWidth, text: el.textContent, document: document.documentElement.scrollWidth, viewport: innerWidth };
  }, word);
}

const setText = (page: Page, step: number) => page.evaluate(step => { document.documentElement.dataset.textStep = String(step); }, step);

test("V5 long problem headings cap to the measured word with punctuation and never shrink below 100%", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto("/problem?kind=b");
  await expect(page.getByTestId("problem-title")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const pageHeading = '[data-testid="problem-page"] h1';
  const cardHeading = '[data-testid="problem-title"]';
  const initialPage = await headingMetrics(page, pageHeading, "something");
  const initialCard = await headingMetrics(page, cardHeading, "microphone.");
  expect(initialPage.font).toBe(34);
  expect(initialCard.font).toBe(26);
  let previousPage = initialPage.font, previousCard = initialCard.font;
  for (const step of [1, 2, 3, 4]) {
    await setText(page, step);
    await expect.poll(async () => (await headingMetrics(page, pageHeading, "something")).font).toBeGreaterThanOrEqual(previousPage);
    const heading = await headingMetrics(page, pageHeading, "something");
    const card = await headingMetrics(page, cardHeading, "microphone.");
    console.log("V5 heading fit", step, JSON.stringify({ heading, card }));
    expect(heading.font).toBeGreaterThanOrEqual(previousPage);
    expect(card.font).toBeGreaterThanOrEqual(previousCard);
    expect(heading.lines).toBe(1);
    expect(card.lines).toBe(1);
    expect(heading.width).toBeLessThanOrEqual(heading.content + 0.5);
    expect(card.width).toBeLessThanOrEqual(card.content + 0.5);
    expect(heading.scroll).toBeLessThanOrEqual(heading.client + 1);
    expect(card.scroll).toBeLessThanOrEqual(card.client + 1);
    expect(heading.document).toBeLessThanOrEqual(heading.viewport);
    if (step === 4) {
      expect(heading.font).toBeLessThan(68);
      expect(card.font).toBeLessThan(52);
      expect(heading.content - heading.width).toBeLessThan(2);
      expect(card.content - card.width).toBeLessThan(2);
      await page.screenshot({ path: info.outputPath("problem-heading-fit-320x568-200.png"), animations: "disabled" });
    }
    previousPage = heading.font;
    previousCard = card.font;
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(async () => (await headingMetrics(page, pageHeading, "something")).font).toBe(88);
  await expect.poll(async () => (await headingMetrics(page, cardHeading, "microphone.")).font).toBe(52);
});

test("V5 a saved call's long title grows to its measured limit, refits on rename, and wraps at 100% when necessary", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto("/my-calls");
  const title = "Microarchitecture";
  await page.evaluate(async title => {
    const db = (window as any).__myCallHelperDb;
    await db.putCall({ id: "long-heading", title, startTime: new Date().toISOString(), length: 60, fullText: "A call", about: ["A call"], notes: [], reasons: [], verdict: "ok", checked: true, todoStates: {}, falseAlarm: false, hungUp: true });
  }, title);
  await page.goto("/call?id=long-heading");
  const heading = page.getByTestId("call-title");
  await expect(heading).toHaveText(title);
  await page.evaluate(() => document.fonts.ready);
  const metrics = await headingMetrics(page, '[data-testid="call-title"]', title);
  expect(metrics.font).toBeGreaterThanOrEqual(34);
  expect(metrics.font).toBeLessThan(56);
  expect(metrics.lines).toBe(1);
  expect(metrics.width).toBeLessThanOrEqual(metrics.content + 0.5);
  expect(metrics.scroll).toBeLessThanOrEqual(metrics.client + 1);
  await setText(page, 0);
  await expect(heading).toHaveCSS("font-size", "34px");
  const veryLong = "W".repeat(80);
  await page.getByTestId("call-more").click();
  await page.getByTestId("change-name").click();
  await page.getByTestId("call-title-input").fill(veryLong);
  await page.getByTestId("call-title-save").click();
  await expect(heading).toHaveText(veryLong);
  const wrapped = await headingMetrics(page, '[data-testid="call-title"]', veryLong);
  expect(wrapped.font).toBe(34);
  expect(wrapped.lines).toBeGreaterThan(1);
  expect(wrapped.scroll).toBeLessThanOrEqual(wrapped.client + 1);
  expect(wrapped.document).toBeLessThanOrEqual(wrapped.viewport);
  await setText(page, 4);
  await expect(heading).toHaveCSS("font-size", "34px");
});

test("V5 fitting leaves already fitting titles and STOP unchanged while fixed buttons stay put", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  const calm = page.getByTestId("tip-card").getByRole("heading");
  await expect(calm).toHaveCSS("font-size", "52px");
  const end = await page.getByTestId("stop-listening").boundingBox();
  await say(page, SAMPLE_LINES[4]);
  const warning = page.getByTestId("status-stop");
  await expect(warning).toBeVisible();
  await expect(warning.locator(".v5-stop-word")).toHaveCSS("font-size", "80px");
  await expect(warning.locator(".v5-stop-hangup")).toHaveCSS("font-size", "52px");
  expect(await page.getByTestId("i-hung-up").boundingBox()).toEqual(end);
});

test("V5 the first narrow 200% problem frames show the mark and fitted complete headings", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.addInitScript(() => {
    const frames: { nameVisible: boolean; width: number; page: number; card: number; overflow: unknown[]; textSize: string | null }[] = [];
    (window as any).__headingFrames = frames;
    const sample = () => {
      const title = document.querySelector('[data-testid="problem-page"] h1');
      const card = document.querySelector('[data-testid="problem-title"]');
      const brand = document.querySelector('[data-testid="top-bar-brand"]');
      if (title && card && brand && getComputedStyle(document.documentElement).getPropertyValue("--text-scale").trim() === "2") {
        const name = brand.querySelector('[data-testid="top-bar-title"]');
        frames.push({ nameVisible: !!name?.getClientRects().length, width: document.documentElement.scrollWidth,
          page: parseFloat(getComputedStyle(title).fontSize), card: parseFloat(getComputedStyle(card).fontSize),
          textSize: (() => {
            const trigger = document.querySelector('[data-testid="text-size-trigger"]');
            if (!trigger) return null;
            const pseudo = getComputedStyle(trigger, "::before").content;
            return pseudo !== "none" && pseudo !== "normal" ? pseudo.replace(/^["']|["']$/g, "") : trigger.textContent;
          })(),
          overflow: [...document.querySelectorAll<HTMLElement>("body *")].filter(el => el.getBoundingClientRect().right > innerWidth + 0.5 && getComputedStyle(el).visibility === "visible").map(el => ({ tag: el.tagName, class: String(el.className), right: el.getBoundingClientRect().right })).slice(0, 15) });
      }
      if (frames.length < 10) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.goto("/problem?kind=b");
  await expect(page.getByTestId("problem-title")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.evaluate(() => (window as any).__headingFrames.length)).toBe(10);
  const frames = await page.evaluate(() => (window as any).__headingFrames);
  console.log("First heading frames", JSON.stringify(frames));
  for (const frame of frames) {
    expect(frame.nameVisible).toBe(false);
    expect(frame.textSize).toBe("Aa");
    expect(frame.width).toBe(320);
    expect(frame.page).toBeGreaterThanOrEqual(34);
    expect(frame.page).toBeLessThan(68);
    expect(frame.card).toBeGreaterThanOrEqual(26);
    expect(frame.card).toBeLessThan(52);
  }
});
