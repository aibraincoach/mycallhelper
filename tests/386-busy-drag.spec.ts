// Guard: new lines keep arriving while a finger drags up or a wheel turns.
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";
test.use({ hasTouch: true });
for (const view of [{width:390,height:844,outer:false},{width:360,height:640,outer:true},{width:768,height:1024,outer:true}])
for (const how of ["touch", "wheel"] as const)
  test(`busy ${how} ${view.width}x${view.height}`, async ({ page, context }) => {
    test.setTimeout(180_000);
    let count = view.outer ? 16 : 8;
    const replyFor: ReplyFor = () => ({ level: "ok", notes: Array.from({ length: count }, (_, i) => `Short note ${i + 1}: they asked about the bill.`), reasons: [], highlight: null });
    await page.setViewportSize({ width: view.width, height: view.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    const checks = await routeChecks(page, replyFor);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(count, { timeout: 15_000 });
    const panel = page.getByTestId("note-scroll");
    await expect.poll(() => panel.evaluate(el => getComputedStyle(el).overflowY === "visible")).toBe(view.outer);
    const s = view.outer ? page.locator("[data-listening-body]") : panel;
    const gap = () => s.evaluate((el) => Math.round(el.scrollHeight - el.clientHeight - el.scrollTop));
    const box = (await s.boundingBox())!;
    const x = Math.round(box.x + box.width / 2);
    const y0 = Math.round(box.y + 12);
    const cdp = await context.newCDPSession(page);
    let pulled = 0;
    const gaps: number[] = [];
    let said = 0;
    const attempts = view.outer ? 3 : 15;
    for (let t = 0; t < attempts; t++) {
      // A completed check can grow the note list immediately before the reset.
      // Wait for the note geometry to reach the compositor before using real input.
      await expect(page.getByTestId("note")).toHaveCount(count);
      await s.evaluate(async el => {
        let last = "", stable = 0;
        while (stable < 4) {
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          const size = `${el.scrollHeight}/${el.clientHeight}`;
          stable = size === last ? stable + 1 : 0;
          last = size;
        }
      });
      await page.mouse.move(x, box.y + box.height / 2);
      await page.mouse.wheel(0, 10000);
      await expect.poll(gap).toBeLessThanOrEqual(1);
      await page.waitForTimeout(250);
      count += 1;
      let on = true;
      const talk = (async () => { while (on) { said += 1; await say(page, `Fact ${said}.`); } })();
      try {
        if (how === "touch") {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0, id: 1 }] });
          for (let i = 1; i <= 12; i++) {
            await page.waitForTimeout(20);
            await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + 5 * i, id: 1 }] });
          }
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        } else {
          await page.mouse.move(x, y0 + 20);
          for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -30); await page.waitForTimeout(60); }
        }
      } finally {
        on = false;
        await talk;
      }
      await page.waitForTimeout(500);
      const g = await gap();
      gaps.push(g);
      if (g < 20) pulled += 1;
    }
    console.log(`386 busy ${how}: pulled back ${pulled} of ${attempts}, lines said ${said}, px above the end: ${gaps.join(" ")}`);
    // This mock returns cumulative notes for one segment only.
    expect(Math.max(...checks.map(check => check.text.length))).toBeLessThanOrEqual(12_000);
    expect(pulled, "no attempt pulls the person back to the end").toBe(0);
    if (how === "wheel") expect(Math.min(...gaps), "all three wheel notches scroll at least 90px").toBeGreaterThanOrEqual(90);
  });
