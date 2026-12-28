import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";

const proof = process.env.FOCUS_PROOF ?? "after";

test("the keyboard outline around a saved call has room on both sides", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 700 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto("/my-calls");
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
    await db.putCall({ id: "call-525", title: "Kevin from the phone company", startTime: "2026-12-20T10:00:00.000Z", length: 60, about: [], notes: [], fullText: "Hello.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false });
  });
  await page.reload();
  const row = page.getByTestId("call-row");
  await expect(row).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [820, 810, 768, 744, 720, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      if (await row.evaluate(el => el === document.activeElement)) break;
    }
    await expect(row).toBeFocused();
    await expect(row).toHaveCSS("outline-width", "3px");
    await expect(row).toHaveCSS("outline-offset", "3px");
    const measurement = await row.evaluate(el => {
      const box = el.getBoundingClientRect();
      const ring = { left: box.left - 6, right: box.right + 6, top: box.top - 6, bottom: box.bottom + 6 };
      const clips: string[] = [];
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        const boundary = parent.getBoundingClientRect();
        if (css.overflowX !== "visible" && (ring.left < boundary.left + parent.clientLeft - 0.5 || ring.right > boundary.left + parent.clientLeft + parent.clientWidth + 0.5)) clips.push(`${parent.className}: horizontal ${boundary.left}..${boundary.right}`);
        if (css.overflowY !== "visible" && (ring.top < boundary.top + parent.clientTop - 0.5 || ring.bottom > boundary.top + parent.clientTop + parent.clientHeight + 0.5)) clips.push(`${parent.className}: vertical ${boundary.top}..${boundary.bottom}`);
      }
      const words = [...el.querySelectorAll("span")].filter(node => node.children.length === 0 && node.textContent?.trim());
      const cutWords = words.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent);
      return { ring, clips, cutWords };
    });
    console.log(width, JSON.stringify(measurement));
    await page.screenshot({ path: `proof/525/${proof}-${width}.png` });
    expect.soft(measurement.clips, `${width}px outline clipping`).toEqual([]);
    expect.soft(measurement.cutWords, `${width}px words clipping`).toEqual([]);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => document.documentElement.dataset.textStep = "4");
  const screen = page.getByTestId("my-calls-screen");
  console.log("320px, 200%:", await screen.evaluate(el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth })));
});
