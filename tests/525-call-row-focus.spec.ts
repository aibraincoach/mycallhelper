import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";

test("the keyboard outline around a saved call has room on both sides", async ({ page }, testInfo) => {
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
    await page.screenshot({ path: testInfo.outputPath(`${width}.png`) });
    expect.soft(measurement.clips, `${width}px outline clipping`).toEqual([]);
    expect.soft(measurement.cutWords, `${width}px words clipping`).toEqual([]);
  }
});

// Main (34d92fe4) has document dimensions exactly equal to the viewport
// in all eight cases, with the same 30 saved calls.
for (const textStep of [0, 4]) {
  test(`only the call list scrolls at ${textStep === 0 ? 100 : 200}% text`, async ({ page }, testInfo) => {
    await seedSettings(page, { textStep, contrast: "normal" });
    await page.goto("/my-calls");
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
      for (let i = 0; i < 30; i++) {
        await db.putCall({ id: `call-${i}`, title: "Kevin from the phone company", startTime: new Date(Date.UTC(2026, 11, 20, 10, i)).toISOString(), length: 60, about: [], notes: [], fullText: "Hello.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false });
      }
    });
    await page.reload();
    const rows = page.getByTestId("call-row");
    const list = page.getByTestId("call-list");
    const shell = page.getByTestId("my-calls-screen");
    const deleteAll = page.getByTestId("delete-all-calls");
    await expect(rows).toHaveCount(30);
    await page.evaluate(() => document.fonts.ready);

    for (const [width, height] of [[768, 1024], [820, 700], [1024, 768], [1366, 768]]) {
      const cell = `${width}x${height}-${textStep === 0 ? 100 : 200}`;
      await page.setViewportSize({ width, height });
      await page.keyboard.press("Tab");

      for (const end of ["first", "last"] as const) {
        const row = end === "first" ? rows.first() : rows.last();
        await list.evaluate((el, end) => { el.scrollTop = end === "first" ? 0 : el.scrollHeight; }, end);
        await row.focus();
        await expect(row).toBeFocused();
        await expect(row).toHaveCSS("outline-width", "3px");
        await expect(row).toHaveCSS("outline-offset", "3px");
        // The first row follows the helper and date heading. Center it within
        // the scrollport so that the complete outline is above the list fade.
        if (end === "first") await row.evaluate(el => el.scrollIntoView({ block: "center" }));
        const metrics = await row.evaluate(el => {
          const list = el.closest('[data-testid="call-list"]') as HTMLElement;
          const shell = el.closest('[data-testid="my-calls-screen"]') as HTMLElement;
          const box = el.getBoundingClientRect();
          const scrollport = list.getBoundingClientRect();
          const shellBox = shell.getBoundingClientRect();
          const ring = { left: box.left - 6, right: box.right + 6, top: box.top - 6, bottom: box.bottom + 6 };
          return {
            docWidth: document.documentElement.scrollWidth,
            docHeight: document.documentElement.scrollHeight,
            pageX: window.scrollX,
            pageY: window.scrollY,
            shellScrollTop: shell.scrollTop,
            shellScrollLeft: shell.scrollLeft,
            scrollTop: list.scrollTop,
            maxScroll: list.scrollHeight - list.clientHeight,
            ringInside: ring.left >= Math.max(scrollport.left, shellBox.left) - 0.5 &&
              ring.right <= Math.min(scrollport.right, shellBox.right) + 0.5 &&
              ring.top >= scrollport.top + 24 - 0.5 &&
              ring.bottom <= Math.min(scrollport.bottom - 24, shellBox.bottom) + 0.5,
            listInsideShell: scrollport.bottom <= shellBox.bottom + 0.5,
          };
        });
        expect.soft(metrics.docWidth, cell).toBeLessThanOrEqual(width);
        expect.soft(metrics.docHeight, cell).toBeLessThanOrEqual(height);
        expect.soft(metrics.pageX, cell).toBe(0);
        expect.soft(metrics.pageY, cell).toBe(0);
        expect.soft(metrics.shellScrollTop, cell).toBe(0);
        expect.soft(metrics.shellScrollLeft, cell).toBe(0);
        expect.soft(metrics.maxScroll, cell).toBeGreaterThan(0);
        expect.soft(metrics.ringInside, `${cell} ${end} outline`).toBe(true);
        expect.soft(metrics.listInsideShell, cell).toBe(true);
        if (end === "last") {
          expect.soft(metrics.scrollTop, cell).toBeCloseTo(metrics.maxScroll, 0);
          await expect(deleteAll).toBeInViewport({ ratio: 1 });
          const bounds = await deleteAll.boundingBox();
          const shellBounds = await shell.boundingBox();
          expect.soft(bounds!.y + bounds!.height, cell).toBeLessThanOrEqual(shellBounds!.y + shellBounds!.height);
        }
        // Sample the strip below the shell for any visible descendant hit.
        const below = await shell.evaluate(el => {
          const box = el.getBoundingClientRect();
          for (let y = Math.ceil(box.bottom); y < innerHeight; y++) {
            for (let x = Math.ceil(box.left); x < box.right; x += 4) {
              const hit = document.elementFromPoint(x, y);
              if (hit && el.contains(hit)) return true;
            }
          }
          return false;
        });
        expect.soft(below, `${cell} ${end} below shell`).toBe(false);
        await page.screenshot({ path: testInfo.outputPath(`${cell}-${end}.png`) });
      }
    }
  });
}
