import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

// Issue 386 guard, with REAL touch gestures (CDP Input.dispatchTouchEvent, not page.mouse).
// On a touch screen the browser fires pointercancel as soon as it takes the finger's move
// over as a pan, before the first scroll event, and a quick flick can end (touchend) before
// the first scroll event reaches the page. No end-of-gesture tracking may drop the person's
// mark: scrolling up by touch must stay where the finger left it when the next note arrives,
// and back at the end following must resume. Green on main and with the fix.
const SHORT = (i: number) => `Short note ${i + 1}: they asked about the bill.`;

test.use({ hasTouch: true });

type Cdp = { send(method: string, params?: Record<string, unknown>): Promise<unknown> };

async function touch(cdp: Cdp, type: "touchStart" | "touchMove" | "touchEnd", points: Array<{ x: number; y: number }>) {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : points.map((p) => ({ x: p.x, y: p.y, id: 1 })) });
}

/** A real touch drag: the finger goes from y0 to y0 + dy in `steps` moves. */
async function drag(page: import("@playwright/test").Page, cdp: Cdp, x: number, y0: number, dy: number, steps: number, gapMs: number) {
  await touch(cdp, "touchStart", [{ x, y: y0 }]);
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(gapMs);
    await touch(cdp, "touchMove", [{ x, y: Math.round(y0 + (dy * i) / steps) }]);
  }
  await touch(cdp, "touchEnd", []);
}

test("386 real touch: slow drag up and quick flick up stay put on the next note; back at the end follows again", async ({ page, context }) => {
  test.setTimeout(180_000);
  let count = 8;
  const replyFor: ReplyFor = () => ({ level: "ok", notes: Array.from({ length: count }, (_, i) => SHORT(i)), reasons: [], highlight: null });
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, replyFor);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(8, { timeout: 15_000 });
  const s = page.getByTestId("note-scroll");
  const top = () => s.evaluate((el) => Math.round(el.scrollTop));
  const atEnd = () => s.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
  const stable = async () => {
    let last = -1;
    for (let i = 0; i < 20; i++) {
      const now = await top();
      if (now === last) return now;
      last = now;
      await page.waitForTimeout(100);
    }
    return last;
  };
  const pill = page.getByTestId("more-below");
  await expect.poll(atEnd).toBe(true);
  const end = await top();
  expect(end).toBeGreaterThan(50);
  const box = (await s.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const cdp = (await context.newCDPSession(page)) as unknown as Cdp;

  // Slow drag toward older notes: the finger moves down the screen, scrollTop goes down.
  await drag(page, cdp, x, Math.round(box.y + 12), 60, 12, 25);
  await page.waitForTimeout(500);
  const afterSlow = await stable();
  expect(afterSlow, `slow drag up from ${end}`).toBeLessThan(end - 20);
  // The next note arrives: the notes stay where the finger left them, with the way back shown.
  count = 9;
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("note")).toHaveCount(9, { timeout: 15_000 });
  await page.waitForTimeout(600);
  expect(Math.abs((await stable()) - afterSlow), "the notes stay where the finger left them").toBeLessThanOrEqual(2);
  await expect(pill).toHaveCount(0);

  // Back at the end (finger moves up the screen from the top of the box, clear of the pill
  // that sits over the bottom of it), following resumes on the next note.
  for (let i = 0; i < 6 && !(await atEnd()); i++) {
    await drag(page, cdp, x, Math.round(box.y + 20), -Math.round(box.height - 10), 8, 20);
    await page.waitForTimeout(400);
  }
  await expect.poll(atEnd).toBe(true);
  count = 10;
  await say(page, SAMPLE_LINES[2]);
  await expect(page.getByTestId("note")).toHaveCount(10, { timeout: 15_000 });
  await expect.poll(atEnd, { timeout: 5000, message: "a new note at the end is followed" }).toBe(true);

  // A quick flick toward older notes: 3 fast moves and the finger lifts at once.
  await touch(cdp, "touchStart", [{ x, y: Math.round(box.y + 12) }]);
  for (let i = 1; i <= 3; i++) {
    await page.waitForTimeout(8);
    await touch(cdp, "touchMove", [{ x, y: Math.round(box.y + 12 + 25 * i) }]);
  }
  await touch(cdp, "touchEnd", []);
  await page.waitForTimeout(800);
  const afterFlick = await stable();
  expect(afterFlick, "quick flick up").toBeLessThan((await s.evaluate((el) => el.scrollHeight - el.clientHeight)) - 20);
  count = 11;
  await say(page, SAMPLE_LINES[3]);
  await expect(page.getByTestId("note")).toHaveCount(11, { timeout: 15_000 });
  await page.waitForTimeout(600);
  expect(Math.abs((await stable()) - afterFlick), "after a flick the next note does not pull the notes back").toBeLessThanOrEqual(2);
  await expect(pill).toHaveCount(0);
});

test("386 real touch: finger down on the newest note, a new note arrives, then the finger drags up slowly: the notes follow the finger", async ({ page, context }) => {
  test.setTimeout(120_000);
  let count = 8;
  const replyFor: ReplyFor = () => ({ level: "ok", notes: Array.from({ length: count }, (_, i) => SHORT(i)), reasons: [], highlight: null });
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, replyFor);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(8, { timeout: 15_000 });
  const s = page.getByTestId("note-scroll");
  const top = () => s.evaluate((el) => Math.round(el.scrollTop));
  const atEnd = () => s.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
  await expect.poll(atEnd).toBe(true);
  const box = (await s.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y0 = Math.round(box.y + 12);
  const cdp = (await context.newCDPSession(page)) as unknown as Cdp;

  // Finger down on the newest note; no move yet.
  await touch(cdp, "touchStart", [{ x, y: y0 }]);
  await page.waitForTimeout(300);
  // A new note arrives while the finger is down: it is followed.
  count = 9;
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("note")).toHaveCount(9, { timeout: 15_000 });
  await expect.poll(atEnd, { timeout: 5000, message: "the note arriving under the finger is followed" }).toBe(true);
  const end = await top();
  // THEN the finger drags up slowly (down the screen): the notes follow the finger and stay.
  for (let i = 1; i <= 10; i++) {
    await page.waitForTimeout(25);
    await touch(cdp, "touchMove", [{ x, y: y0 + 5 * i }]);
  }
  await touch(cdp, "touchEnd", []);
  await page.waitForTimeout(500);
  const moved = await top();
  expect(moved, `the notes follow the finger down from ${end}`).toBeLessThan(end - 20);
  await page.waitForTimeout(400);
  expect(await top(), "and stay where the finger left them").toBe(moved);
  // A further note stays out of view until the person goes back to the end.
  count = 10;
  await say(page, SAMPLE_LINES[2]);
  await expect(page.getByTestId("note")).toHaveCount(10, { timeout: 15_000 });
  await page.waitForTimeout(600);
  expect(await top(), "a further note does not pull the notes back").toBe(moved);
});

test.describe("native mobile fling",()=>{
 test.use({isMobile:true,hasTouch:true});
for (const mode of ["inner", "outer"] as const) {
  test(`386 fling to the ${mode} end resumes following without snapping during the gesture`, async ({ page, context }) => {
    let count = 16;
    const replyFor: ReplyFor = () => ({ level: "ok", notes: Array.from({length: count}, (_, i) => SHORT(i)), reasons: [], highlight: null });
    await page.setViewportSize(mode === "inner" ? {width:390,height:844} : {width:320,height:568});
    await seedSettings(page,{textStep:mode === "inner" ? 0 : 4,contrast:"normal"});
    await routeChecks(page,replyFor);
    await openScripted(page,{helper:SARAH});
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(count);
    const panel=page.getByTestId("note-scroll");
    await expect.poll(()=>panel.evaluate(el=>getComputedStyle(el).overflowY==="visible")).toBe(mode==="outer");
    const owner=mode==="inner"?panel:page.locator("[data-listening-body]");
    const gap=()=>owner.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop);
    const cdp=(await context.newCDPSession(page)) as unknown as Cdp;
    const box=(await owner.boundingBox())!;
    const x=Math.round(box.x+box.width/2);
    // Scroll to 135px above the end, then fling 110px with the finger.
    // The remaining distance must come from native momentum after touchend.
    await page.mouse.move(x,box.y+box.height/2);
    await page.mouse.wheel(0,(await gap())-135);
    await page.waitForTimeout(500);
    await page.mouse.wheel(0,(await gap())-135);
    await page.waitForTimeout(500);
    expect(await gap()).toBeGreaterThan(125);
    expect(await gap()).toBeLessThan(145);
    await owner.evaluate(el=>{
      const trace: { phase:string; top:number; at:number }[]=[];
      (window as any).__flingTrace=trace;
      let released=false;
      el.addEventListener("touchend",()=>{released=true;trace.push({phase:"end",top:el.scrollTop,at:performance.now()});},{once:true});
      el.addEventListener("scroll",()=>trace.push({phase:released?"momentum":"drag",top:el.scrollTop,at:performance.now()}));
    });
    await drag(page,cdp,x,Math.round(box.y+box.height-12),-100,5,8);
    await page.waitForTimeout(1000);
    await expect.poll(gap,{timeout:5000}).toBeLessThanOrEqual(1);
    const trace=await page.evaluate(()=>(window as any).__flingTrace as {phase:string;top:number;at:number}[]);
    console.log("FLING",mode,JSON.stringify(trace));
    expect(trace.filter(e=>e.phase==="momentum").length).toBeGreaterThan(1);
    const release=trace.find(e=>e.phase==="end")!;
    expect(trace.at(-1)!.top-release.top).toBeGreaterThan(10);
    await page.waitForTimeout(250);
    count++;
    await say(page,SAMPLE_LINES[1]);
    await expect(page.getByTestId("note")).toHaveCount(count);
    await expect.poll(gap,{timeout:5000}).toBeLessThanOrEqual(1);

    // A downward wheel movement ending three pixels short follows after scrollend.
    await page.mouse.move(x,box.y+box.height/2);
    await page.mouse.wheel(0,-40);
    await expect.poll(gap).toBe(40);
    await page.waitForTimeout(250);
    await page.mouse.wheel(0,37);
    await expect.poll(gap).toBeLessThanOrEqual(1);
    count++;
    await say(page,SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(count);
    await expect.poll(gap).toBeLessThanOrEqual(1);

    // Even two pixels upward is an intentional reading position.
    await page.mouse.wheel(0,-2);
    await expect.poll(gap).toBe(2);
    await page.waitForTimeout(250);
    const readingTop=await owner.evaluate(el=>el.scrollTop);
    count++;
    await say(page,SAMPLE_LINES[3]);
    await expect(page.getByTestId("note")).toHaveCount(count);
    expect(await owner.evaluate(el=>el.scrollTop)).toBe(readingTop);
  });
}
});
