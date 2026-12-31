import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

// Issue 386: once a person has touched the notes, a new note taller than the box stops the
// notes from following the call. A touch, wheel or key at the end that does not scroll leaves
// the person's mark set; when the tall note arrives, the notes join the body's scroll
// (data-notes-flow) and note-scroll's scrollTop clamps to 0. That clamp is a move up while
// the stale mark is set, so onScroll stopped following and the next short note stayed out of
// view. No gesture-end tracking: a scroll the app made itself (follow() records what it did,
// zero change) and a box that cannot scroll never count as the person's.
const SHORT = (i: number) => `Short note ${i + 1}: they asked about the bill.`;
const TALL = Array.from({ length: 16 }, (_, i) => `Tall note line ${i + 1}: they talked about the payment and the bill for a long time.`).join(" ");
const AFTER = "A short note after the tall one: they said thank you.";

for (const mark of ["tap", "wheel-down at the end", "End key at the end"] as const) {
  test(`386 ${mark}: a note taller than the box, then a short one: the notes still follow`, async ({ page }) => {
    test.setTimeout(120_000);
    const replyFor: ReplyFor = (text) => {
      const base = Array.from({ length: 8 }, (_, i) => SHORT(i));
      if (text.includes(SAMPLE_LINES[2])) return { level: "ok", notes: [...base, TALL, AFTER], reasons: [], highlight: null };
      if (text.includes(SAMPLE_LINES[1])) return { level: "ok", notes: [...base, TALL], reasons: [], highlight: null };
      return { level: "ok", notes: base, reasons: [], highlight: null };
    };
    // A small phone where the notes have their own scrolling box (360x640 100%: the box is
    // about 99px tall; at 150% and up on a phone the notes scroll with the body instead).
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, replyFor);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(8, { timeout: 15_000 });
    const s = page.getByTestId("note-scroll");
    // The notes scroll in their own box at this size, and the end is followed.
    await expect
      .poll(() => s.evaluate((el) => getComputedStyle(el).overflowY !== "visible" && el.scrollHeight > el.clientHeight + 8))
      .toBe(true);
    const atEnd = () => s.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
    await expect.poll(atEnd).toBe(true);
    const box = (await s.boundingBox())!;
    const before = await s.evaluate((el) => Math.round(el.scrollTop));
    const originalHeight = await s.evaluate(el => el.clientHeight);

    // A mark from the person that does not scroll.
    if (mark === "tap") {
      await s.evaluate((el) => {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
        el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true }));
        el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" }));
        el.dispatchEvent(new TouchEvent("touchend", { bubbles: true }));
      });
    } else if (mark === "wheel-down at the end") {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 120);
    } else {
      await s.focus();
      await page.keyboard.press("End");
    }
    await page.waitForTimeout(250);
    expect(await s.evaluate((el) => Math.round(el.scrollTop)), `${mark}: no scroll`).toBe(before);

    // A note taller than the box arrives: the notes join the body's scroll (data-notes-flow)
    // and the More below pill shows the way to it.
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("note")).toHaveCount(9, { timeout: 15_000 });
    const tall = page.getByTestId("note").last();
    expect(await tall.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(originalHeight);
    await expect.poll(() => s.evaluate(el => getComputedStyle(el).overflowY)).toBe("visible");
    await expect(page.getByTestId("more-below")).toBeVisible();
    await expect(tall).toBeAttached();

    // A short note arrives next: the notes have their own box again and still follow it into view.
    await say(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(10, { timeout: 15_000 });
    const seen = () =>
      page.getByTestId("note").last().evaluate((el) => {
        let floor = innerHeight;
        for (let p = el.parentElement; p; p = p.parentElement)
          if (getComputedStyle(p).display !== "contents" && getComputedStyle(p).overflowY !== "visible") floor = Math.min(floor, p.getBoundingClientRect().bottom);
        const rect = el.getBoundingClientRect();
        const ceiling = Math.max(0, ...Array.from(document.querySelectorAll("[data-listening-body], [data-testid=note-scroll]")).filter(p => p.contains(el) && getComputedStyle(p).overflowY !== "visible").map(p => p.getBoundingClientRect().top));
        return rect.top >= ceiling - 1 && rect.bottom <= floor + 1;
      });
    await expect.poll(seen, { timeout: 5000, message: "the short note after the tall one is followed into view" }).toBe(true);
  });
}
