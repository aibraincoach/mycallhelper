import { expect, test } from "./fixtures";
import { APP, proofPath, visibleButtonNames } from "./helpers";

test("every rendered control does what its label says", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(APP);
  await expect(page.getByTestId("top-bar")).toBeVisible();

  // From slice 03, My calls has exactly two links with no helper set: "Add a
  // helper" and "How to use this". Both are exercised in 13-welcome.spec.ts.
  await expect(page.getByTestId("helper-line")).toContainText("Add someone to call for help");
  const links = await page.locator("a").allInnerTexts();
  // Warm boards (issue 236): the brown "Someone to call for help" row ("+ Add someone to call for help") is the first link.
  const trimmed = links.map((text) => text.replace(/\s+/g, " ").trim());
  expect(trimmed.some((t) => t.includes("Add someone to call for help"))).toBe(true);
  expect(trimmed).toContain("Try a sample call");
  expect(trimmed).toContain("How to use this");

  // Slice 41 step 1 (S3): the bar has one "Aa" button at every width, then (from
  // slice 07 wave A) the start card's "Start listening". Nothing else. (Visible text;
  // the button's accessible name is "Text size, contrast, and language".)
  expect(await visibleButtonNames(page)).toEqual(["Aa", "Start listening"]);

  // "Aa" opens the three readability controls, in order.
  const wideTrigger = page.getByRole("button", { name: "Text size, contrast, and language" });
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
  // Slice 25 (issue 104): a switch named "High contrast"; its state is aria-checked.
  const highContrast = page.getByRole("switch", { name: "High contrast", exact: true });
  await expect(highContrast).toHaveAttribute("aria-checked", "false");
  await expect(highContrast).toHaveText("High contrast: Off");
  await highContrast.click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await expect(highContrast).toHaveAttribute("aria-checked", "true");
  await expect(highContrast).toHaveText("High contrast: On");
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
  const trigger = page.getByRole("button", { name: "Text size, contrast, and language" });
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Biggest text", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Smaller text", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "3");

  await page.getByRole("switch", { name: "High contrast", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "normal");
  await expect(page.getByRole("switch", { name: "High contrast", exact: true })).toHaveAttribute("aria-checked", "false");

  await page.screenshot({ path: proofPath("06-controls-folded-open.png"), fullPage: true });

  // Escape closes the panel again — no control is left doing nothing.
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

// PR 151 review, blocker 1: Escape from inside the Aa sheet puts focus back on "Aa".
for (const size of [
  { id: "ipad", width: 1180, height: 820 },
  { id: "phone", width: 360, height: 780 },
]) {
  test(`Escape inside the Aa sheet returns focus to Aa (${size.id})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(APP);
    const trigger = page.getByRole("button", { name: "Text size, contrast, and language" });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    // Tab into the sheet: the first control that can take focus.
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.querySelector("#readability-controls")?.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  });
}

// PR 151 review, blocker 2: a disabled control keeps 7:1 text (no opacity), in normal and high contrast.
for (const contrast of ["normal", "high"] as const) {
  test(`disabled "Smallest text" keeps 7:1 at step 0 (${contrast})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(APP);
    if (contrast === "high") {
      await page.getByRole("button", { name: "Text size, contrast, and language" }).click();
      await page.getByRole("switch", { name: "High contrast", exact: true }).click();
      await page.keyboard.press("Escape");
    }
    await page.getByRole("button", { name: "Text size, contrast, and language" }).click();
    const smallest = page.getByRole("button", { name: "Smallest text", exact: true });
    await expect(smallest).toBeDisabled();
    const ratio = await smallest.evaluate((el) => {
      const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      // The colour shown: opacity on the element or any parent fades it, so none is allowed.
      let node: Element | null = el;
      let opacity = 1;
      while (node) {
        opacity *= Number(getComputedStyle(node).opacity);
        node = node.parentElement;
      }
      let bgEl: Element | null = el;
      let bg = [255, 255, 255];
      while (bgEl) {
        const c = parse(getComputedStyle(bgEl).backgroundColor);
        if (c.length === 3 || (c.length === 4 && c[3] > 0.99)) {
          bg = c.slice(0, 3);
          break;
        }
        bgEl = bgEl.parentElement;
      }
      const fg = parse(getComputedStyle(el).color).slice(0, 3).map((v, i) => v * opacity + bg[i] * (1 - opacity));
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(7);
  });
}
