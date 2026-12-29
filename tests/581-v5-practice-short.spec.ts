import { test, expect } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

const sample = {
  id: "practice-short", demo: true, title: "Sample call", startTime: "2026-12-20T10:00:00.000Z", length: 40,
  about: ["Kevin called about the account."], notes: [], fullText: "Hi, this is Kevin from the phone company.",
  verdict: "stop", checked: true, summaryFailed: false, reasons: [{ why: "That code unlocks your account." }],
  todoStates: {}, falseAlarm: false, hungUp: true,
};

const cases = [
  { width: 320, height: 568, step: 3, flow: true, phone: true },
  { width: 320, height: 568, step: 4, flow: true, phone: true },
  { width: 844, height: 390, step: 4, flow: true, phone: false },
  { width: 390, height: 844, step: 4, flow: false, phone: true },
  { width: 844, height: 768, step: 4, flow: false, phone: false },
  { width: 1366, height: 480, step: 4, flow: true, phone: false },
];

for (const size of cases) {
  test(`V5 short saved practice action ${size.width}x${size.height} ${100 + size.step * 25}%`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: size.step, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async record => (window as any).__myCallHelperDb.putCall(record), sample);
    await page.goto(`${APP}call?id=${sample.id}`);
    const start = page.getByRole("button", { name: "Start a real call" });
    await expect(start).toBeVisible();
    await expect(page.getByTestId("practice-bar")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const measure = () => page.evaluate(() => {
      const practice = document.querySelector("[data-testid='practice-bar']")!;
      const cardHeading = practice.querySelector("h2")!.getBoundingClientRect();
      const title = document.querySelector("[data-testid='call-title']")!;
      const button = document.querySelector("[data-call-action='start-real-call']")!;
      const action = button.parentElement!;
      const cue = document.querySelector<HTMLElement>("[data-testid='more-below'][data-shown='true']");
      const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return {
        cardBeforeAction: before(practice, action), actionBeforeTitle: before(action, title), titleBeforeCard: before(title, practice),
        position: getComputedStyle(action).position,
        gap: action.getBoundingClientRect().top - practice.getBoundingClientRect().bottom,
        headingTop: cardHeading.top, headingBottom: cardHeading.bottom, cueTop: cue?.getBoundingClientRect().top ?? innerHeight,
      };
    });
    if (size.flow) await expect.poll(async () => (await measure()).position).toBe("static");
    const m = await measure();
    console.log("V5 practice short layout", size, m);
    if (size.flow) {
      expect(m.cardBeforeAction).toBe(true);
      expect(m.actionBeforeTitle).toBe(true);
      expect(m.titleBeforeCard).toBe(false);
      expect(m.gap).toBeCloseTo(16, 0);
      expect(m.headingBottom).toBeLessThanOrEqual(m.cueTop);
    } else {
      expect(m.position).toBe(size.width < 1024 ? "fixed" : "static");
      expect(m.actionBeforeTitle).toBe(false);
      expect(m.titleBeforeCard).toBe(false);
    }
    await page.screenshot({ path: info.outputPath(`practice-${size.width}x${size.height}-${100 + size.step * 25}.png`), animations: "disabled" });
    await start.scrollIntoViewIfNeeded();
    await expect(start).toBeInViewport();
  });
}
