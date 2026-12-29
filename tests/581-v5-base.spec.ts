import { expect, test } from "./fixtures";
import { readFileSync } from "node:fs";
import postcss from "postcss";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";
import { seedSettings, waitForHydration } from "./helpers";

const sizes = [
  { width: 390, height: 844, textStep: 0 as const },
  { width: 1366, height: 768, textStep: 0 as const },
  { width: 320, height: 568, textStep: 4 as const },
];

for (const { width, height, textStep } of sizes) {
  test(`base comparison on My calls ${width}x${height} at ${100 + textStep * 25}%`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep, contrast: "normal" });
    await page.goto("/my-calls");
    await waitForHydration(page);
    await expect(page.getByTestId("my-calls-screen")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath(`my-calls-${width}x${height}-${100 + textStep * 25}.png`), animations: "disabled" });
  });
}

for (const { width, height, textStep } of sizes) {
  test(`V5 primitives ${width}x${height} at ${100 + textStep * 25}%`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep, contrast: "normal" });
    await page.goto("/dev/v5-base");
    await waitForHydration(page);
    await expect(page.locator("[data-v5-screen]")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const controls = page.locator("main [data-v5-button]");
    await expect(controls).toHaveCount(2);
    const scale = 1 + textStep * 0.25;
    const metrics = await controls.evaluateAll(nodes => nodes.map(node => {
      const css = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      return { height: box.height, width: box.width, radius: css.borderRadius, size: css.fontSize,
        weight: css.fontWeight, font: css.fontFamily, fill: css.backgroundColor, ink: css.color };
    }));
    for (const m of metrics) {
      expect(m.height).toBeGreaterThanOrEqual(56);
      expect(m.width).toBeCloseTo(width < 600 ? width - (width < 360 && textStep >= 3 ? 16 : 40) : 280, 0);
      expect(m.radius).toBe("12px");
      expect(m.size).toBe(`${20 * scale}px`);
      expect(m.weight).toBe("700");
      expect(m.font).toMatch(/^"?Atkinson Hyperlegible Next/);
    }
    expect(metrics[0].fill).toBe("rgb(31, 92, 70)");
    expect(metrics[1].fill).toBe("rgb(255, 255, 255)");
    const card = page.getByTestId("v5-proof-card");
    await expect(card).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(card).toHaveCSS("border-radius", "16px");
    await expect(card).toHaveCSS("padding", width < 360 && textStep >= 3 ? "12px" : "24px");
    await expect(page.locator("[data-v5-note][data-newest=true]")).toHaveCSS("background-color", "rgb(239, 236, 229)");
    await expect(page.locator("[data-v5-note][data-newest=true]")).toHaveCSS("font-weight", "700");
    await expect(page.locator("[data-v5-list-row]")).toHaveCount(4);
    const header = page.getByTestId("top-bar");
    await expect(header).toHaveCSS("height", "72px");
    const textSize = page.getByRole("button", { name: "Text size", exact: true });
    await expect(textSize).toHaveCSS("min-height", "48px");
    await expect(textSize).toHaveCSS("font-size", `${17 * scale}px`);
    await expect(textSize).toHaveText(width === 320 ? "Aa" : "Text size");
    if (width === 320) await expect(header.getByTestId("top-bar-title")).toHaveCount(0);
    else await expect(header.getByTestId("top-bar-title")).toHaveText("My Call Helper");
    await expect(header.getByRole("link", { name: "My Call Helper", exact: true })).toBeVisible();
    const rootStyle = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      formerToken: getComputedStyle(document.documentElement).getPropertyValue("--color-page"),
      font: getComputedStyle(document.body).fontFamily,
    }));
    expect(rootStyle.width).toBeLessThanOrEqual(width);
    expect(rootStyle.formerToken).toBe("");
    expect(rootStyle.font).toMatch(/^"?Atkinson Hyperlegible Next/);
    const textSizes = await page.evaluate(() => {
      const sizes = new Set<number>();
      for (const element of document.querySelectorAll<HTMLElement>("[data-v5-screen] *, [data-v5-header] *")) {
        if (element.closest("[data-v5-legacy]")) continue;
        const css = getComputedStyle(element);
        if (css.visibility !== "visible" || css.display === "none") continue;
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || element.closest('[aria-hidden="true"]')) continue;
        if (Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) {
          sizes.add(parseFloat(css.fontSize));
        }
      }
      return [...sizes].sort((a, b) => a - b);
    });
    expect(textSizes.length).toBeLessThanOrEqual(4);
    expect(textSizes.every(size => [17 * scale, 20 * scale, 26 * scale, (width < 600 ? 34 : 44) * scale].includes(size))).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`v5-base-${width}x${height}-${100 + textStep * 25}.png`), animations: "disabled" });
    await controls.first().focus();
    await expect(controls.first()).toHaveCSS("box-shadow", /rgb\(31, 92, 70\)/);
    await page.screenshot({ path: testInfo.outputPath(`v5-focus-${width}x${height}-${100 + textStep * 25}.png`), animations: "disabled" });
    // The settings controller in the new header opens the existing working sheet.
    await textSize.click();
    await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
    await page.keyboard.press("Escape");
    await expect(textSize).toBeFocused();
  });
}

for (const [textStep, stopSize] of [[0, 52], [1, 65], [2, 78], [3, 80], [4, 80]] as const) {
  test(`V5 phone STOP type at ${100 + textStep * 25}%`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep, contrast: "normal" });
    await page.goto("/dev/v5-base?tone=stop");
    await waitForHydration(page);
    await expect(page.getByTestId("v5-proof-stop-word")).toHaveCSS("font-size", `${stopSize}px`);
    await expect(page.getByTestId("v5-proof-stop-word")).toHaveCSS("font-weight", "800");
    await expect(page.getByTestId("v5-proof-card")).toHaveCSS("background-color", "rgb(180, 35, 24)");
    await expect(page.locator('[data-v5-button="stop-main"]')).toHaveCSS("background-color", "rgb(180, 35, 24)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}

test("V5 careful card and high-contrast controls use the designer tokens", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seedSettings(page, { textStep: 0, contrast: "high" });
  await page.goto("/dev/v5-base?tone=careful");
  await waitForHydration(page);
  const card = page.getByTestId("v5-proof-card");
  await expect(card).toHaveCSS("background-color", "rgb(253, 243, 220)");
  await expect(card).toHaveCSS("color", "rgb(74, 51, 0)");
  await expect(page.locator('main [data-v5-button="plain"]')).toHaveCSS("border-color", "rgb(0, 0, 0)");
  expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe("rgb(0, 0, 0)");
});


test("V5 busy button retains its size, changes words, and stays focusable", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/dev/v5-base");
  await waitForHydration(page);
  const main = page.locator('main [data-v5-button="main"]');
  const before = await main.boundingBox();
  await page.goto("/dev/v5-base?busy=true");
  await waitForHydration(page);
  await expect(main).toHaveText("Starting…");
  await expect(main).toHaveAttribute("aria-busy", "true");
  const after = await main.boundingBox();
  expect(after?.width).toBe(before?.width);
  expect(after?.height).toBe(before?.height);
  await main.focus();
  await expect(main).toBeFocused();
  const url = page.url();
  // Force the real pointer click through aria-disabled so the component's
  // event guard is tested, then ensure the original action did not navigate.
  await main.click({ force: true });
  await expect(main).toHaveText("Starting…");
  await expect(page).toHaveURL(url);
  expect(await main.evaluate(element => !element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })))).toBe(true);
});


test("every legacy stylesheet rule survives the browser parser", async ({ page }) => {
  const source = readFileSync("app/v5-legacy.css", "utf8");
  const ast = postcss.parse(source);
  let expectedRules = 0;
  const selectors: { line: number; selector: string }[] = [];
  ast.walk(node => {
    if (node.type === "rule" || node.type === "atrule") expectedRules++;
    const parent = node.parent;
    const inKeyframes = parent?.type === "atrule" && "name" in parent && typeof parent.name === "string" && parent.name.endsWith("keyframes");
    if (node.type === "rule" && !inKeyframes) {
      selectors.push({ line: node.source?.start?.line ?? 0, selector: node.selector });
    }
  });
  const parsed = await page.evaluate(({ source, selectors }) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(source);
    const count = (rules: CSSRuleList): number => Array.from(rules).reduce((sum, rule) =>
      sum + 1 + ("cssRules" in rule ? count((rule as CSSGroupingRule).cssRules) : 0), 0);
    const invalid = selectors.filter(({ selector }) => {
      const check = new CSSStyleSheet();
      try { check.insertRule(`${selector} { color: black; }`); return false; }
      catch { return true; }
    });
    return { count: count(sheet.cssRules), invalid };
  }, { source, selectors });
  expect(parsed.invalid, "source selectors rejected by the browser").toEqual([]);
  expect(parsed.count, "all CSSOM rules, including nested media and keyframes").toBe(expectedRules);
});

test("outer document cannot scroll on the listening screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page);
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").last()).toBeVisible();
  const outer = await page.evaluate(() => {
    document.scrollingElement?.scrollTo(0, 1000);
    return {
      html: getComputedStyle(document.documentElement).overflowY,
      body: getComputedStyle(document.body).overflowY,
      scrollTop: document.scrollingElement?.scrollTop,
    };
  });
  expect(outer).toEqual({ html: "hidden", body: "hidden", scrollTop: 0 });
});
