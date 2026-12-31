import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

// Slow scrolling up from the newest note is pulled back (measured on main 3bb0b82, 768x1024,
// 16 notes, scrollTop max 321). NotesPanel.onScroll treats anything within 4px of the end as
// "at the end": it clears the person's mark, keeps following and sets scrollTop = scrollHeight,
// so the first 1, 2 or 3px step of a scroll up from the newest note is undone and the notes
// do not move. A move up by the person must never snap, clear the mark or re-follow.
const NOTE = (i: number) => `Note number ${i + 1} about what the caller said on the phone just now.`;

test("slowly scrolling up from the newest note moves up, Home reaches the top, and the end follows again", async ({ page }) => {
  test.setTimeout(120_000);
  let extra = 0;
  const many: ReplyFor = () => ({ level: "ok", notes: Array.from({ length: 16 + extra }, (_, i) => NOTE(i)), reasons: [], highlight: null });
  await page.setViewportSize({ width: 1366, height: 768 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, many);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(16);
  await page.waitForTimeout(800);
  const s = page.getByTestId("note-scroll");
  const top = () => s.evaluate((el) => Math.round(el.scrollTop * 10) / 10);
  const end = async () => {
    await s.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(150);
  };
  const box = (await s.boundingBox())!;
  // The notes scroll in their own box at this size.
  expect(await s.evaluate((el) => el.scrollHeight > el.clientHeight + 8)).toBe(true);
  await end();
  const max = await top();
  expect(max).toBeGreaterThan(100);
  await page.mouse.move(box.x + 60, box.y + box.height / 2);

  // Home from the end reaches the top, every time (12 of 12).
  for (let i = 0; i < 12; i++) {
    await end();
    await s.focus();
    await page.keyboard.press("Home");
    await expect.poll(top, { timeout: 3000, message: `Home try ${i + 1} reaches the top` }).toBeLessThanOrEqual(1);
  }

  // Small wheel steps up from the newest note move up by the sum of the steps.
  for (const step of [1, 2, 3]) {
    await end();
    expect(await top()).toBeCloseTo(max, 0);
    for (let i = 0; i < 10; i++) {
      await page.mouse.wheel(0, -step);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(400);
    const moved = await top();
    expect(Math.abs(moved - (max - 10 * step)), `10 x ${step}px up: expected ${max - 10 * step}, got ${moved}`).toBeLessThanOrEqual(1);
    // Scrolled up away from the newest note: the white "Notes below" pill shows.
    expect(await top()).toBeLessThan(max);
  }

  // After the person scrolls back to the end, new notes follow again.
  await end();
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(300);
  expect(await top()).toBeCloseTo(max, 0);
  extra = 1;
  await say(page, SAMPLE_LINES[2]);
  await expect(page.getByTestId("note")).toHaveCount(17, { timeout: 15_000 });
  const seen = () =>
    page.getByTestId("note").last().evaluate((el) => {
      let floor = innerHeight;
      for (let p = el.parentElement; p; p = p.parentElement)
        if (getComputedStyle(p).display !== "contents" && getComputedStyle(p).overflowY !== "visible") floor = Math.min(floor, p.getBoundingClientRect().bottom);
      return el.getBoundingClientRect().bottom <= floor + 1;
    });
  await expect.poll(seen, { timeout: 5000 }).toBe(true);

  // A touch at the end with no scroll (pointerdown, then a scroll event with no change)
  // must not stop following: the next new note is still followed.
  const followedEnd = await top();
  await s.evaluate((el) => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    el.dispatchEvent(new Event("scroll"));
  });
  await page.waitForTimeout(150);
  extra = 2;
  await say(page, SAMPLE_LINES[3]);
  await expect(page.getByTestId("note")).toHaveCount(18, { timeout: 15_000 });
  await expect.poll(seen, { timeout: 5000, message: "a touch at the end with no scroll still follows the next note" }).toBe(true);
  expect(await top()).toBeGreaterThan(followedEnd);

  // A box only just scrollable (3px): Home still reaches the top (today atBottom stays true
  // inside the 4px band and snaps straight back).
  const just = await s.evaluate((el) => {
    const want = el.scrollHeight - 3;
    el.style.flex = "none";
    el.style.maxHeight = "none";
    el.style.height = `${want}px`;
    el.scrollTop = el.scrollHeight;
    return { scroll: el.scrollHeight, client: el.clientHeight };
  });
  await page.waitForTimeout(150);
  expect(just.scroll - just.client, "the box overflows by 3px").toBeLessThanOrEqual(4);
  expect(just.scroll - just.client).toBeGreaterThan(0);
  await s.focus();
  await page.keyboard.press("Home");
  await expect.poll(top, { timeout: 3000, message: "Home from a 3px box reaches the top" }).toBeLessThanOrEqual(1);
  await s.evaluate((el) => {
    el.style.removeProperty("flex");
    el.style.removeProperty("max-height");
    el.style.removeProperty("height");
  });
});

for (const view of [{width:360,height:640},{width:768,height:1024}]) {
  test(`outer notes ${view.width}x${view.height}: a small upward wheel keeps reading position`, async ({page}) => {
    let count = 16;
    await page.setViewportSize(view);
    await seedSettings(page, {textStep:0,contrast:"normal"});
    await routeChecks(page, () => ({level:"ok",notes:Array.from({length:count},(_,i)=>NOTE(i)),reasons:[],highlight:null}));
    await openScripted(page,{helper:SARAH});
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(count);
    const body = page.locator("[data-listening-body]");
    const panel = page.getByTestId("note-scroll");
    await expect.poll(()=>panel.evaluate(el=>getComputedStyle(el).overflowY)).toBe("visible");
    const box=(await body.boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    const gap=()=>body.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop);
    await page.mouse.wheel(0,10000);
    await expect.poll(gap).toBeLessThanOrEqual(1);
    await page.waitForTimeout(250);
    await page.mouse.wheel(0,-2);
    await expect.poll(gap).toBe(2);
    await page.waitForTimeout(250);
    const readingPosition=await body.evaluate(el=>el.scrollTop);
    count++;
    await say(page,SAMPLE_LINES[1]);
    await expect(page.getByTestId("note")).toHaveCount(count);
    expect(await body.evaluate(el=>el.scrollTop)).toBe(readingPosition);
    await page.mouse.wheel(0,10000);
    await expect.poll(gap).toBeLessThanOrEqual(1);
    await page.waitForTimeout(250);
    count++;
    await say(page,SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(count);
    await expect.poll(gap).toBeLessThanOrEqual(1);
    await expect(page.getByTestId("note").last()).toBeInViewport({ratio:0.99});
  });
}
