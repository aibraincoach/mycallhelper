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
