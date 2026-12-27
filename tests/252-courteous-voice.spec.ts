import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { en } from "../lib/i18n/en";
import { FAKE_DEVICE, FAKE_UI_DENY, noPaidCalls } from "./no-paid-calls";

// Issue 252: the five leftover English lines use the approved courteous form.
// STOP stays blunt. Fake providers only.

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_DENY] } });

const FIRST_NAME_ONLY =
  "Please add their name and email first. Your first name goes only in the email to them.";
const NAME_ERROR = "Please add their name.";
const EMAIL_ERROR = "Please check the email address.";
const SAVE_ERROR = "I couldn't save that. Please try again.";
const BLOCKED =
  "The microphone is blocked. Please press the icon next to the web address, turn the microphone on, then press Try again.";

const SIZES = [
  { width: 320, height: 568, textStep: 0, name: "320x568-100" },
  { width: 320, height: 568, textStep: 4, name: "320x568-200" },
  { width: 390, height: 844, textStep: 0, name: "390x844-100" },
  { width: 390, height: 844, textStep: 4, name: "390x844-200" },
  { width: 1366, height: 768, textStep: 0, name: "1366x768-100" },
] as const;

test("the five leftover English lines use the approved courteous form", () => {
  expect(en.welcome.firstNameOnlyError).toBe(FIRST_NAME_ONLY);
  expect(en.welcome.nameError).toBe(NAME_ERROR);
  expect(en.welcome.emailError).toBe(EMAIL_ERROR);
  expect(en.welcome.saveError).toBe(SAVE_ERROR);
  expect(en.allowMicrophone.blocked).toBe(BLOCKED);
});

test("STOP stays blunt", () => {
  expect(en.listening.advice.stop.hangUp.long).toBe("Hang up now.");
  expect(en.listening.advice.stop.hangUp.short).toBe("Hang up now.");
  expect(en.listening.advice.stop.hungUp).toBe("I hung up");
  expect(en.welcome.front.mock.stopHang).toBe("Hang up now.");
});

test("the person form shows the courteous error lines", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${APP}welcome?mode=edit`);
  await waitForHydration(page);

  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah-at-example");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("email-error")).toHaveText(EMAIL_ERROR);

  await page.getByLabel("Their name").fill("");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("name-error")).toHaveText(NAME_ERROR);

  await page.getByLabel("Their email").fill("");
  await page.getByLabel("Your first name (optional)").fill("Margaret");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("person-first-name-error")).toHaveText(FIRST_NAME_ONLY);
});

test("a failed save asks the person to try again", async ({ page }) => {
  await page.goto(`${APP}welcome?mode=edit`);
  await waitForHydration(page);
  await page.evaluate(() => {
    const fail = () => {
      throw new DOMException("Forced failure for the test", "QuotaExceededError");
    };
    IDBObjectStore.prototype.put = fail as typeof IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.delete = fail as typeof IDBObjectStore.prototype.delete;
  });
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("save-error")).toHaveText(SAVE_ERROR);
});

test("the blocked microphone card uses the courteous line", async ({ page }) => {
  await noPaidCalls(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await page.getByRole("button", { name: "Allow the microphone" }).click();
  await expect(page.getByTestId("allow-blocked")).toHaveText(BLOCKED);
});

for (const size of SIZES) {
  test(`courteous lines stay whole at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await seedSettings(page, { textStep: size.textStep, contrast: "normal" });
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their email").fill("sarah-at-example");
    await page.getByRole("button", { name: "Save" }).click();
    const emailError = page.getByTestId("email-error");
    await expect(emailError).toHaveText(EMAIL_ERROR);
    await emailError.scrollIntoViewIfNeeded();
    expect(await midWordBreaks(page), `${size.name} email error`).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      `${size.name} no sideways scroll`,
    ).toBeLessThanOrEqual(0);

    await noPaidCalls(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page).toHaveURL(/\/allow-microphone$/);
    await page.getByRole("button", { name: "Allow the microphone" }).click();
    const blocked = page.getByTestId("allow-blocked");
    await expect(blocked).toHaveText(BLOCKED);
    await blocked.scrollIntoViewIfNeeded();
    expect(await midWordBreaks(page), `${size.name} blocked line`).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      `${size.name} mic no sideways scroll`,
    ).toBeLessThanOrEqual(0);
  });
}

for (const size of [
  { width: 320, height: 568, textStep: 0, name: "320x568-100" },
  { width: 320, height: 568, textStep: 4, name: "320x568-200" },
] as const) {
  test(`the longer save line is fully visible above the Save bar at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await seedSettings(page, { textStep: size.textStep, contrast: "normal" });
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    await page.evaluate(() => {
      const fail = () => {
        throw new DOMException("Forced failure for the test", "QuotaExceededError");
      };
      IDBObjectStore.prototype.put = fail as typeof IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.delete = fail as typeof IDBObjectStore.prototype.delete;
    });
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their email").fill("sarah@example.com");
    await page.getByRole("button", { name: "Save" }).click();
    const saveError = page.getByTestId("save-error");
    await expect(saveError).toHaveText(SAVE_ERROR);
    const pos = await page.evaluate(() => {
      const e = document.querySelector('[data-testid="save-error"]')!.getBoundingClientRect();
      const a = document.querySelector('[data-testid="welcome-actions"]')!.getBoundingClientRect();
      return {
        errTop: e.top,
        errBottom: e.bottom,
        errLeft: e.left,
        errRight: e.right,
        actionsTop: a.top,
        viewW: window.innerWidth,
        viewH: window.innerHeight,
      };
    });
    expect(pos.errTop, `${size.name} save line top`).toBeGreaterThanOrEqual(0);
    expect(pos.errLeft, `${size.name} save line left`).toBeGreaterThanOrEqual(0);
    expect(pos.errRight, `${size.name} save line right`).toBeLessThanOrEqual(pos.viewW);
    expect(pos.errBottom, `${size.name} save line above Save bar`).toBeLessThanOrEqual(pos.actionsTop + 0.5);
    expect(pos.errBottom, `${size.name} save line in view`).toBeLessThanOrEqual(pos.viewH);
  });
}
