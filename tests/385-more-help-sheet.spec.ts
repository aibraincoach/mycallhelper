import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const steps = [
  "Put your phone on speaker.",
  "Turn your phone's volume up.",
  "Put the phone next to this screen.",
  "Make sure this page can use the microphone.",
];

async function openQuiet(page: Page, width = 390, height = 844, textStep = 0) {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep, contrast: "normal" });
  const checks = await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await expect(page.getByTestId("status-quiet")).toBeVisible();
  return checks;
}

async function expectSameCall(page: Page, call: string | null) {
  await expect(page).toHaveURL(/\/listening\?audioSource=script$/);
  await expect(page.getByTestId("listening")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBe(call);
  expect(await page.evaluate(() => window.__myCallHelperScriptOpen)).toBe(1);
}

test("385 More help opens on the same quiet call, with its listening source and checks still running", async ({ page }) => {
  const checks = await openQuiet(page);
  const call = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  expect(call).toBeTruthy();
  await page.getByTestId("quiet-more-help").click();
  await expectSameCall(page, call);
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("ol > li")).toHaveText(steps);
  await say(page, SAMPLE_LINES[0]);
  await expect.poll(() => checks.some((check) => check.text.includes(SAMPLE_LINES[0]))).toBe(true);
  await expect(sheet).toBeVisible();
  await expectSameCall(page, call);
});

test("385 Back to the call, Escape and the scrim close help and return focus; Read all help opens a new tab", async ({ page }) => {
  await openQuiet(page);
  const call = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  const trigger = page.getByRole("button", { name: "More help" });
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  const back = sheet.getByRole("button", { name: "Back to the call" });
  const read = sheet.getByRole("link", { name: "Read all help" });
  await trigger.click();
  await expect(sheet.getByRole("heading", { name: "If I can't hear the call" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(read).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  await back.click();
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.mouse.click(1, 1);
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  const [help] = await Promise.all([page.waitForEvent("popup"), read.click()]);
  await expect(help).toHaveURL(/\/help$/);
  await expectSameCall(page, call);
  await expect(sheet).toBeVisible();
  await help.close();
  await back.click();
  await expect(trigger).toBeFocused();
});

for (const [level, line] of [["careful", SAMPLE_LINES[1]], ["stop", SAMPLE_LINES[4]]] as const) {
  test(`385 ${level} arriving while help is open closes the sheet immediately`, async ({ page }) => {
    await openQuiet(page);
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(sheet).toBeVisible();
    await say(page, line);
    await expect(page.getByTestId(`status-${level}`)).toBeVisible({ timeout: 15_000 });
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.__myCallHelperScriptOpen)).toBe(1);
  });
}

for (const [width, height] of [[320, 568], [700, 900], [1366, 900]] as const) {
  test(`385 help sheet uses the Display form at ${width}x${height} 200%`, async ({ page }, testInfo) => {
    await openQuiet(page, width, height, 4);
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(sheet).toBeVisible();
    const layout = await sheet.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom, scroll: el.scrollHeight, client: el.clientHeight, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
    });
    expect(layout.y).toBeGreaterThanOrEqual(0);
    expect(layout.bottom).toBeLessThanOrEqual(height + 1);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    if (width < 700) {
      expect(layout.x).toBe(0);
      expect(layout.width).toBe(width);
      expect(layout.bottom).toBeCloseTo(height, 0);
      expect(layout.scroll).toBeGreaterThan(layout.client);
    } else {
      expect(layout.width).toBe(480);
      expect(layout.x).toBeCloseTo((width - 480) / 2, 0);
      expect(layout.y + layout.height / 2).toBeCloseTo(height / 2, 0);
    }
    for (const step of await sheet.locator("ol > li").all()) {
      await step.scrollIntoViewIfNeeded();
      await expect(step).toBeInViewport({ ratio: 0.9 });
    }
    await sheet.getByRole("button", { name: "Back to the call" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`385-help-${width}-200.png`) });
  });
}

test("385 pictures: the sheet open over a live quiet call", async ({ page }) => {
  test.setTimeout(120_000);
  for (const [name, width, height, textStep] of [
    ["sheet-390x844-100", 390, 844, 0],
    ["sheet-820x1180-100", 820, 1180, 0],
    ["sheet-320x568-200", 320, 568, 4],
  ] as const) {
    await openQuiet(page, width, height, textStep);
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(sheet).toBeVisible();
    await page.screenshot({ path: proofPath(`385/${name}.png`) });
    if (width === 320) {
      // The bottom of the sheet at 320x568 200%: the button and the link, scrolled into view.
      const read = sheet.getByRole("link", { name: "Read all help" });
      await read.scrollIntoViewIfNeeded();
      await expect(read).toBeInViewport();
      await page.screenshot({ path: proofPath(`385/${name}-bottom.png`) });
    }
  }
});
