import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";

// Item 8 (board Missing-C frame 9): the Display sheet. Phone: bottom sheet with grab handle,
// Display title, round ×, Text size with −/+ round buttons and the muted value, High contrast
// toggle, Language row, thin dividers. Laptop: the same content as a centred dialog, max-width
// 480, radius 16, page dimmed behind it. Esc closes it and focus returns to Aa.
for (const vp of [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1440, height: 900 },
]) {
  test(`item 8 ${vp.name}: Display sheet rows, Esc closes and focus returns to Aa`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const trigger = page.getByTestId("text-size-trigger");
    await trigger.click();
    const sheet = page.getByTestId("readability-controls");
    await expect(sheet).toHaveAttribute("data-open", "true");
    await expect(sheet).toHaveAttribute("role", "dialog");
    await expect(sheet).toContainText("Text size");
    await expect(page.getByTestId("display-close")).toBeVisible();
    await expect(sheet).toContainText("Text size");
    await expect(page.getByTestId("text-size-value")).toHaveText("Size 1 of 5");
    await page.getByRole("button", { name: "Bigger" }).click();
    await expect(page.getByTestId("text-size-value")).toHaveText("Size 2 of 5");
    await expect(sheet).toContainText("High contrast");
    await expect(page.getByTestId("high-contrast-switch")).toBeVisible();
    // Item 8 (planner): fr/es un-offered until reviewed (#308); English only -> no dead row.
    await expect(page.getByTestId("language-row")).toHaveCount(0);
    const m = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const backdrop = document.querySelector<HTMLElement>('[data-testid="display-backdrop"]')!;
      const sb = getComputedStyle(backdrop);
      const br = backdrop.getBoundingClientRect();
      return {
        width: Math.round(r.width), radius: cs.borderTopLeftRadius, top: Math.round(r.top), bottom: Math.round(r.bottom),
        centreX: Math.abs(r.left + r.width / 2 - window.innerWidth / 2),
        centreY: Math.abs(r.top + r.height / 2 - window.innerHeight / 2),
        backdropDisplay: sb.display, backdropBg: sb.backgroundColor,
        backdropCovers: br.left <= 0 && br.top <= 0 && br.right >= innerWidth && br.bottom >= innerHeight,
        inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
      };
    });
    expect(m.backdropDisplay).not.toBe("none");
    expect(m.backdropCovers).toBe(true);
    expect(m.backdropBg).not.toBe("rgba(0, 0, 0, 0)");
    expect(m.inView).toBe(true);
    if (vp.name === "laptop") {
      expect(m.width).toBe(480);
      expect(m.radius).toBe("16px");
      expect(m.centreX).toBeLessThanOrEqual(1);
      expect(m.centreY).toBeLessThanOrEqual(1);
    } else {
      expect(m.bottom, "phone bottom sheet sits on the bottom edge").toBeGreaterThanOrEqual(vp.height - 1);
      expect(m.width).toBe(390);
    }
    // Back to the default step for the proof shot ("Smallest").
    await page.getByRole("button", { name: "Smaller" }).click();
    await expect(page.getByTestId("text-size-value")).toHaveText("Size 1 of 5");
    // The − button is now disabled and focus fell to the page; Esc must still return focus to Aa.
    await page.waitForTimeout(200);
    await page.screenshot({ path: proofPath(`item8/${vp.name}-display.png`) });
    // Esc closes it and focus returns to Aa.
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveAttribute("data-open", "false");
    await expect(trigger).toBeFocused();
  });

  test(`item 8 ${vp.name}: the round × closes it and focus returns to Aa`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    const trigger = page.getByTestId("text-size-trigger");
    await trigger.click();
    await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
    await page.getByTestId("display-close").click();
    await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "false");
    await expect(trigger).toBeFocused();
  });
}


test("item 8: focus stays inside the dialog; backdrop click closes; 200% scrolls inside the sheet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByTestId("text-size-trigger").click();
  const sheet = page.getByTestId("readability-controls");
  await expect(sheet).toHaveAttribute("data-open", "true");
  // Focus trap: Tab from the last control wraps to the first; Shift+Tab from the first wraps back.
  const close = page.getByTestId("display-close");
  const plus = page.getByRole("button", { name: "Bigger" });
  await plus.focus();
  await page.keyboard.press("Tab");
  const inSheet = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="readability-controls"]'));
  expect(inSheet, "Tab keeps focus inside the dialog").toBe(true);
  await close.focus();
  await page.keyboard.press("Shift+Tab");
  const inSheet2 = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="readability-controls"]'));
  expect(inSheet2, "Shift+Tab keeps focus inside the dialog").toBe(true);
  // Backdrop click closes the dialog.
  await page.getByTestId("display-backdrop").click({ position: { x: 10, y: 10 } });
  await expect(sheet).toHaveAttribute("data-open", "false");

  // 390x844 at 200%: the sheet scrolls inside itself, nothing clipped sideways, shot for the planner.
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByTestId("text-size-trigger").click();
  await expect(sheet).toHaveAttribute("data-open", "true");
  const m = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
    const scroller = document.querySelector<HTMLElement>('[data-testid="display-scroll"]')!;
    const cs = getComputedStyle(scroller);
    const r = el.getBoundingClientRect();
    return {
      overflowY: cs.overflowY,
      scrollable: scroller.scrollHeight >= scroller.clientHeight,
      clippedX: el.scrollWidth - el.clientWidth,
      inView: r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5,
    };
  });
  expect(m.overflowY).toMatch(/auto|scroll/);
  expect(m.clippedX, "nothing clipped sideways at 200%").toBeLessThanOrEqual(1);
  expect(m.inView).toBe(true);
  await page.waitForTimeout(200);
  await page.screenshot({ path: proofPath("item8/phone-200-display.png") });
});
