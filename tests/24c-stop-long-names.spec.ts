import { expect, test } from "./fixtures";
import { splitFirstName } from "../lib/listening/first-name";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

// Slice 26 review (PR #117, blocked at c5ade7e): STOP with long helper names.
// The five never-dropped lines (STOP, Hang up, I hung up, the helper's number,
// This is a false alarm) must be fully on the screen, inside the red panel, at
// every size; and the "I emailed ..." line must never be cut off: a long name
// wraps it to two lines at most (designer 00:39Z). The name is never shortened
// except, as the last step, the call line keeps its first word. Scripted source
// and /api/check; no paid calls.

const NAMES = [
  { key: "grandma", name: "Grandma Margaret" },
  { key: "christopher", name: "Christopher Johnson" },
  { key: "maximiliana", name: "Maximiliana-Bartholomea" },
  // Slice 63 (issue 119): a title keeps its next word on the first-word step.
  { key: "dr", name: "Dr. Anne-Marie Fitzgerald-Wolfe" },
] as const;
const SIZES = [
  { key: "360x700", width: 360, height: 700 },
  { key: "360x640", width: 360, height: 640 },
  { key: "320x568", width: 320, height: 568 },
  // Slice 63 (issue 119): the smallest phone.
  { key: "320x500", width: 320, height: 500 },
  { key: "1366x480", width: 1366, height: 480 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 150, textStep: 2 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;
const PHONE = "416-555-0123";

for (const who of NAMES) {
  for (const contrast of CONTRASTS) {
    test(`V5 STOP long name ${who.key} ${contrast}`, async ({ page }) => {
      await page.setViewportSize(SIZES[0]);
      await seedSettings(page, { textStep: 0, contrast });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: { name: who.name, email: "helper@example.com", phone: PHONE } });
      for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
      const card = page.getByTestId("status-stop");
      await expect(card).toBeVisible();
      const email = page.getByTestId("stop-email-status");
      await expect(email).toContainText(who.name);
      for (const size of SIZES) {
        await page.setViewportSize(size);
        for (const step of STEPS) {
          await test.step(`${size.key} ${step.pct}%`, async () => {
            await page.evaluate(value => document.documentElement.setAttribute("data-text-step", String(value)), step.textStep);
            await expect(card.locator(".v5-stop-word")).toHaveText("STOP");
            await expect(card.locator(".v5-stop-hangup")).toHaveText("Hang up now.");
            const call = page.getByTestId("stop-call");
            await expect(call).toContainText(splitFirstName(who.name).first);
            for (const target of [card.locator(".v5-stop-word"), card.locator(".v5-stop-hangup"), page.getByTestId("i-hung-up"), call, email, page.getByTestId("false-alarm")]) {
              await target.scrollIntoViewIfNeeded();
              await expect(target).toBeInViewport();
              const textBounds = await target.evaluate(el => {
                const range = document.createRange();
                range.selectNodeContents(el);
                const bounds = el.getBoundingClientRect();
                return [...range.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
              });
              expect(textBounds, await target.innerText()).toBe(true);
              const box = (await target.boundingBox())!;
              expect(box.x).toBeGreaterThanOrEqual(-0.5);
              expect(box.x + box.width).toBeLessThanOrEqual(size.width + 0.5);
            }
          });
        }
      }
    });
  }
}

// V4-4: the STOP bar's I hung up button carries the app's own focus ring from the keyboard.
test("the I hung up button shows the app's focus ring from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Sarah", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  const button = page.getByTestId("i-hung-up");
  await expect(button).toBeVisible();
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  const ring = await button.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { have: { width: cs.outlineWidth, style: cs.outlineStyle, offset: cs.outlineOffset, shadow: cs.boxShadow }, visible: el.matches(":focus-visible") };
  });
  expect(ring.visible).toBe(true);
  expect(ring.have.shadow !== "none" || (ring.have.style === "solid" && parseFloat(ring.have.width) > 0)).toBe(true);
});

// V4-4: the bar's Call button shows the first name only ("Call Christopher"); the long name
// never pushes the card or the bar off the screen.
test("V5 STOP bar: Call shows the first name; STOP, Hang up now., I hung up and the false alarm show", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 530 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Christopher Johnson", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-email-status")).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(700);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect((await page.getByTestId("stop-call").innerText()).replace(/\s+/g, " ").trim()).toBe("Call Christopher");
  await page.screenshot({ path: proofPath("07c-matrix/long/stop-christopher-320x530-200-off.png") });
  const vh = 530;
  for (const loc of [page.locator(".v5-stop-word"), page.locator(".v5-stop-hangup").first(), page.getByTestId("i-hung-up"), page.getByTestId("stop-call")]) {
    await loc.scrollIntoViewIfNeeded();
    const box = (await loc.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(vh + 0.5);
  }
  // The false alarm link stays reachable: on screen, or by scrolling the call body.
  const fa = page.getByTestId("false-alarm");
  await fa.scrollIntoViewIfNeeded();
  const box = (await fa.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(vh + 0.5);
});

// Slice 63 (issue 119; PM ruling for PR 159): where STOP still does not fit after every step,
// it scrolls, and "This is a false alarm" stays reachable by scroll and keyboard (never hidden
// or dropped). No tested size needs it, so it is proven on a screen far too small for STOP:
// 320x380 at 200%.
test("V5 STOP on a tiny screen scrolls: This is a false alarm is reachable by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 380 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Maximiliana-Bartholomea", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  const button = page.getByTestId("false-alarm");
  await expect(button).toBeVisible();
  await expect(button).toHaveAccessibleName("This is a false alarm");
  // Keyboard: focus reaches it and scrolls it fully into view.
  await page.getByTestId("i-hung-up").focus();
  for (let i = 0; i < 8 && !(await button.evaluate((b) => b === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  const box = (await button.boundingBox())!;
  expect(box.y, "top on screen").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "bottom on screen").toBeLessThanOrEqual(380.5);
  // The words scroll (V4: the card may grow; nothing is clipped). Issue 413: with too little room
  // above the bar, the bar is un-pinned and the page scrolls; otherwise the call body does.
  const scrolls = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".v5-listening-body")!;
    return el.scrollHeight > el.clientHeight;
  });
  expect(scrolls, "the words scroll on a tiny screen").toBe(true);
});
