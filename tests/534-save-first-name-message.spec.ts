import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";

// Issue 534: only the person's own first name is filled in, then Save.
// After Save, Their name and the message must both be in view, and the
// keyboard must land in Their name. Wording stays as it is.

const MESSAGE =
  "Please add their name and email first. Your first name goes only in the email to them.";

for (const [width, height, textStep] of [[320, 568, 0], [320, 568, 2], [320, 568, 4], [360, 640, 0], [390, 844, 0], [390, 844, 4]]) {
  test(`after Save at ${width}x${height} step ${textStep}, show as much of Their name as fits`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep, contrast: "normal" });
    await page.goto("/welcome?mode=edit");
    await waitForHydration(page);

    const firstName = page.getByLabel("Your first name (optional)");
    await firstName.fill("Margaret");
    await page.getByRole("button", { name: "Save" }).click();

    const theirName = page.getByLabel("Their name");
    const message = page.getByText(MESSAGE, { exact: true });
    await expect(message).toHaveText(MESSAGE);
    await expect(theirName).toBeFocused();

    // The jump and the scroll settle before the boxes are measured.
    await page.waitForTimeout(1500);
    await page.screenshot({ path: testInfo.outputPath("settled.png") });

    const pos = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('input[name="name"]')!;
      const name = input.getBoundingClientRect();
      const label = input.labels![0].getBoundingClientRect();
      const hint = input.parentElement!.querySelector('[data-hint]')!.getBoundingClientRect();
      const alert = [...document.querySelectorAll('[role="alert"]')].find((el) =>
        (el.textContent ?? "").includes("Please add their name and email first."),
      )!.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect();
      const actions = document.querySelector('[data-testid="welcome-actions"]')!.getBoundingClientRect();
      const more = document.querySelector('[data-testid="more-below"]');
      const moreVisible = !!more && getComputedStyle(more).visibility === "visible" && Number(getComputedStyle(more).opacity) > 0;
      const pillTop = more?.firstElementChild?.getBoundingClientRect().top ?? innerHeight;
      const fade = more && getComputedStyle(more, "::before");
      const fadeTop = more && fade && fade.display !== "none" ? more.getBoundingClientRect().bottom - parseFloat(fade.height) : pillTop;
      return {
        labelTop: label.top,
        hintTop: hint.top,
        pinned: getComputedStyle(document.querySelector('[data-testid="welcome-actions"]')!).position === "fixed",
        moreVisible,
        moreTop: Math.min(pillTop, fadeTop),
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

    const availableBottom = Math.min(pos.viewH, pos.actionsTop, pos.moreVisible ? pos.moreTop : pos.viewH);
    console.log({ width, height, textStep, ...pos, availableBottom, fieldHeight: pos.alertBottom - pos.labelTop, availableHeight: availableBottom - pos.barBottom });
    await expect(message).toHaveCSS("font-size", `${17 * (1 + textStep / 4)}px`);
    await expect(theirName).toHaveAttribute("aria-invalid", "true");
    await expect(firstName).not.toHaveAttribute("aria-invalid", "true");
    expect(await firstName.getAttribute("aria-describedby")).not.toContain(await message.getAttribute("id"));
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
    // Measurements show that the whole field fits at every requested size.
    expect(pos.labelTop, "Their name label").toBeGreaterThanOrEqual(pos.barBottom - 0.5);
    expect(pos.hintTop, "Their name example").toBeGreaterThanOrEqual(pos.barBottom - 0.5);
    // V5 Small text gives the 150% validation enough real height with the dock.
    expect(pos.pinned).toBe(!(width === 320 && textStep === 4));
    await theirName.fill("Pat");
    await expect(message).toHaveCount(0);
    await expect(page.getByTestId("welcome-actions")).toHaveCSS("position", height < 600 && textStep >= 3 ? "static" : "fixed");
  });
}
