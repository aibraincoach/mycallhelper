import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

for (const [width, height, step, contrast] of [[320, 568, 4, "normal"], [390, 844, 0, "normal"], [500, 844, 0, "normal"], [320, 568, 4, "high"]] as const) {
  test(`501 failed-summary button at ${width}x${height}, ${100 + step * 25}%, ${contrast} contrast`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall({
        id: "501-failed-summary", startTime: "2026-12-27T01:00:00.000Z",
        length: 60, title: "Call from the phone company", about: [],
        notes: ["Asked about the account."], fullText: "Asked about the account.",
        verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false,
        hungUp: true, checked: true, summaryFailed: true,
      });
    });
    await page.goto(`${APP}call?id=501-failed-summary`);
    const card = page.getByTestId("summary-failed-card");
    const button = card.getByTestId("show-everything-said");
    await expect(button).toHaveText("Show everything that was said");
    await page.evaluate(() => document.fonts.ready);
    await button.screenshot({ path: testInfo.outputPath("button.png") });
    const fit = await button.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const card = el.parentElement!;
      const cardStyle = getComputedStyle(card);
      const range = document.createRange();
      range.selectNodeContents(el.querySelector("span") ?? el);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0);
      return {
        lines: new Set(lines.map((r) => Math.round(r.top))).size,
        outside: lines.some((r) => r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom),
        width: box.width,
        labelWidth: lines[0].width,
        borderWidth: parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth),
        contentWidth: card.clientWidth - parseFloat(cardStyle.paddingLeft) - parseFloat(cardStyle.paddingRight),
        height: box.height,
        padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft],
        balance: cs.textWrap,
        weight: cs.fontWeight,
        align: cs.textAlign,
      };
    });
    expect(fit.lines === 1).toBe(step === 0);
    await expect.poll(() => button.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe(step === 0 ? "999px" : "24px");
    expect(fit.outside).toBe(false);
    if (width >= 400) {
      expect(fit.width).toBeCloseTo(fit.labelWidth + 48 + fit.borderWidth, 0);
    } else {
      expect(fit.width).toBeCloseTo(fit.contentWidth, 0);
    }
    expect(fit.height).toBeGreaterThanOrEqual(56);
    expect(fit.padding).toEqual(["12px", width >= 400 ? "24px" : "16px", "12px", width >= 400 ? "24px" : "16px"]);
    expect(fit.balance).toBe("balance");
    expect(fit.weight).toBe("700");
    expect(fit.align).toBe("center");
    if (contrast === "high") {
      await page.keyboard.press("Tab");
      await button.focus();
      await expect(button).toBeFocused();
      const ring = await button.evaluate((el) => {
        const cs = getComputedStyle(el);
        return [cs.outlineWidth, cs.outlineStyle, cs.outlineColor, cs.outlineOffset];
      });
      expect(ring).toEqual(["3px", "solid", "rgb(255, 255, 255)", "-5px"]);
      await button.screenshot({ path: testInfo.outputPath("focused-button.png") });
    }
    await button.click();
    await expect(page.getByRole("tab", { name: "Everything said" })).toHaveAttribute("aria-selected", "true");
  });
}
