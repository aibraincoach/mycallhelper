import { expect, test, type Page } from "@playwright/test";
import { mintInviteToken } from "../lib/server/helper-email/consent";
import { seedSettings } from "./helpers";

const SECRET = "playwright-test-session-secret";
function link(action: "agree" | "stop", person = "Sarah", age = 0) {
  const token = mintInviteToken({ email: "helper@example.test", helperName: "Helper", personFirstName: person }, Date.now() - age, SECRET);
  return `/helper/confirm#t=${encodeURIComponent(token)}&a=${action}`;
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await page.reload();
}

test("V5 helper sees a plain brand, Text size only, and a fixed main-lowest pair", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(link("agree"));
  const yes = page.getByTestId("helper-confirm-yes");
  const no = page.getByTestId("helper-confirm-no");
  await expect(yes).toHaveAttribute("data-v5-button", "main");
  await expect(no).toHaveAttribute("data-v5-button", "plain");
  const bar = page.getByTestId("top-bar");
  await expect(bar.locator("a")).toHaveCount(0);
  await expect(bar.getByTestId("top-bar-title")).toBeVisible();
  await expect(bar.getByRole("button", { name: "Text size" })).toBeVisible();
  const a = (await yes.boundingBox())!;
  const b = (await no.boundingBox())!;
  expect(a.y - (b.y + b.height)).toBeCloseTo(16, 0);
  expect(844 - a.y - a.height).toBeLessThanOrEqual(25);
});

test("loading waits 400ms; sending and retry keep the same layout and answer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let finishCheck!: () => void;
  const check = new Promise<void>(resolve => { finishCheck = resolve; });
  await page.route("**/api/helper-email/check-link", async route => {
    await check;
    await route.fulfill({ json: { ok: true, personFirstName: "Sarah" } });
  });
  const answers: string[] = [];
  let fail!: () => void;
  const heldAnswer = new Promise<void>(resolve => { fail = resolve; });
  await page.route("**/api/helper-email/confirm", async route => {
    answers.push(route.request().postDataJSON().action);
    if (answers.length === 1) {
      await heldAnswer;
      await route.fulfill({ status: 503, json: { ok: false } });
    } else await route.fulfill({ json: { ok: true } });
  });
  await page.goto(link("agree"));
  await expect(page.getByText("One moment, please.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(0);
  finishCheck();
  const yes = page.getByTestId("helper-confirm-yes");
  const no = page.getByTestId("helper-confirm-no");
  await expect(yes).toBeVisible();
  const before = [await yes.boundingBox(), await no.boundingBox()];
  await no.click();
  await expect(no).toHaveText("Saving…");
  await expect(no).toHaveAttribute("aria-disabled", "true");
  await expect(yes).toHaveAttribute("aria-disabled", "true");
  expect([await yes.boundingBox(), await no.boundingBox()]).toEqual(before);
  await yes.evaluate((el: HTMLButtonElement) => el.click());
  expect(answers).toEqual(["stop"]);
  fail();
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-failed").locator("xpath=ancestor::*[@data-v5-card]")).toHaveCount(1);
  await expect(yes).toHaveCount(0);
  await expect(no).toHaveCount(0);
  await page.getByTestId("helper-confirm-retry").click();
  await expect(page.getByTestId("helper-confirm-done")).toHaveText("You won't get any emails");
  await expect(page.getByTestId("helper-confirm-done")).toBeFocused();
  await expect(page.getByTestId("helper-confirm")).toContainText("I won't email you about Sarah's calls. If this was a mistake, please open the invitation again and press Yes.");
  expect(answers).toEqual(["stop", "stop"]);
});

for (const size of [{ width: 390, height: 844 }, { width: 1366, height: 768 }, { width: 320, height: 568 }]) {
  test(`V5 helper states and pictures ${size.width}x${size.height}`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: size.width === 320 ? 4 : 0, contrast: "normal" });
    await page.route("**/api/helper-email/check-link", route => route.fulfill({ json: { ok: true, personFirstName: "Sarah" } }));
    let status = 200;
    await page.route("**/api/helper-email/confirm", route => route.fulfill({ status, json: { ok: status === 200 } }));
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${size.width}x${size.height}.png`) });
    };
    await open(page, link("agree"));
    await expect(page.getByRole("heading", { name: "Get emails for Sarah?" })).toBeVisible();
    if (size.width === 320) {
      const dock = page.locator("[data-v5-page-dock]");
      await expect(dock).toHaveCSS("position", "static");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "44px");
      const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      const yes = (await page.getByTestId("helper-confirm-yes").boundingBox())!;
      const no = (await page.getByTestId("helper-confirm-no").boundingBox())!;
      const line = (await page.getByTestId("helper-confirm-line").boundingBox())!;
      expect(title.y + title.height).toBeLessThan(line.y);
      expect(line.y + line.height).toBeLessThan(yes.y);
      expect(yes.y + yes.height).toBeLessThan(no.y);
      await shot("question");
      await open(page, link("stop"));
      await expect(page.getByRole("heading", { name: "Stop these emails?" })).toBeVisible();
      const stopLine = (await page.getByTestId("helper-confirm-line").boundingBox())!;
      const stop = (await page.getByTestId("helper-confirm-stop").boundingBox())!;
      expect(stopLine.y + stopLine.height).toBeLessThan(stop.y);
      await shot("stop");
      await open(page, link("agree"));
      status = 503;
      await page.getByTestId("helper-confirm-yes").click();
      await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
      await expect(page.getByTestId("helper-confirm-failed")).toBeFocused();
      await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown", "false");
      const problem = (await page.getByTestId("helper-confirm-failed").boundingBox())!;
      const retry = (await page.getByTestId("helper-confirm-retry").boundingBox())!;
      expect(problem.y).toBeGreaterThanOrEqual(72);
      expect(retry.y + retry.height).toBeLessThanOrEqual(size.height);
      await shot("not-saved");
      await shot("not-saved-retry");
      return;
    }
    if(size.width>=600){
      const yes=(await page.getByTestId("helper-confirm-yes").boundingBox())!;
      const no=(await page.getByTestId("helper-confirm-no").boundingBox())!;
      expect(yes.width).toBe(280);expect(no.width).toBe(280);
      expect(no.x-yes.x-yes.width).toBeCloseTo(16,0);expect(no.y).toBeCloseTo(yes.y,0);
      await page.screenshot({path:"proof/v5/step-6/final-helper-agree-1366x768.png"});
    }
    await shot("question");
    await page.getByTestId("helper-confirm-yes").click();
    await expect(page.getByTestId("helper-confirm-done")).toHaveText("Thank you");
    await expect(page.getByTestId("helper-confirm")).toContainText("I'll email you only if one of Sarah's calls looks like a scam.");
    await expect(page.getByTestId("helper-confirm").locator("[data-v5-button]")).toHaveCount(0);
    await shot("after-yes");
    await open(page, link("agree"));
    await page.getByTestId("helper-confirm-no").click();
    await expect(page.getByTestId("helper-confirm-done")).toHaveText("You won't get any emails");
    await shot("after-no");
    await open(page, link("stop"));
    await expect(page.getByRole("heading", { name: "Stop these emails?" })).toBeVisible();
    await expect(page.getByTestId("helper-confirm-stop")).toHaveAttribute("data-v5-button", "main");
    await shot("stop");
    await page.getByTestId("helper-confirm-stop").click();
    await expect(page.getByTestId("helper-confirm-done")).toHaveText("You won't get any more emails");
    await shot("after-stop");
    status = 503;
    await open(page, link("agree"));
    await page.getByTestId("helper-confirm-yes").click();
    await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
    await shot("not-saved");
    await page.goto("/helper/confirm");
    await page.reload();
    await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
    await shot("old-link");
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  test(`helper loading and sending pictures ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    let finishCheck!: () => void;
    const check = new Promise<void>(resolve => { finishCheck = resolve; });
    await page.route("**/api/helper-email/check-link", async route => {
      await check;
      await route.fulfill({ json: { ok: true, personFirstName: null } });
    });
    let finishAnswer!: () => void;
    const answer = new Promise<void>(resolve => { finishAnswer = resolve; });
    await page.route("**/api/helper-email/confirm", async route => {
      await answer;
      await route.fulfill({ json: { ok: true } });
    });
    await page.goto(link("agree", ""));
    await expect(page.getByText("One moment, please.")).toBeVisible();
    await page.screenshot({ path: info.outputPath(`loading-${viewport.width}x${viewport.height}.png`) });
    finishCheck();
    await expect(page.getByRole("heading", { name: "Get these emails?" })).toBeVisible();
    await expect(page.getByTestId("helper-confirm")).toContainText("I'll email you only if a call looks like a scam.");
    await page.getByTestId("helper-confirm-yes").click();
    await expect(page.getByTestId("helper-confirm-yes")).toHaveText("Saving…");
    await page.screenshot({ path: info.outputPath(`sending-${viewport.width}x${viewport.height}.png`) });
    finishAnswer();
    await expect(page.getByTestId("helper-confirm-done")).toHaveText("Thank you");
    await expect(page.getByTestId("helper-confirm")).toContainText("I'll email you only if a call looks like a scam.");
  });
}
