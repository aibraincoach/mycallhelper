import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath } from "./helpers";

test("text size and high contrast survive a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(MY_CALLS);

  // Start from the defaults.
  await page.evaluate(() => window.localStorage.removeItem("mch.settings"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "0");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "normal");
  await page.screenshot({ path: proofPath("04-settings-before-reload.png"), fullPage: true });

  // Slice 41 step 1: the controls are behind the "Aa" button at every width.
  await page.getByRole("button", { name: "Text size, contrast, and language" }).click();
  await page.getByRole("button", { name: "Bigger text" }).click();
  await page.getByRole("button", { name: "Bigger text" }).click();
  await page.getByRole("switch", { name: "High contrast" }).click();

  await expect(page.locator("html")).toHaveAttribute("data-text-step", "2");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");

  await page.reload();

  // Same step and contrast after the reload.
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "2");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await page.getByRole("button", { name: "Text size, contrast, and language" }).click();
  await expect(page.getByRole("switch", { name: "High contrast" })).toHaveAttribute("aria-checked", "true");

  const fontSize = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.body).fontSize),
  );
  expect(fontSize).toBeCloseTo(22 * 1.5, 0);

  await page.screenshot({ path: proofPath("04-settings-after-reload.png"), fullPage: true });
});
