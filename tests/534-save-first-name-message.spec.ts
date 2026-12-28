import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";

// Issue 534: only the person's own first name is filled in, then Save.
// After Save, Their name and the message must both be in view, and the
// keyboard must land in Their name. Wording stays as it is.

const MESSAGE =
  "Please add their name and email first. Your first name goes only in the email to them.";

test("after Save with only a first name, Their name and the message are both in view at 320 and 200%", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto("/welcome?mode=edit");
  await waitForHydration(page);

  await page.getByLabel("Your first name (optional)").fill("Margaret");
  await page.getByRole("button", { name: "Save" }).click();

  const theirName = page.getByLabel("Their name");
  const message = page.getByText(MESSAGE, { exact: true });
  await expect(message).toHaveText(MESSAGE);
  await expect(theirName).toBeFocused();

  // The jump and the scroll settle before the boxes are measured.
  await page.waitForTimeout(1500);
  await page.screenshot({ path: testInfo.outputPath("settled.png") });

  const pos = await page.evaluate(() => {
    const name = document.querySelector('input[name="name"]')!.getBoundingClientRect();
    const alert = [...document.querySelectorAll('[role="alert"]')].find((el) =>
      (el.textContent ?? "").includes("Please add their name and email first."),
    )!.getBoundingClientRect();
    const bar = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect();
    const actions = document.querySelector('[data-testid="welcome-actions"]')!.getBoundingClientRect();
    const more = document.querySelector('[data-testid="more-below"]')!;
    const moreBox = more.getBoundingClientRect();
    const moreStyle = getComputedStyle(more);
    const fade = getComputedStyle(more, "::before");
    const pill = more.firstElementChild!.getBoundingClientRect();
    const moreVisible = moreStyle.visibility === "visible" && Number(moreStyle.opacity) > 0;
    const fadeTop = fade.display === "none" ? pill.top : moreBox.bottom - parseFloat(fade.height);
    return {
      moreVisible,
      moreTop: Math.min(pill.top, fadeTop),
      nameTop: name.top,
      nameBottom: name.bottom,
      nameLeft: name.left,
      nameRight: name.right,
      alertTop: alert.top,
      alertBottom: alert.bottom,
      alertLeft: alert.left,
      alertRight: alert.right,
      barBottom: bar.bottom,
      actionsTop: actions.top,
      viewW: window.innerWidth,
      viewH: window.innerHeight,
    };
  });

  expect(pos.nameTop, "Their name top").toBeGreaterThanOrEqual(pos.barBottom - 0.5);
  expect(pos.nameBottom, "Their name above Save bar").toBeLessThanOrEqual(pos.actionsTop + 0.5);
  expect(pos.nameLeft, "Their name left").toBeGreaterThanOrEqual(0);
  expect(pos.nameRight, "Their name right").toBeLessThanOrEqual(pos.viewW);
  expect(pos.nameBottom, "Their name in view").toBeLessThanOrEqual(pos.viewH);

  expect(pos.alertTop, "message top").toBeGreaterThanOrEqual(pos.barBottom - 0.5);
  expect(pos.alertBottom, "message above Save bar").toBeLessThanOrEqual(pos.actionsTop + 0.5);
  expect(pos.alertLeft, "message left").toBeGreaterThanOrEqual(0);
  expect(pos.alertRight, "message right").toBeLessThanOrEqual(pos.viewW);
  expect(pos.alertBottom, "message in view").toBeLessThanOrEqual(pos.viewH);
  if (pos.moreVisible) {
    expect(pos.nameBottom, "Their name above More below and its fade").toBeLessThanOrEqual(pos.moreTop + 0.5);
    expect(pos.alertBottom, "message above More below and its fade").toBeLessThanOrEqual(pos.moreTop + 0.5);
  }
});
