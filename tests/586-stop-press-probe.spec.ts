import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

test.use({ hasTouch: true, allowedConsoleErrors: [/503|Failed to load resource/] });
for (const mode of ["touch", "mouse"] as const) {
  test(`Stop press across problem transition (${mode})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    let release!: () => void;
    let failedRequest = false;
    let requests = 0;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/check", async route => {
      if (String(route.request().postDataJSON()?.text).includes("Read me the code")) {
        requests++;
        failedRequest = true;
        await hold;
        await route.fulfill({ status: 503, contentType: "application/json", body: '{"ok":false,"error":"unavailable"}' });
      } else await route.fallback();
    });
    await openScripted(page);
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note").last()).toBeVisible();
    await say(page, SAMPLE_LINES[4]);
    await expect.poll(() => failedRequest).toBe(true);
    await page.evaluate(() => {
      const events: Array<{type:string,target:string|null}> = [];
      (window as any).__pressEvents = events;
      for (const type of ["pointerdown", "pointerup", "pointercancel", "click"]) document.addEventListener(type, event => {
        const target = (event.target as Element).closest("[data-testid]");
        events.push({ type, target: target?.getAttribute("data-testid") ?? null });
      }, true);
    });
    const start = (await page.getByTestId("stop-listening").boundingBox())!;
    const x = Math.round(start.x + start.width / 2), y = Math.round(start.y + start.height / 2);
    const cdp = await page.context().newCDPSession(page);
    if (mode === "touch") await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    else { await page.mouse.move(x,y); await page.mouse.down(); }
    release();
    await expect(page.getByTestId("problem-d")).toBeVisible();
    const next = (await page.getByTestId("stop-listening").boundingBox())!;
    const under = await page.evaluate(({x,y}) => document.elementFromPoint(x,y)?.closest("[data-testid]")?.getAttribute("data-testid"), { x,y });
    if (mode === "touch") await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await page.mouse.up();
    await page.waitForTimeout(500);
    const result = await page.evaluate(() => ({ events: (window as any).__pressEvents, active: !!sessionStorage.getItem("mch.activeCall"), after: !!document.querySelector('[data-testid="after-card"]') }));
    console.log("STOP PRESS", JSON.stringify({ mode, start, next, under, requests, ...result }));
    expect(result.events[0]).toEqual({type:"pointerdown",target:"stop-listening"});
    expect(result.events.at(-1)).toEqual({type:"click",target:"stop-listening"});
    expect(result.active).toBe(false);
    expect(result.after).toBe(true);
    expect(under).toBe("stop-listening");
  });
}
