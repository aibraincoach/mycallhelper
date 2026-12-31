import { waitForWarningScrollHold } from "./helpers";
import type { Page } from "@playwright/test";
import { messages } from "@/lib/i18n";
import { expect, test } from "./fixtures";

if (process.env.MCH_TEST_CPU_SLOW) test.beforeEach(async ({page,context}) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
});
import { seedSettings } from "./helpers";
import { previewLang, SARAH_PHONE } from "./i18n-helpers";
import { openScripted, routeChecks, SAMPLE_LINES, sampleReply, say } from "./listening-script";

// Issue 432: to make the problem card fit, the app used to remove its words, "please hang up and
// call back on a number you trust" among them. Now every word stays, at every size: each line can
// be brought into view, and so can Try again. If the card's end is hidden, "More below" says so.
const SIZES = [
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [412, 732],
  [844, 390],
] as const;

const problem = (page: Page, kind: "c" | "d") =>
  page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem(k), kind);

for (const lang of ["en", "fr", "es"] as const)
  for (const kind of ["c", "d"] as const)
    test(`every word of card ${kind} can be read, and Try again reached, ${lang}`, async ({ page }) => {
      test.setTimeout(120_000);
      const t = messages(lang).problems;
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE });
      await say(page, SAMPLE_LINES[0]);
      await problem(page, kind);
      const card = page.getByTestId(`problem-${kind}`);
      await expect(card).toBeVisible();
      for (const step of [0, 1, 2, 3, 4]) {
        await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
        for (const [width, height] of SIZES) {
          const cell = `${width}x${height} ${100 + step * 25}%`;
          await page.setViewportSize({ width, height });
          await page.evaluate(() => (document.querySelector("[data-listening-body]")!.scrollTop = 0));
          await page.waitForTimeout(250);
          // innerText leaves out what CSS hides.
          const words = (await card.innerText()).replace(/\s+/g, " ").trim();
          expect.soft(words, `${cell}: every word is on the card`).toBe(`${t[kind].title} ${t[kind].text}`.replace(/\s+/g, " "));
          const m = await card.evaluate((el) => {
            const body = document.querySelector<HTMLElement>(innerWidth>=1024?".v5-status-scroll":"[data-listening-body]")!;
            const floor = () => {
              const bar = document.querySelector('[data-testid="listen-bar"]')?.getBoundingClientRect();
              return Math.min(bar?.height ? bar.top : innerHeight, body.getBoundingClientRect().bottom, innerHeight);
            };
            const rects = () => {
              const out: DOMRect[] = [];
              const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
              const range = document.createRange();
              for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                range.selectNodeContents(n);
                out.push(...[...range.getClientRects()].filter((r) => r.width > 2));
              }

              return out;
            };
            const below = Math.max(...rects().map((r) => r.bottom)) - floor();
            // Issue 444: once the whole card shows, the pill may read "Notes below" instead.
            const pill = !!document.querySelector('[data-testid="more-below"]');
            const canScroll = /auto|scroll/.test(getComputedStyle(body).overflowY);
            const stuck: number[] = [];
            for (let i = 0; i < rects().length; i += 1) {
              if (canScroll) {
                body.scrollTop = 0;
                body.scrollTop = Math.max(0, rects()[i].bottom - floor() + 2);
              }
              const r = rects()[i];
              const top = body.getBoundingClientRect().top;
              if (r.top < top - 1 || r.bottom > floor() + 1 || r.left < 0 || r.right > innerWidth) stuck.push(i);
            }
            body.scrollTop = 0;
            return { below, pill, stuck };
          });
          expect.soft(m.stuck, `${cell}: lines that can't be brought into view`).toEqual([]);
          if (m.below > 4) expect.soft(m.pill, `${cell}: ${Math.round(m.below)}px is hidden, so the pill shows`).toBe(true);

        }
      }
      // From the smallest screen at the largest text, the pill leads to Try again.
      await page.setViewportSize({ width: 320, height: 568 });
      const pill = page.getByTestId("more-below");
      await expect(pill).toBeVisible();
      for (let i = 0; i < 6 && (await pill.isVisible()); i += 1) {
        await pill.click();
        await page.waitForTimeout(300);
      }
      await expect(page.getByTestId("listening-try-again")).toBeInViewport({ ratio: 0.99 });
      await expect(pill).toBeHidden();
    });

test("More below never sits over a STOP that arrives while a problem card is up", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH_PHONE });
  await say(page, SAMPLE_LINES[0]);
  await problem(page, "d");
  await expect(page.getByTestId("problem-d")).toBeVisible();
  const pill = page.getByTestId("more-below");
  await expect(pill).toBeVisible();
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  // Issue 413: STOP may have its own button here, never the problem card's, and never on its headline.
  await expect(page.locator('.listen-more[data-for^="problem"]')).toHaveCount(0);
  await expect(page.locator(".v5-stop-hangup")).toBeInViewport({ ratio: 0.99 });
  if (await pill.isVisible()) {
    const headline = (await page.locator(".v5-stop-hangup").boundingBox())!;
    expect((await pill.boundingBox())!.y).toBeGreaterThanOrEqual(headline.y + headline.height);
  }
});

for (const [width,height] of [[360,640],[800,720],[1366,768]]) {
  test(`problem arrival returns to top ${width}x${height}`, async ({page})=>{
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep:4,contrast:"normal"});
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH_PHONE});
    await say(page,SAMPLE_LINES[0]);
    const body=page.locator(width>=1024?".v5-status-scroll":"[data-listening-body]");
    await waitForWarningScrollHold(page);
    await body.evaluate(el=>el.scrollTop=el.scrollHeight);
    await problem(page,"d");
    const title=page.getByTestId("problem-d").locator("h2");
    await expect(title).toBeVisible();
    await expect.poll(()=>body.evaluate(el=>el.scrollTop)).toBe(0);
    const initial=await title.evaluate(el=>{
      const range=document.createRange();range.selectNodeContents(el);
      const owner=el.closest(innerWidth>=1024?".v5-status-scroll":"[data-listening-body]")!.getBoundingClientRect();
      const ctx=document.createElement("canvas").getContext("2d")!;
      const style=getComputedStyle(el);
      ctx.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const metric=ctx.measureText((el.textContent??"").trim().split(/\s+/).at(-1)!);
      const rects=[...range.getClientRects()];
      return rects.map((r,i)=>({top:r.top,bottom:r.bottom,inkBottom:i===rects.length-1?r.bottom-metric.fontBoundingBoxDescent+metric.actualBoundingBoxDescent:r.bottom,ownerTop:owner.top,ownerBottom:owner.bottom}));
    });
    console.log("problem arrival heading pixels",width,height,initial);
    expect(initial[0].top).toBeGreaterThanOrEqual(initial[0].ownerTop-1);
    if(initial.some(r=>r.bottom>r.ownerBottom+1)) await expect(page.getByTestId("more-below")).toBeVisible();
    // V5 first-view problem heading must be visible without moving the page.
    expect(initial.at(-1)!.inkBottom).toBeLessThanOrEqual(initial.at(-1)!.ownerBottom-1);
    await waitForWarningScrollHold(page);
    await body.evaluate(el=>el.scrollTop=el.scrollHeight);
    const endpoint = await body.evaluate(async el => {
      let previous = "", stable = 0;
      const deadline = performance.now() + 4000;
      while (stable < 10) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        if (performance.now() > deadline) throw new Error("Scroll end did not settle");
        const state = `${el.clientHeight}:${el.scrollHeight}`;
        const atEnd = Math.abs(el.scrollTop + el.clientHeight - el.scrollHeight) <= 1;
        stable = !document.querySelector('[data-testid="more-below"]') && atEnd && state === previous ? stable + 1 : 0;
        previous = state;
      }
      return el.scrollTop;
    });
    if (process.env.MCH_SCROLL_SABOTAGE) await body.evaluate(el => setTimeout(() => el.scrollTo(0, 0), 200));
    await page.waitForTimeout(500);
    expect(await body.evaluate(el=>el.scrollTop)).toBe(endpoint);
    expect(await body.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThanOrEqual(1);
  });
}
