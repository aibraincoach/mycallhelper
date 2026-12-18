import { expect, test } from "./fixtures";
import { APP, overlaps, proofPath, readBarMetrics, seedSettings } from "./helpers";

// Slice 41 step 1 (S3): one "Aa" button at every width opens the three controls.
const VIEWPORTS = [
  { name: "1180x820", width: 1180, height: 820, folded: true, triggerName: "Text size, contrast, and language" },
  { name: "820x1180", width: 820, height: 1180, folded: true, triggerName: "Text size, contrast, and language" },
  {
    name: "360x780",
    width: 360,
    height: 780,
    folded: true,
    triggerName: "Text size, contrast, and language",
  },
];

const STEPS = [
  { step: 0, percent: "100", scale: 1 },
  { step: 4, percent: "200", scale: 2 },
];

const CONTRASTS = ["normal", "high"] as const;

for (const viewport of VIEWPORTS) {
  for (const step of STEPS) {
    for (const contrast of CONTRASTS) {
      test(`layout holds at ${viewport.name}, ${step.percent}%, contrast ${contrast}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await seedSettings(page, { textStep: step.step, contrast });
        await page.goto(APP);

        await expect(page.getByTestId("top-bar")).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-text-step", String(step.step));
        await expect(page.locator("html")).toHaveAttribute("data-contrast", contrast);

        if (viewport.folded) {
          const trigger = page.getByRole("button", { name: viewport.triggerName! });
          await expect(trigger).toBeVisible();
          await expect(trigger).toHaveAccessibleName(viewport.triggerName!);
          await trigger.click();
          await expect(trigger).toHaveAttribute("aria-expanded", "true");
        }

        const expectedSmall = step.step === 0 ? "Smallest text" : "Smaller text";
        const expectedBig = step.step === 4 ? "Biggest text" : "Bigger text";
        // The control's visible words still say which state it is in.
        const expectedContrast = `High contrast: ${contrast === "high" ? "On" : "Off"}`;
        for (const name of [expectedSmall, expectedBig]) {
          await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
        }
        // Slice 25 (issue 104): High contrast is a switch; its state is aria-checked.
        const contrastSwitch = page.getByRole("switch", { name: "High contrast", exact: true });
        await expect(contrastSwitch).toBeVisible();
        await expect(contrastSwitch).toHaveAttribute("aria-checked", contrast === "high" ? "true" : "false");

        const metrics = await readBarMetrics(page);

        // No horizontal scrolling anywhere.
        expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth);

        // The bar is exactly 60px and its own text stays 18px at every step.
        expect(metrics.barHeight).toBeCloseTo(60, 0);
        expect(metrics.titleFontSize).toBeCloseTo(18, 0);

        // Body text is 22px at 100% and 44px at 200%.
        expect(metrics.bodyFontSize).toBeCloseTo(22 * step.scale, 0);

        // The bar's own content is not clipped.
        expect(metrics.barScrollWidth).toBeLessThanOrEqual(metrics.barClientWidth + 1);

        // Contrast palette is really applied.
        if (contrast === "high") {
          expect(metrics.background).toBe("rgb(255, 255, 255)");
          expect(metrics.color).toBe("rgb(0, 0, 0)");
        }

        // The fold button is present only in the folded layout, inside the bar,
        // and is itself at least 44x44.
        if (viewport.folded) {
          expect(metrics.trigger).not.toBeNull();
          const trigger = metrics.trigger!;
          expect(trigger.width).toBeGreaterThanOrEqual(44);
          expect(trigger.height).toBeGreaterThanOrEqual(44);
          expect(trigger.inBar).toBe(true);
        } else {
          expect(metrics.trigger).toBeNull();
        }

        // Exactly the three readability controls are visible, in the required order.
        expect(metrics.controls.map((control) => control.name)).toEqual([
          expectedSmall,
          expectedBig,
          expectedContrast,
        ]);

        for (const control of metrics.controls) {
          // Every control is at least 44x44.
          expect(control.width).toBeGreaterThanOrEqual(44);
          expect(control.height).toBeGreaterThanOrEqual(44);
          // Nothing overflows the viewport horizontally.
          expect(control.left).toBeGreaterThanOrEqual(0);
          expect(control.right).toBeLessThanOrEqual(metrics.innerWidth);
          if (!viewport.folded) {
            // Inline controls live inside the 60px bar.
            expect(control.inBar).toBe(true);
          }
        }

        // No two controls overlap.
        for (let i = 0; i < metrics.controls.length; i += 1) {
          for (let j = i + 1; j < metrics.controls.length; j += 1) {
            expect(overlaps(metrics.controls[i], metrics.controls[j])).toBe(false);
          }
        }

        // The disabled end labels say why.
        if (step.step === 0) {
          await expect(page.getByRole("button", { name: "Smallest text" })).toBeDisabled();
        }
        if (step.step === 4) {
          await expect(page.getByRole("button", { name: "Biggest text" })).toBeDisabled();
        }

        await page.screenshot({
          path: proofPath(
            `03-readability-${viewport.name}-${step.percent}-${contrast}.png`,
          ),
          fullPage: true,
        });
      });
    }
  }
}
