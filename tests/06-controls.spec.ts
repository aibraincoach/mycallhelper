import { expect, test } from "./fixtures";
import { APP, proofPath, visibleButtonNames } from "./helpers";

test("every rendered control does what its label says", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(APP);
  await expect(page.getByTestId("top-bar")).toBeVisible();

  // From slice 03, My calls has exactly two links with no helper set: "Add a
  // helper" and "How to use this". Both are exercised in 13-welcome.spec.ts.
  await expect(page.getByTestId("helper-line")).toHaveText("No helper set up. Add a helper");
  const links = await page.locator("a").allInnerTexts();
  expect(links.map((text) => text.trim())).toEqual(["Add a helper", "Try a sample call", "How to use this"]);

  // Slice 41 step 1 (S3): the bar has one "Aa" button at every width, then (from
  // slice 07 wave A) the start card's "Start listening". Nothing else. (Visible text;
  // the button's accessible name is "Text size and contrast".)
  expect(await visibleButtonNames(page)).toEqual(["Aa", "Start listening"]);

  // "Aa" opens the three readability controls, in order.
  const wideTrigger = page.getByRole("button", { name: "Text size and contrast" });
  await wideTrigger.click();
  await expect(wideTrigger).toHaveAttribute("aria-expanded", "true");
  expect(await visibleButtonNames(page)).toEqual([
    "Aa",
    "Smallest text",
    "Bigger text",
    "High contrast: Off",
    "Start listening",
  ]);

  // Bigger text raises the step; Smaller text becomes available.
  await page.getByRole("button", { name: "Bigger text", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "1");
  await expect(page.getByRole("button", { name: "Smaller text", exact: true })).toBeEnabled();

  // Smaller text lowers it again; the bottom end is disabled and says why.
  await page.getByRole("button", { name: "Smaller text", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "0");
  await expect(page.getByRole("button", { name: "Smallest text", exact: true })).toBeDisabled();

  // High contrast really switches the look, and says which state it is in.
  await page.getByRole("button", { name: "High contrast: Off", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  const highContrast = page.getByRole("button", { name: "High contrast: On", exact: true });
  await expect(highContrast).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");

  // Drive to the top end: the top label changes and disables.
  for (let press = 0; press < 4; press += 1) {
    await page.getByRole("button", { name: "Bigger text", exact: true }).click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "4");
  await expect(page.getByRole("button", { name: "Biggest text", exact: true })).toBeDisabled();

  await page.screenshot({ path: proofPath("06-controls-wide-top-end.png"), fullPage: true });

  // A press outside closes the sheet.
  await page.mouse.click(5, 400);
  await expect(wideTrigger).toHaveAttribute("aria-expanded", "false");

  // Phone: the same button opens the same three controls, and they work.
  await page.setViewportSize({ width: 360, height: 780 });
  const trigger = page.getByRole("button", { name: "Text size and contrast" });
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Biggest text", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Smaller text", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "3");

  await page.getByRole("button", { name: "High contrast: On", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "normal");
  await expect(page.getByRole("button", { name: "High contrast: Off", exact: true })).toBeVisible();

  await page.screenshot({ path: proofPath("06-controls-folded-open.png"), fullPage: true });

  // Escape closes the panel again — no control is left doing nothing.
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});
