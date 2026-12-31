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
  await expect(sheet.locator("ol > li > span:last-child")).toHaveText(steps);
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
      const sc = el.querySelector<HTMLElement>('[data-testid="help-scroll"]')!;
      return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom, scroll: sc.scrollHeight, client: sc.clientHeight, scrollWidth: sc.scrollWidth, clientWidth: sc.clientWidth, sheetOverflow: el.scrollHeight - el.clientHeight };
    });
    expect(layout.y).toBeGreaterThanOrEqual(0);
    expect(layout.bottom).toBeLessThanOrEqual(height + 1);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    // The sheet itself never scrolls: the inner area does.
    expect(layout.sheetOverflow).toBeLessThanOrEqual(1);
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
      // The bottom of the sheet at 320x568 200%: the link reached and the pill gone (the pinned
      // Back button stays at the bottom).
      const read = sheet.getByRole("link", { name: "Read all help" });
      await read.scrollIntoViewIfNeeded();
      await expect(read).toBeInViewport();
      await expect(sheet.locator('[data-testid="more-below"]')).toHaveAttribute("data-shown", "false");
      await page.waitForTimeout(300);
      await page.screenshot({ path: proofPath(`385/${name}-bottom.png`) });
    }
  }
});

// Designer review of e7041eb (comment 8112351519): only while the content is taller than the
// sheet, "Back to the call" is pinned at the bottom (12px above the sheet's bottom edge plus
// the safe area) and the title, the steps and "Read all help" scroll above it with the usual
// "More below" pill and white fade 12px above the pinned button. Where everything fits,
// nothing changes: no pin line and no pill.
test("385 pinned Back, the More below pill, and every word reachable at 320x568, 667x375 and 844x390", async ({ page }) => {
  test.setTimeout(420_000);
  for (const [width, height] of [[320, 568], [667, 375], [844, 390]] as const) {
    for (const step of [0, 1, 2, 3, 4]) {
      const cell = `${width}x${height} ${100 + step * 25}%`;
      await openQuiet(page, width, height, step);
      await page.getByTestId("quiet-more-help").click();
      const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
      await expect(sheet).toBeVisible();
      const back = sheet.getByRole("button", { name: "Back to the call" });
      const pill = sheet.locator('[data-testid="more-below"][data-shown="true"] button');

      await expect(back).toBeInViewport({ratio:1});
      const sc=sheet.getByTestId("help-scroll");
      const overflow=await sc.evaluate(el=>el.scrollHeight>el.clientHeight+1);
      if(overflow) {await expect(pill).toBeVisible(); await pill.click(); await expect.poll(()=>sc.evaluate(el=>el.scrollTop)).toBeGreaterThan(0); await expect(pill).toHaveCount(0);}
      for(const step of await sc.locator("ol > li").all()) {
        await step.scrollIntoViewIfNeeded();
        await expect(step).toBeInViewport();
        await expect(back).toBeInViewport({ratio:1});
      }
      const link=sc.getByRole("link",{name:"Read all help"});
      await link.scrollIntoViewIfNeeded();
      await expect(link).toBeInViewport();
      await expect(back).toBeInViewport({ratio:1});
      await expect(pill).toHaveCount(0);

      // Tab order still loops inside the sheet.
      const title = sheet.getByRole("heading", { name: "If I can't hear the call" });
      await title.focus();
      const names: string[] = [];
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        const focused = await page.evaluate(() => {
          const a = document.activeElement as HTMLElement | null;
          const sheetEl = document.querySelector('[data-testid="listening-help-sheet"]');
          return { inside: !!a && !!sheetEl && sheetEl.contains(a), name: a?.textContent?.trim() ?? "" };
        });
        expect(focused.inside, `${cell}: Tab ${i + 1} stays inside the sheet`).toBe(true);
        names.push(focused.name);
      }
      expect(names, `${cell}: Tab reaches both controls`).toContain("Back to the call");
      expect(names, `${cell}: Tab reaches both controls`).toContain("Read all help");
    }
  }
});

for (const [width, height, step] of [[667, 375, 0], [844, 390, 1], [844, 390, 4]] as const) {
  test(`385 sideways pinned row ${width}x${height} ${100 + step * 25}%`, async ({ page }, testInfo) => {
    await openQuiet(page, width, height, step);
    const call = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    const pin = sheet.getByTestId("help-pin");
    const back = pin.getByRole("button", { name: "Back to the call" });
    const scroll=sheet.getByTestId("help-scroll");
    const read = scroll.getByRole("link", { name: "Read all help" });
    await expect(back).toBeInViewport({ratio:1});
    await read.scrollIntoViewIfNeeded();
    await expect(read).toBeInViewport();
    await expect(back).toBeInViewport({ratio:1});
    expect(await back.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(56);
    await page.screenshot({ path: testInfo.outputPath(`hs-${width}x${height}-${100 + step * 25}.png`) });
    const [help] = await Promise.all([page.waitForEvent("popup"), read.click()]);
    await expect(help).toHaveURL(/\/help$/);
    await expectSameCall(page, call);
    await expect(sheet).toBeVisible();
    await help.close();
  });
}

test("385 the pin line stays 1px in forced colors", async ({ page }) => {
  await openQuiet(page, 320, 568, 4);
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet.getByTestId("help-pin")).toBeVisible();
  await page.emulateMedia({ forcedColors: "active" });
  const line = await sheet.getByTestId("help-pin").evaluate((pin) => parseFloat(getComputedStyle(pin).borderTopWidth));
  expect(line, "pin line stays 1px in forced colors").toBe(1);
});

test("385 pinned at 320x568 200%: STOP arriving closes the sheet at once", async ({ page }) => {
  await openQuiet(page, 320, 568, 4);
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("help-pin")).toBeVisible();
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await expect(sheet).toHaveCount(0);
  expect(await page.evaluate(() => window.__myCallHelperScriptOpen)).toBe(1);
});

test("385 focus stays on Back when the sheet pins or unpins", async ({ page }) => {
  // Fits at 100% (unpinned), then 200% makes the content taller than the sheet: it pins.
  await openQuiet(page, 320, 568, 0);
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("help-pin")).toBeVisible();
  const back = sheet.getByRole("button", { name: "Back to the call" });
  await back.focus();
  await expect(back).toBeFocused();
  await page.evaluate(() => document.documentElement.setAttribute("data-text-step", "4"));
  await expect(sheet.getByTestId("help-pin")).toBeVisible();
  await expect(back).toBeFocused();

  // Pinned at 200%, then 100% unpins: focus stays on Back the other way too.
  await openQuiet(page, 320, 568, 4);
  await page.getByTestId("quiet-more-help").click();
  const sheet2 = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet2).toBeVisible();
  await expect(sheet2.getByTestId("help-pin")).toBeVisible();
  const back2 = sheet2.getByRole("button", { name: "Back to the call" });
  await back2.focus();
  await expect(back2).toBeFocused();
  await page.evaluate(() => document.documentElement.setAttribute("data-text-step", "0"));
  await expect(sheet2.getByTestId("help-pin")).toBeVisible();
  await expect(back2).toBeFocused();
});
