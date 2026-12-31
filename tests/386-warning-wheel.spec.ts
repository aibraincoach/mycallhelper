import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";

const notes = Array.from({ length: 24 }, (_, i) => `Note ${i + 1}: they discussed the payment.`);
const longReason = Array.from({ length: 12 }, () => "Hang up and call the number you already know.").join(" ");

for (const [width, height] of [[1366, 768], [820, 1180]] as const) {
  for (const textStep of [0, 4] as const) {
    for (const warning of ["stop", "careful", "problem"] as const) {
      for (const interval of [16, 60] as const) {
        test(`386 trackpad ${warning} ${width}x${height} ${100+textStep*25}% ${interval}ms`, async ({ page: initialPage, context }) => {
          test.setTimeout(90_000);
          for (let attempt = 0; attempt < 3; attempt++) {
          const page = attempt === 0 ? initialPage : await context.newPage();
          await page.setViewportSize({ width, height });
          await seedSettings(page, { textStep, contrast: "normal" });
          await routeChecks(page, () => ({ level: "ok", notes, reasons: [], highlight: null }));
          await openScripted(page, { helper: SARAH });
          await say(page, SAMPLE_LINES[0]);
          await expect(page.getByTestId("note")).toHaveCount(notes.length);
          await page.waitForTimeout(3100);
          let release: (() => void) | undefined;
          if (warning !== "problem") {
            let ready: (() => void) | undefined;
            const pending = new Promise<void>(resolve => { ready = resolve; });
            await page.route("**/api/check", async route => {
              const body = JSON.parse(route.request().postData() ?? "{}");
              await new Promise<void>(resolve => { release = resolve; ready?.(); });
              await route.fulfill({ status: 200, contentType: "application/json",
                body: JSON.stringify({ ok: true, seq: body.seq, level: warning, notes,
                  reasons: [{ quote: SAMPLE_LINES[1], why: longReason }], highlight: notes.length-1, provider: "test", fellBack: false }) });
            });
            await say(page, SAMPLE_LINES[1]);
            await pending;
          }
          const owner = page.locator(width >= 1024 ? ".v5-status-scroll" : "[data-listening-body]");
          const box = (await owner.boundingBox())!;
          await page.mouse.move(box.x + box.width/2, box.y + Math.min(80, box.height/2));
          if (warning !== "problem") await page.exposeFunction("release386Wheel", () => release!());
          const card = page.getByTestId(warning === "problem" ? "problem-d" : `status-${warning}`);
          await page.evaluate(warning => {
            const trace: { at: number; timestamp: number; prevented: boolean; warned: boolean; cancelable: boolean; top: number }[] = [];
            (window as any).__wheel386 = trace;
            let distance = 0;
            let fired = false;
            const testId = warning === "problem" ? "problem-d" : `status-${warning}`;
            const owner = document.querySelector<HTMLElement>(innerWidth >= 1024 ? ".v5-status-scroll" : "[data-listening-body]")!;
            const frames = { active: true, maximum: 0 };
            (window as any).__wheelFrames386 = frames;
            const frame = () => {
              if (!frames.active) return;
              if (document.querySelector(`[data-testid="${testId}"]`)) frames.maximum = Math.max(frames.maximum, owner.scrollTop);
              requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
            document.addEventListener("wheel", event => {
              distance += event.deltaY;
              trace.push({ at: performance.now(), timestamp: event.timeStamp, prevented: event.defaultPrevented, cancelable: event.cancelable, top: owner.scrollTop, warned: !!document.querySelector(`[data-testid="${testId}"]`) });
              if (!fired && distance >= 200) {
                fired = true;
                if (warning === "problem") window.__myCallHelperScript!.problem("d");
                else void (window as any).release386Wheel();
              }
            }, { passive: true });
          }, warning);
          const cdp = await context.newCDPSession(page);
          const x = Math.round(box.x + box.width/2);
          const y = Math.round(box.y + Math.min(80, box.height/2));
          await Promise.all(Array.from({ length: 13 }, (_, i) => new Promise<void>((resolve, reject) => {
            setTimeout(() => {
              cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: i < 5 ? 40 : 45, timestamp: Date.now()/1000 })
                .then(() => resolve(), reject);
            }, i * interval);
          })));
          await expect(card).toBeVisible();
          const trace = await page.evaluate(() => (window as any).__wheel386 as { at: number; timestamp: number; prevented: boolean; warned: boolean; cancelable: boolean; top: number }[]);
          const maximum = await page.evaluate(() => {
            const frames = (window as any).__wheelFrames386;
            frames.active = false;
            return frames.maximum as number;
          });
          console.log("TRACKPAD", warning, width, textStep, interval, trace, "maximum visible scroll", maximum, await owner.evaluate(el=>el.scrollTop));
          const intervals = trace.slice(1).map((event,i) => event.timestamp - trace[i].timestamp);
          if (intervals.some(gap => gap >= 150)) {
            console.log("INVALID NATIVE CADENCE", warning, width, textStep, interval, attempt + 1, intervals);
            await page.close();
            expect(attempt, "three fresh pages must deliver a continuous native wheel sequence").toBeLessThan(2);
            continue;
          }
          expect(intervals.every(gap => gap < 150)).toBe(true);
          const afterWarning = trace.filter(event => event.warned);
          expect(afterWarning.length).toBeGreaterThan(0);
          expect(afterWarning.filter(event => event.cancelable).every(event => event.prevented)).toBe(true);
          expect(maximum).toBeLessThanOrEqual(1);
          expect(await owner.evaluate(el=>el.scrollTop)).toBe(0);
          await expect(card.getByRole("heading").first()).toBeInViewport({ ratio: .99 });
          await page.waitForTimeout(200);
          // A fresh wheel must be accepted even when this column happens to fit.
          await page.mouse.wheel(0,100);
          await page.waitForTimeout(100);
          expect(await page.evaluate(() => (window as any).__wheel386.at(-1).prevented)).toBe(false);
          const room = await owner.evaluate(el=>el.scrollHeight-el.clientHeight);
          if (room > 1) expect(await owner.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
          if (attempt > 0) await page.close();
          break;
          }
        });
      }
    }
  }
}

for (const input of ["first wheel", "held PageDown"] as const) {
  test(`386 ${input}: a fresh reading input releases a new warning`, async ({page}) => {
    await page.setViewportSize({width:820,height:1180});
    await seedSettings(page,{textStep:4,contrast:"normal"});
    await routeChecks(page,()=>({level:"ok",notes,reasons:[],highlight:null}));
    await openScripted(page,{helper:SARAH});
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(notes.length);
    const owner=page.locator("[data-listening-body]");
    const box=(await owner.boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+80);
    if(input==="held PageDown") {
      await page.getByTestId("note-scroll").focus();
      await page.keyboard.down("PageDown");
    }
    await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
    await expect(page.getByTestId("problem-d")).toBeVisible();
    await page.evaluate(()=>{
      (window as any).__fresh386=[];
      for(const kind of ["wheel","keydown"]) document.addEventListener(kind,event=>(window as any).__fresh386.push(event.defaultPrevented));
    });
    if(input==="held PageDown") {
      // The first auto-repeat can be delayed much longer than the wheel interval.
      await page.waitForTimeout(300);
      for(let i=0;i<5;i++){await page.keyboard.down("PageDown");await page.waitForTimeout(60);}
      expect(await page.evaluate(()=>(window as any).__fresh386.every(Boolean))).toBe(true);
      expect(await owner.evaluate(el=>el.scrollTop)).toBe(0);
      await page.keyboard.up("PageDown");
      await page.keyboard.press("PageDown");
    } else await page.mouse.wheel(0,100);
    await page.waitForTimeout(150);
    expect(await page.evaluate(()=>(window as any).__fresh386.at(-1))).toBe(false);
    expect(await owner.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  });
}

test.describe("held scroll key without keyup", () => {
  test.use({ hasTouch: true });
  for (const input of ["wheel", "touch", "key"] as const) {
    test(`386 held PageDown releases for fresh ${input} without keyup`, async ({ page, context }) => {
      let count = notes.length;
      let warning = false;
      await page.setViewportSize({ width: 820, height: 1180 });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await routeChecks(page, () => ({
        level: warning ? "careful" : "ok",
        notes: Array.from({ length: count }, (_, i) => `Note ${i + 1}: they discussed the payment.`),
        reasons: warning ? [{ quote: SAMPLE_LINES[1], why: longReason }] : [],
        highlight: warning ? count - 1 : null
      }));
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("note")).toHaveCount(count);
      const owner = page.locator("[data-listening-body]");
      const box = (await owner.boundingBox())!;
      await page.getByTestId("note-scroll").focus();
      await page.keyboard.down("PageDown");
      await page.waitForTimeout(3100);
      warning = true;
      await say(page, SAMPLE_LINES[1]);
      await expect(page.getByTestId("status-careful")).toBeVisible();
      await page.keyboard.down("PageDown");
      count++;
      await say(page, SAMPLE_LINES[2]);
      await expect(page.getByTestId("note")).toHaveCount(count);
      await page.keyboard.down("PageDown");
      await page.waitForTimeout(200);
      expect(await owner.evaluate(el => el.scrollTop)).toBe(0);
      const x = Math.round(box.x + box.width / 2);
      const y = Math.round(box.y + box.height / 2);
      if (input === "wheel") {
        await page.mouse.move(x, y);
        await page.mouse.wheel(0, 100);
      } else if (input === "key") {
        await page.keyboard.press("ArrowDown");
      } else {
        const cdp = await context.newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
        for (let i = 1; i <= 5; i++) {
          await page.waitForTimeout(20);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i*20, id: 1 }] });
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
      await expect.poll(() => owner.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      await page.keyboard.up("PageDown");
    });
  }
});

test("386 STOP keeps queued trackpad wheel events blocked through a slow render", async ({ page, context }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, () => ({ level: "ok", notes, reasons: [], highlight: null }));
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(notes.length);
  let release: (() => void) | undefined;
  let ready: (() => void) | undefined;
  const pending = new Promise<void>(resolve => { ready = resolve; });
  await page.route("**/api/check", async route => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await new Promise<void>(resolve => { release = resolve; ready?.(); });
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      ok: true, seq: body.seq, level: "stop", notes,
      reasons: [{ quote: SAMPLE_LINES[1], why: longReason }], highlight: notes.length - 1, provider: "test", fellBack: false
    }) });
  });
  await say(page, SAMPLE_LINES[1]);
  await pending;
  await page.exposeFunction("releaseSlow386", () => release!());
  await page.evaluate(() => {
    const trace: { timestamp: number; handled: number; warned: boolean; prevented: boolean; cancelable: boolean }[] = [];
    (window as any).__slow386 = trace;
    document.addEventListener("wheel", event => {
      trace.push({timestamp:event.timeStamp, handled:performance.now(), warned:!!document.querySelector('[data-testid="status-stop"]'), prevented:event.defaultPrevented, cancelable:event.cancelable});
      if (trace.length === 5) void (window as any).releaseSlow386();
    });
    const observer = new MutationObserver(() => {
      if (!document.querySelector('[data-testid="status-stop"]')) return;
      observer.disconnect();
      const end = performance.now() + 250;
      while (performance.now() < end) { /* simulate a busy warning render */ }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  const owner = page.locator(".v5-status-scroll");
  const box = (await owner.boundingBox())!;
  const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + 80);
  const cdp = await context.newCDPSession(page);
  // Dispatch native wheel events on the input timeline without waiting for a
  // blocked renderer to acknowledge each event.
  await Promise.all(Array.from({ length: 16 }, (_, i) => new Promise<void>((resolve, reject) => {
    setTimeout(() => {
      cdp.send("Input.dispatchMouseEvent", {type:"mouseWheel", x, y, deltaX:0, deltaY:40, timestamp:Date.now()/1000})
        .then(() => resolve(), reject);
    }, i * 40);
  })));
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await page.waitForTimeout(100);
  const trace = await page.evaluate(() => (window as any).__slow386 as {timestamp:number;handled:number;warned:boolean;prevented:boolean;cancelable:boolean}[]);
  console.log("SLOW TRACKPAD", JSON.stringify(trace));
  expect(trace.some(event => event.warned && event.handled - event.timestamp >= 150)).toBe(true);
  expect(trace.filter(event => event.warned && event.cancelable).every(event => event.prevented)).toBe(true);
  expect(await owner.evaluate(el => el.scrollTop)).toBe(0);
  await expect(page.getByTestId("status-stop").getByRole("heading").first()).toBeInViewport({ratio:.99});
});

test("386 a real 200ms gap releases trackpad reading after a warning", async ({ page }) => {
  await page.setViewportSize({width:820,height:1180});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,()=>({level:"ok",notes,reasons:[],highlight:null}));
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(notes.length);
  const owner=page.locator("[data-listening-body]");
  const box=(await owner.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+80);
  await page.mouse.wheel(0,40);
  await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await page.waitForTimeout(200);
  await page.mouse.wheel(0,100);
  await expect.poll(()=>owner.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
});

test("386 zoom wheel during warning momentum is not cancelled", async ({ page, context }) => {
  await page.setViewportSize({width:820,height:1180});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,()=>({level:"ok",notes,reasons:[],highlight:null}));
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(notes.length);
  const owner=page.locator("[data-listening-body]");
  const box=(await owner.boundingBox())!;
  const x=Math.round(box.x+box.width/2), y=Math.round(box.y+80);
  await page.evaluate(()=> {
    document.addEventListener("wheel", event => {
      if (event.ctrlKey) document.body.dataset.zoomPrevented=String(event.defaultPrevented);
    });
  });
  const cdp=await context.newCDPSession(page);
  await cdp.send("Input.dispatchMouseEvent",{type:"mouseWheel",x,y,deltaX:0,deltaY:40});
  await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await cdp.send("Input.dispatchMouseEvent",{type:"mouseWheel",x,y,deltaX:0,deltaY:40,modifiers:2});
  await expect(page.locator("body")).toHaveAttribute("data-zoom-prevented","false");
});

test("386 hidden tab releases a warning hold after a lost keyup", async ({ page }) => {
  await page.setViewportSize({width:820,height:1180});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,()=>({level:"ok",notes,reasons:[],highlight:null}));
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(notes.length);
  const owner=page.locator("[data-listening-body]");
  await page.keyboard.down("PageDown");
  await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await page.evaluate(()=>{
    Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(300);
  await owner.evaluate(el=>el.scrollTop=100);
  await page.waitForTimeout(100);
  expect(await owner.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.up("PageDown");
});

test("386 modifier keys and zoom do not release old wheel momentum", async ({page,context}) => {
  await page.setViewportSize({width:820,height:1180});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,()=>({level:"ok",notes,reasons:[],highlight:null}));
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(notes.length);
  const owner=page.locator("[data-listening-body]");
  const box=(await owner.boundingBox())!;
  const x=Math.round(box.x+box.width/2),y=Math.round(box.y+80);
  const cdp=await context.newCDPSession(page);
  // Keep a simultaneous old scroll key held so renderer scheduling cannot
  // expire the hold before the queued trackpad sequence is delivered.
  await page.keyboard.down("PageDown");
  await page.evaluate(() => {
    document.addEventListener("wheel", () => {
      document.body.dataset.oldWheelSeen = "true";
    }, { once: true });
  });
  const timestamp=Date.now()/1000;
  await cdp.send("Input.dispatchMouseEvent",{type:"mouseWheel",x,y,deltaX:0,deltaY:40,timestamp});
  await expect(page.locator("body")).toHaveAttribute("data-old-wheel-seen","true");
  await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await page.keyboard.down("Control");
  await cdp.send("Input.dispatchMouseEvent",{type:"mouseWheel",x,y,deltaX:0,deltaY:20,modifiers:2,timestamp:timestamp+0.03});
  await page.keyboard.up("Control");
  await cdp.send("Input.dispatchMouseEvent",{type:"mouseWheel",x,y,deltaX:0,deltaY:100,timestamp:timestamp+0.06});
  await page.waitForTimeout(50);
  expect(await owner.evaluate(el=>el.scrollTop)).toBe(0);
  await page.keyboard.up("PageDown");
});

test("386 repeat of an old key after blur does not release the warning", async ({page}) => {
  await page.setViewportSize({width:820,height:1180});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,()=>({level:"ok",notes,reasons:[],highlight:null}));
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(notes.length);
  const owner=page.locator("[data-listening-body]");
  await page.keyboard.down("PageDown");
  await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await page.evaluate(()=>{
    document.addEventListener("keydown", event => {
      if (event.repeat && event.key === "PageDown") document.body.dataset.repeatPrevented=String(event.defaultPrevented);
    });
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
  });
  await page.keyboard.down("PageDown");
  await expect(page.locator("body")).toHaveAttribute("data-repeat-prevented","true");
  expect(await owner.evaluate(el=>el.scrollTop)).toBe(0);
  await page.keyboard.up("PageDown");
});

test("386 repeated focus loss does not prolong warning hold", async ({page}) => {
  await page.setViewportSize({width:820,height:1180});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,()=>({level:"ok",notes,reasons:[],highlight:null}));
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(notes.length);
  const owner=page.locator("[data-listening-body]");
  await page.keyboard.down("PageDown");
  await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
  await page.waitForTimeout(100);
  await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
  await page.waitForTimeout(90);
  await owner.evaluate(el=>el.scrollTop=100);
  await page.waitForTimeout(30);
  expect(await owner.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.up("PageDown");
});
