import { settledCallPress } from "./listening-script";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SAMPLE_NOTES, SARAH, sampleReply, say } from "./listening-script";

// Issue 424: from 150% text the card and the notes share one scroll. A person reading the
// notes at the bottom must still see Be careful or STOP the moment it comes.

const LONG = [
  ...SAMPLE_NOTES,
  "Says the phone company will send a technician if I don't answer now.",
  "Says I must not tell anyone at the bank about this call.",
  "Asks which bank I use and when I was last there.",
];

/** Scroll down to the last note, the way a person can: only what really scrolls. Returns how far. */
const scrollDown = async (page: Page): Promise<number> => {
  const body = page.locator("[data-listening-body]");
  const box = (await body.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, Math.min(box.y + box.height / 2, (page.viewportSize()?.height ?? 800) - 40));
  // A real fresh gesture releases warning protection; no scripted scroll can do so.
  await page.waitForTimeout(200);
  await page.mouse.wheel(0, 3000);
  await expect.poll(() => bodyScroll(page)).toBeGreaterThan(50);
  return bodyScroll(page);
};

const bodyScroll = (page: Page): Promise<number> =>
  page.evaluate(() => Math.max(document.querySelector<HTMLElement>("[data-listening-body]")!.scrollTop, window.scrollY));

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [320, 568],
  [844, 390],
  [768, 1024],
] as const) {
  for (const textStep of [2, 4] as const) {
    test(`a warning is on screen after scrolling to the notes, ${width}x${height} at ${100 + textStep * 25}%`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seedSettings(page, { textStep, contrast: "normal" });
      await routeChecks(page, (text) => ({ ...sampleReply(text), notes: LONG }));
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("note")).toHaveCount(LONG.length);
      const focus = await page.evaluateHandle(() => document.activeElement);

      expect(await scrollDown(page), "the calm screen scrolls here").toBeGreaterThan(50);
      await say(page, SAMPLE_LINES[1]);
      await expect(page.getByTestId("status-careful")).toBeVisible();
      await expect(page.locator(".v4-careful-head")).toBeInViewport({ ratio: 0.99 });

      expect(await scrollDown(page)).toBeGreaterThan(50);
      await say(page, SAMPLE_LINES[4]);
      await expect(page.getByTestId("status-stop")).toBeVisible();
      await expect(page.locator(".v5-stop-word")).toBeInViewport({ ratio: 0.99 });
      expect(await page.evaluate((el) => document.activeElement === el, focus), "only the scroll moves").toBe(true);

      // After the warning the person may go back to the notes and stay there.
      const there = await scrollDown(page);
      expect(there).toBeGreaterThan(50);
      await say(page, "Are you still there? Hello?");
      await page.waitForTimeout(700);
      expect(await bodyScroll(page), "left alone while the level stays the same").toBeGreaterThan(50);
    });
  }
}

// The normal live case: a new note arrives WITH the warning. One extra note in
// the Be careful reply, another in the STOP reply.
const EXTRA_CAREFUL = "Says I will get a receipt by text if I pay now.";
const EXTRA_STOP = "Says the police are on their way to arrest me.";

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`a warning is on screen when a note arrives with it, ${width}x${height} at 200%`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, (text) =>
      text.includes("Read me the code")
        ? { ...sampleReply(text), notes: [...LONG, EXTRA_STOP] }
        : text.includes("cut off today")
          ? { ...sampleReply(text), notes: [...LONG, EXTRA_CAREFUL] }
          : { ...sampleReply(text), notes: LONG },
    );
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(LONG.length);
    const focus = await page.evaluateHandle(() => document.activeElement);

    expect(await scrollDown(page), "the calm screen scrolls here").toBeGreaterThan(50);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByText(EXTRA_CAREFUL)).toBeVisible();
    await expect(page.locator(".v4-careful-head")).toBeInViewport({ ratio: 0.99 });

    expect(await scrollDown(page)).toBeGreaterThan(50);
    await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByText(EXTRA_STOP)).toBeVisible();
    await expect(page.locator(".v5-stop-word")).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate((el) => document.activeElement === el, focus), "only the scroll moves").toBe(true);
  });
}
