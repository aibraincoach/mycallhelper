import { test, expect } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

const windows = [{ width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1366, height: 768 }, { width: 1366, height: 568 }];
const longTitle = "A phone call from the bank about a problem with my online account and a code they sent me";

for (const viewport of windows) for (const step of [0, 4]) for (const verdict of ["ok", "stop"] as const) {
  test(`saved ${verdict} leads at ${viewport.width}x${viewport.height} ${100 + step * 25}%`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const record = {
      id: "saved-result-order", title: step === 4 ? longTitle : "Bank check", startTime: "2026-12-20T10:00:00.000Z", length: 40,
      about: ["A caller asked about the account."], notes: [], fullText: "The caller asked me about the account.", verdict,
      checked: true, summaryFailed: false, reasons: verdict === "stop" ? [{ why: "That code unlocks your account." }] : [], todoStates: {}, falseAlarm: false, hungUp: true,
    };
    await page.evaluate(async value => (window as any).__myCallHelperDb.putCall(value), record);
    await page.goto(`${APP}call?id=${record.id}`);
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const measurement = await page.evaluate(() => {
      const root = document.querySelector("[data-testid='call-summary']")!;
      const navigation = root.querySelector("[data-testid='saved-call-navigation']")!;
      const title = root.querySelector("[data-testid='call-title']")!;
      const card = root.querySelector("[data-testid='verdict-card']")!;
      const heading = card.querySelector("h2")!;
      const meta = root.querySelector("[data-testid='call-facts']")!;
      const cue = root.querySelector("[data-testid='more-below'][data-shown='true']") ?? document.querySelector("[data-testid='more-below'][data-shown='true']");
      const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const box = (el: Element) => el.getBoundingClientRect().toJSON();
      return {
        order: navigation && before(navigation, card) && before(card, title) && before(title, meta),
        title: box(title), card: box(card), heading: box(heading), root: box(root),
        cueTop: cue?.getBoundingClientRect().top ?? innerHeight, scrollY, overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    console.log("SAVED RESULT ORDER", viewport, step, verdict, JSON.stringify(measurement));
    expect(measurement.order).toBe(true);
    expect(measurement.card.bottom).toBeLessThanOrEqual(measurement.title.top);
    expect(Math.abs(measurement.card.width - measurement.root.width)).toBeLessThanOrEqual(1);
    expect(measurement.heading.bottom).toBeLessThanOrEqual(Math.min(viewport.height, measurement.cueTop));
    expect(measurement.overflow).toBeLessThanOrEqual(1);
    expect(measurement.scrollY).toBe(0);
    await page.screenshot({ path: info.outputPath(`${verdict}-${viewport.width}x${viewport.height}-${100 + step * 25}.png`), animations: "disabled" });
  });
}
