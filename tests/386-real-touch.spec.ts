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
    // Native fling speed varies with browser frame cadence. Establish a real
    // multi-event fling that reaches the end before checking note following.
    type ScrollTrace = { phase: string; top: number; at: number }[];
    let trace: ScrollTrace = [];
    let remaining = 135;
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.mouse.move(x, box.y + box.height / 2);
      await page.mouse.wheel(0, (await gap()) - remaining);
      await page.waitForTimeout(500);
      await page.mouse.wheel(0, (await gap()) - remaining);
      await page.waitForTimeout(500);
      await owner.evaluate(el => {
        const trace: ScrollTrace = [];
        (window as any).__flingTrace = trace;
        let released = false;
        el.addEventListener("touchend", () => { released = true; trace.push({ phase: "end", top: el.scrollTop, at: performance.now() }); }, { once: true });
        el.addEventListener("scroll", () => trace.push({ phase: released ? "momentum" : "drag", top: el.scrollTop, at: performance.now() }));
      });
      await drag(page, cdp, x, Math.round(box.y + box.height - 12), -100, 5, 8);
      await page.waitForTimeout(800);
      trace = await page.evaluate(() => (window as any).__flingTrace as ScrollTrace);
      const endGap = await gap();
      const release = trace.find(e => e.phase === "end")!;
      if (endGap <= 1 && trace.filter(e => e.phase === "momentum").length > 1 && trace.at(-1)!.top - release.top > 10) break;
      remaining += endGap > 4 ? -Math.min(endGap, 15) : 15;
    }
    console.log("FLING", mode, JSON.stringify(trace));
    expect(await gap()).toBeLessThanOrEqual(1);
    expect(trace.filter(e => e.phase === "momentum").length).toBeGreaterThan(1);
    const release = trace.find(e => e.phase === "end")!;
    expect(trace.at(-1)!.top - release.top).toBeGreaterThan(10);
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

test.describe("notes arriving during native scroll", () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const {mode, width, height, step} of [{mode:"inner",width:390,height:844,step:0},{mode:"outer",width:320,height:568,step:4},{mode:"outer",width:360,height:640,step:0},{mode:"outer",width:768,height:1024,step:0}] as const) {
    test(`386 ${mode}: a note can arrive during momentum and at the end ${width}x${height}`, async ({ page, context }) => {
      let count = 16;
      const replyFor: ReplyFor = () => ({
        level: "ok", notes: Array.from({ length: count }, (_, i) => SHORT(i)), reasons: [], highlight: null
      });
      await page.setViewportSize({width,height});
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await routeChecks(page, replyFor);
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("note")).toHaveCount(count);
      const panel = page.getByTestId("note-scroll");
      await expect.poll(() => panel.evaluate(el => getComputedStyle(el).overflowY === "visible")).toBe(mode === "outer");
      const owner = mode === "inner" ? panel : page.locator("[data-listening-body]");
      const gap = () => owner.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
      const box = (await owner.boundingBox())!;
      const x = Math.round(box.x + box.width / 2);
      await page.mouse.move(x, box.y + box.height / 2);
      await page.mouse.wheel(0, await gap());
      await expect.poll(gap).toBeLessThanOrEqual(1);
      await page.waitForTimeout(250);

      let release: (() => void) | undefined;
      let requested: (() => void) | undefined;
      await page.exposeFunction("release386Check", () => release?.());
      await page.route("**/api/check", async route => {
        const body = JSON.parse(route.request().postData() ?? "{}");
        await new Promise<void>(resolve => { release = resolve; requested?.(); });
        await route.fulfill({
          status: 200, contentType: "application/json",
          body: JSON.stringify({ ok: true, seq: body.seq, ...replyFor(body.text), provider: "test", fellBack: false })
        });
      });
      const holdNext = async (line: string) => {
        // The card coalesces ordinary notes to one visible change per three seconds.
        await page.waitForTimeout(3100);
        const pending = new Promise<void>(resolve => { requested = resolve; });
        count++;
        await say(page, line);
        await pending;
      };
      const traceNext = async (phase: "momentum" | "end") => {
        await owner.evaluate((el, phase) => {
          const trace: { kind: string; at: number; top: number; gap: number }[] = [];
          (window as any).__arrival386 = trace;
          const record = (kind: string) => trace.push({
            kind, at: performance.now(), top: el.scrollTop, gap: el.scrollHeight - el.clientHeight - el.scrollTop
          });
          let released = false;
          let fingerUp = false;
          const releaseReply = () => {
            if (released) return;
            released = true;
            record("reply");
            void (window as any).release386Check();
          };
          el.addEventListener("touchstart", () => { fingerUp = false; });
          el.addEventListener("touchend", () => { fingerUp = true; });
          const scroll = () => {
            record("scroll");
            if (phase === "momentum" && fingerUp) releaseReply();
            if (phase === "end" && el.scrollHeight - el.clientHeight - el.scrollTop <= 1) releaseReply();
          };
          el.addEventListener("scroll", scroll);
          const end = () => record("scrollend");
          el.addEventListener("scrollend", end);
          const notes = document.querySelector('[data-testid="note-scroll"]')!;
          let previous = notes.querySelectorAll('[data-testid="note"]').length;
          const observer = new MutationObserver(() => {
            const next = notes.querySelectorAll('[data-testid="note"]').length;
            if (next === previous) return;
            previous = next;
            record("note");
            observer.disconnect();
            setTimeout(() => {
              el.removeEventListener("scroll", scroll);
              el.removeEventListener("scrollend", end);
            }, 350);
          });
          observer.observe(notes, { childList: true, subtree: true });
        }, phase);
      };

      // Release the held reply on the first native scroll after touchend.
      await holdNext(SAMPLE_LINES[1]);
      await traceNext("momentum");
      const cdp = (await context.newCDPSession(page)) as unknown as Cdp;
      for (let attempt = 0; attempt < 3; attempt++) {
        await drag(page, cdp, x, Math.round(box.y + 12), 110, 5, 8);
        await page.waitForTimeout(350);
        if (await page.evaluate(() => (window as any).__arrival386.some((event: {kind: string}) => event.kind === "reply"))) break;
      }
      await expect(page.getByTestId("note")).toHaveCount(count);
      await page.waitForTimeout(350);
      const momentum = await page.evaluate(() => (window as any).__arrival386 as { kind: string; at: number; top: number; gap: number }[]);
      console.log("ARRIVAL MOMENTUM", mode, JSON.stringify(momentum));
      const arrived = momentum.find(event => event.kind === "note")!;
      expect(arrived.gap).toBeGreaterThan(20);
      expect(momentum.slice(momentum.indexOf(arrived) + 1).filter(event => event.kind === "scroll").length).toBeGreaterThan(0);
      expect(await gap()).toBeGreaterThan(20);

      // A reply arriving as the last downward movement ends must still follow.
      await holdNext(SAMPLE_LINES[2]);
      await traceNext("end");
      await page.mouse.wheel(0, await gap());
      await expect(page.getByTestId("note")).toHaveCount(count);
      await page.waitForTimeout(300);
      await expect.poll(gap).toBeLessThanOrEqual(1);
      const atEnd = await page.evaluate(() => (window as any).__arrival386 as { kind: string; at: number; top: number; gap: number }[]);
      console.log("ARRIVAL END", mode, JSON.stringify(atEnd));
      expect(atEnd.find(event => event.kind === "note")!.at - atEnd.find(event => event.kind === "reply")!.at).toBeLessThan(150);
    });
  }
});

test.describe("warning interrupts native momentum", () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const warning of ["stop", "careful", "problem"] as const) {
    test(`386 ${warning} wins over the last downward fling`, async ({ page, context }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await routeChecks(page, () => ({
        level: "ok", notes: Array.from({ length: 16 }, (_, i) => SHORT(i)), reasons: [], highlight: null
      }));
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("note")).toHaveCount(16);
      const owner = page.locator("[data-listening-body]");
      const gap = () => owner.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
      const box = (await owner.boundingBox())!;
      const x = Math.round(box.x + box.width / 2);
      await page.mouse.move(x, box.y + box.height / 2);
      await page.mouse.wheel(0, (await gap()) - 135);
      await page.waitForTimeout(500);
      await page.mouse.wheel(0, (await gap()) - 135);
      await page.waitForTimeout(3100);
      let release: (() => void) | undefined;
      let ready: (() => void) | undefined;
      if (warning !== "problem") {
        await page.exposeFunction("releaseWarning386", () => release?.());
        await page.route("**/api/check", async route => {
          const body = JSON.parse(route.request().postData() ?? "{}");
          await new Promise<void>(resolve => { release = resolve; ready?.(); });
          await route.fulfill({
            status: 200, contentType: "application/json",
            body: JSON.stringify({ ok: true, seq: body.seq, level: warning,
              notes: Array.from({ length: 16 }, (_, i) => SHORT(i)),
              reasons: [{ quote: SAMPLE_LINES[1], why: "Hang up and check the number yourself." }],
              highlight: 15, provider: "test", fellBack: false })
          });
        });
        const pending = new Promise<void>(resolve => { ready = resolve; });
        await say(page, SAMPLE_LINES[1]);
        await pending;
      }
      await owner.evaluate((el, warning) => {
        let fingerUp = false;
        el.addEventListener("touchstart", () => { fingerUp = false; });
        el.addEventListener("touchend", () => { fingerUp = true; });
        el.addEventListener("wheel", () => { fingerUp = false; });
        const onScroll = () => {
          if (!fingerUp || el.scrollHeight - el.clientHeight - el.scrollTop > 4) return;
          el.removeEventListener("scroll", onScroll);
          (window as any).__warning386At = performance.now();
          if (warning === "problem") (window as any).__myCallHelperScript.problem("d");
          else void (window as any).releaseWarning386();
        };
        el.addEventListener("scroll", onScroll);
      }, warning);
      const cdp = (await context.newCDPSession(page)) as unknown as Cdp;
      // A real fling's travel varies with browser frame cadence. If it falls
      // short of the last 4px, repeat the setup until it genuinely reaches them.
      let remaining = 135;
      for (let attempt = 0; attempt < 3; attempt++) {
        await drag(page, cdp, x, Math.round(box.y + box.height - 12), -100, 5, 8);
        await page.waitForTimeout(500);
        if (await page.evaluate(() => Boolean((window as any).__warning386At))) break;
        remaining -= Math.min(20, Math.max(5, await gap()));
        await page.mouse.move(x, box.y + box.height / 2);
        await page.mouse.wheel(0, (await gap()) - remaining);
        await page.waitForTimeout(500);
      }
      expect(await page.evaluate(() => Boolean((window as any).__warning386At)), "the native fling reached its warning trigger").toBe(true);
      const card = page.getByTestId(warning === "problem" ? "problem-d" : `status-${warning}`);
      await expect(card).toBeVisible();
      await page.waitForTimeout(500);
      const heading = card.getByRole("heading").first();
      console.log("WARNING GEOMETRY", warning, await heading.evaluate(el=>{const owner=el.closest("[data-listening-body]")!;const range=document.createRange();range.selectNodeContents(el);return {scroll:owner.scrollTop,heading:el.getBoundingClientRect().toJSON(),body:owner.getBoundingClientRect().toJSON(),glyphs:[...range.getClientRects()].map(r=>r.toJSON()),cue:document.querySelector("[data-testid=more-below]")?.getBoundingClientRect().toJSON()};}));
      await page.screenshot({path:`/tmp/mch-b-warning-${warning}.png`});
      expect(await owner.evaluate(el => el.scrollTop)).toBe(0);
      if (warning === "problem") {
        const bounds = await heading.evaluate(el => {
          const owner = el.closest("[data-listening-body]")!;
          const range = document.createRange(); range.selectNodeContents(el);
          const lines = [...range.getClientRects()];
          const body = owner.getBoundingClientRect();
          return { firstWhole: lines[0].top >= body.top && lines[0].bottom <= body.bottom, fits: el.getBoundingClientRect().height <= body.height };
        });
        expect(bounds.firstWhole).toBe(true);
        if (bounds.fits) await expect(heading).toBeInViewport({ ratio: .99 });
        else {
          await expect(page.getByTestId("more-below")).toBeVisible();
          await page.getByTestId("more-below").click();
          await expect.poll(() => heading.evaluate(el => {
            const owner = el.closest("[data-listening-body]")!;
            const range = document.createRange(); range.selectNodeContents(el);
            const last = [...range.getClientRects()].at(-1)!;
            const body = owner.getBoundingClientRect();
            return last.top >= body.top && last.bottom <= body.bottom;
          })).toBe(true);
        }
      } else await expect(heading).toBeInViewport({ ratio: .99 });
      if (warning === "stop") await expect(card.getByText("Hang up now.", { exact: true })).toBeInViewport({ ratio: .99 });
    });
  }
});
