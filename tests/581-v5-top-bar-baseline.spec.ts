import { test, expect } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

for (const viewport of [{ width: 844, height: 390 }, { width: 1366, height: 568 }]) for (const step of [0, 4]) {
  test(`top bar labels align ${viewport.width}x${viewport.height} ${100 + step * 25}%`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => (window as any).__myCallHelperDb.putCall({
      id: "baseline", title: "Bank check", startTime: new Date().toISOString(), length: 40,
      about: ["A caller asked for a code."], notes: [], fullText: "The caller asked me to read a code.", verdict: "stop",
      checked: true, summaryFailed: false, reasons: [{ why: "That code unlocks your account." }], todoStates: {}, falseAlarm: false, hungUp: true,
    }));
    await page.goto(`${APP}call?id=baseline`);
    await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const labels = await page.evaluate(() => ["top-bar-my-calls", "top-bar-help", "text-size-trigger"].map(id => {
      const control = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      const text = id === "text-size-trigger" ? control.querySelector("span")! : control;
      const range = document.createRange();
      range.selectNodeContents(text);
      // The font's text-range rectangle uses its ascent and descent, even
      // for different glyphs, so the bottom difference is the baseline difference.
      const box = range.getBoundingClientRect();
      const style = getComputedStyle(text);
      const tap = control.getBoundingClientRect();
      return { id, label: text.textContent, top: box.top, baselineEdge: box.bottom, font: style.fontSize, weight: style.fontWeight, tapHeight: tap.height };
    }));
    console.log("TOP BAR BASELINES", viewport, step, JSON.stringify(labels));
    expect(labels.map(label => label.label)).toEqual(["My calls", "Help", "Text size"]);
    for (const label of labels) {
      expect(label.font).toBe(`${17 * (1 + step / 4)}px`);
      expect(label.weight).toBe("700");
      expect(label.tapHeight).toBeGreaterThanOrEqual(48);
      expect(Math.abs(label.baselineEdge - labels[0].baselineEdge)).toBeLessThanOrEqual(.5);
    }
  });
}
