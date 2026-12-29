import { expect, test } from "./fixtures";
import { MY_CALLS, proofPath, seedSettings } from "./helpers";

// The V5 top bar opens the shared Text size dialog at every width.
const VIEWPORTS = [
  { name: "1180x820", width: 1180, height: 820 },
  { name: "820x1180", width: 820, height: 1180 },
  { name: "360x780", width: 360, height: 780 },
];

for (const viewport of VIEWPORTS) for (const step of [0, 4]) for (const contrast of ["normal", "high"] as const) {
  test(`V5 layout holds at ${viewport.name}, ${100 + step * 25}%, contrast ${contrast}`, async ({ page }) => {
    const scale = 1 + step / 4;
    await page.setViewportSize(viewport);
    await seedSettings(page, { textStep: step, contrast });
    await page.goto(MY_CALLS);
    const header = page.getByTestId("top-bar");
    await expect(header).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-text-step", String(step));
    await expect(page.locator("html")).toHaveAttribute("data-contrast", contrast);
    const trigger = page.getByTestId("text-size-trigger");
    await expect(trigger).toHaveAccessibleName("Text size");
    const triggerBox = (await trigger.boundingBox())!;
    expect(triggerBox.width).toBeGreaterThanOrEqual(48);
    expect(triggerBox.height).toBeGreaterThanOrEqual(48);
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    const sheet = page.getByTestId("readability-controls");
    const smaller = sheet.getByRole("button", { name: "Smaller", exact: true });
    const bigger = sheet.getByRole("button", { name: "Bigger", exact: true });
    const done = sheet.getByRole("button", { name: "Done", exact: true });
    const contrastSwitch = sheet.getByRole("switch", { name: "High contrast", exact: true });
    await expect(contrastSwitch).toHaveAttribute("aria-checked", contrast === "high" ? "true" : "false");
    for (const action of [smaller, bigger, done]) {
      await expect(action).toBeVisible();
      expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(56);
      await expect(action).toHaveCSS("font-size", `${20 * scale}px`);
    }
    await expect(smaller).toHaveAttribute("data-v5-button", "plain");
    await expect(bigger).toHaveAttribute("data-v5-button", "plain");
    await expect(done).toHaveAttribute("data-v5-button", "main");
    await expect(sheet.getByTestId("text-size-value")).toHaveText(`Size ${step + 1} of 5`);

    const layout = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('[data-testid="top-bar"]')!;
      const title = bar.querySelector<HTMLElement>('[data-testid="top-bar-title"]');
      const body = getComputedStyle(document.body);
      const sheet = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
      const controls = [...sheet.querySelectorAll('button:not([tabindex="-1"])')].map(el => ({
        label: (el.getAttribute("aria-label") || el.textContent || "").trim(), rect: el.getBoundingClientRect().toJSON() }));
      return { x: document.documentElement.scrollWidth - innerWidth, width: innerWidth,
        headerHeight: bar.getBoundingClientRect().height, headerOverflow: bar.scrollWidth - bar.clientWidth,
        titleSize: title && title.getClientRects().length ? parseFloat(getComputedStyle(title).fontSize) : null,
        bodySize: parseFloat(body.fontSize), ink: body.color, background: body.backgroundColor, controls };
    });
    expect(layout.x).toBeLessThanOrEqual(0);
    expect(layout.headerHeight).toBe(72);
    expect(layout.headerOverflow).toBeLessThanOrEqual(1);
    if (layout.titleSize !== null) expect(layout.titleSize).toBe(20 * scale);
    expect(layout.bodySize).toBe(20 * scale);
    if (contrast === "high") {
      expect(layout.background).toBe("rgb(246, 244, 239)");
      expect(layout.ink).toBe("rgb(0, 0, 0)");
    }
    for (const control of layout.controls) {
      expect(control.rect.width, control.label).toBeGreaterThanOrEqual(48);
      expect(control.rect.height, control.label).toBeGreaterThanOrEqual(48);
      expect(control.rect.left, control.label).toBeGreaterThanOrEqual(0);
      expect(control.rect.right, control.label).toBeLessThanOrEqual(layout.width + .5);
    }
    for (let i = 0; i < layout.controls.length; i++) for (let j = i + 1; j < layout.controls.length; j++) {
      const a = layout.controls[i], b = layout.controls[j];
      expect(a.rect.left < b.rect.right && a.rect.right > b.rect.left && a.rect.top < b.rect.bottom && a.rect.bottom > b.rect.top,
        `${a.label} and ${b.label}`).toBe(false);
    }
    // At either endpoint the still-reachable control explains why it cannot grow/shrink.
    const limit = step === 0 ? smaller : bigger;
    await expect(limit).toBeEnabled();
    await limit.click();
    await expect(sheet.getByTestId("text-size-limit")).toHaveText(step === 0 ? "This is the smallest size." : "This is the largest size.");
    await expect(page.locator("html")).toHaveAttribute("data-text-step", String(step));
    await page.screenshot({ path: proofPath(`03-readability-${viewport.name}-${100 + step * 25}-${contrast}.png`), fullPage: true });
    await done.click();
    await expect(trigger).toBeFocused();
  });
}
