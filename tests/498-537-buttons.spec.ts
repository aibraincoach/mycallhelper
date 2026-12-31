import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";

test("Start listening and Allow the microphone use the app font", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name, size] of [["/my-calls", "Start listening", 20], ["/allow-microphone", "Allow the microphone", 20]] as const) {
    await page.goto(path);
    await waitForHydration(page);
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await button.screenshot({ path: testInfo.outputPath(`${path.slice(1)}.png`) });
    const style = await button.evaluate(el => {
      const css = getComputedStyle(el);
      return { family: css.fontFamily.toLowerCase(), weight: css.fontWeight, size: parseFloat(css.fontSize) };
    });
    expect.soft(style.family).toContain("atkinson");
    expect.soft(style.weight).toBe("700");
    expect.soft(style.size).toBe(size);
  }
});

test("the sample real-call button keeps 12px corners when wrapped", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto("/my-calls");
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
    await db.putCall({ id: "demo-537", demo: true, startTime: "2026-12-20T10:00:00.000Z", length: 40, title: "Sample call", about: [], notes: [], fullText: "Hello.", verdict: "stop", reasons: [], todoStates: {}, falseAlarm: false, hungUp: true });
  });
  await page.goto("/call?id=demo-537");
  const button = page.getByRole("button", { name: "Start a real call", exact: true });
  await expect(button).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await button.screenshot({ path: testInfo.outputPath("wrapped.png") });
  await expect(button).toHaveCSS("border-radius", "12px");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => document.documentElement.dataset.textStep = "0");
  await expect(button).toHaveCSS("border-radius", "12px");
});

test("real-call button keeps main dimensions regardless of CSS order", async ({ page }) => {
  await seedSettings(page, {textStep: 0, contrast: "normal"});
  await page.goto("/my-calls");
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
    await db.putCall({ id: "demo-537", demo: true, startTime: "2026-12-20T10:00:00.000Z", length: 40, title: "Sample call", about: [], notes: [], fullText: "Hello.", verdict: "stop", reasons: [], todoStates: {}, falseAlarm: false, hungUp: true });
  });
  await page.goto("/call?id=demo-537");
  const button = page.getByRole("button", {name: "Start a real call", exact: true});
  await expect(button).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  // V5: 20px phone gutters and a 280px laptop button.
  const baseline = [[390, 350], [430, 390], [1366, 280]];
  for (const reversed of [false, true]) {
    if (reversed) {
      // Reappend the actual shared rules, including their media query.
      const rules = await page.evaluate(() => {
        const matching = (rules: CSSRuleList): string[] => Array.from(rules).flatMap(rule => {
          if (rule instanceof CSSStyleRule && rule.selectorText.includes("parts_button")) return [rule.cssText];
          if (rule instanceof CSSMediaRule) {
            const nested = matching(rule.cssRules);
            return nested.length ? [`@media ${rule.conditionText} { ${nested.join("\n")} }`] : [];
          }
          return [];
        });
        return Array.from(document.styleSheets).flatMap(sheet => matching(sheet.cssRules));
      });
      expect(rules.length).toBeGreaterThan(0);
      await page.addStyleTag({ content: rules.join("\n") });
    }
    for (const [width, buttonWidth] of baseline) {
      await page.setViewportSize({ width, height: 768 });
      await expect.poll(async () => button.evaluate(el => {
        if (!el.isConnected) return null;
        const css = getComputedStyle(el);
        if (!css.width) return null;
        return { width: css.width, padding: css.padding, height: css.height, fontSize: css.fontSize };
      }), { message: `width ${width}, reversed order ${reversed}` }).toEqual({
        width: `${buttonWidth}px`, padding: "8px 16px", height: "56px", fontSize: "20px",
      });
    }
  }
  await page.evaluate(() => document.documentElement.dataset.contrast = "high");
    await expect(button).toHaveCSS("background-color", "rgb(31, 92, 70)");
  await expect(button).toHaveCSS("color", "rgb(255, 255, 255)");
});
