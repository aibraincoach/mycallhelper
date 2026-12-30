import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang, seed, seededCalls } from "./i18n-helpers";
import { FIRST_VISIT_KEY } from "@/lib/firstVisit";

// The app name touches the first button on narrow phones. Measured, not a width
// list: when the words would come within 8px of the first button, only the mark
// shows; the clipped words stay the brand's accessible name, and the mark and
// the buttons keep their size.

const PAGES = [
  { name: "front", path: "" },
  { name: "help", path: "help" },
  { name: "welcome", path: "welcome" },
] as const;

for (const p of PAGES) {
  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "360x640", width: 360, height: 640 },
    { name: "390x844", width: 390, height: 844 },
  ] as const) {
    for (const step of [0, 1, 2, 3, 4] as const) {
      for (const lang of ["en", "fr", "es"] as const) {
        test(`topbar ${p.name} ${c.name} step ${step} ${lang}: words clear or mark only`, async ({ page }) => {
          await page.setViewportSize({ width: c.width, height: c.height });
          await seedSettings(page, { textStep: step, contrast: "normal" });
          if (lang !== "en") await previewLang(page, lang);
          await page.goto(`${APP}${p.path}`);
          await waitForHydration(page);
          await page.evaluate(() => document.fonts.ready);
          const header = page.getByTestId("top-bar");
          const brand = page.getByTestId("top-bar-brand");
          if ((await brand.count()) === 0 || !(await brand.isVisible())) {
            // No brand on this bar (narrow Help): nothing to hide.
            await expect(header.getByTestId("top-bar-title")).toBeHidden();
            return;
          }
          const m = await header.evaluate((el) => {
            // The line of words itself: its box can be narrower than the words.
            const title = el.querySelector('[data-testid="top-bar-title"]');
            const range = document.createRange();
            if (title) range.selectNodeContents(title);
            const words = range.getBoundingClientRect();
            const right = el.lastElementChild as HTMLElement;
            const first = right.firstElementChild!.getBoundingClientRect();
            const mark = el.querySelector('[data-testid="top-bar-brand"] img')!.getBoundingClientRect();
            return {
              markOnly: !title || !title.getClientRects().length,
              gap: first.left - words.right,
              wordsW: words.width,
              shownW: title?.getBoundingClientRect().width ?? 0,
              markW: mark.width,
              markH: mark.height,
            };
          });
          const cell = `topbar ${p.name} ${c.name} step ${step} ${lang}`;
          // The mark keeps its designed size: 20px on narrow phones, 26 above.
          expect(m.markW, `${cell}: mark keeps its width`).toBeCloseTo(32, 0);
          expect(m.markH, `${cell}: mark keeps its height`).toBeCloseTo(32, 0);
          if (m.markOnly) {
            expect(m.shownW, `${cell}: words hidden, mark only`).toBeLessThanOrEqual(2);
            await expect(brand).toHaveAccessibleName("My Call Helper");
            const hit = await brand.evaluate(el => {
              const r = el.getBoundingClientRect();
              const y = (r.top+r.bottom)/2;
              const controls = [...el.closest("header")!.querySelectorAll("a,button")].filter(c => c !== el);
              const overlap = controls.some(c => { const b=c.getBoundingClientRect(); return b.width>0 && b.height>0 && b.right>r.left-6 && b.left<r.right+6 && b.bottom>r.top && b.top<r.bottom; });
              return {overlap,height:r.height, left:el.contains(document.elementFromPoint(r.left-5.9,y)),right:el.contains(document.elementFromPoint(r.right+5.9,y))};
            });
            expect(hit.height).toBeGreaterThanOrEqual(48);
            expect(hit.left).toBe(true);
            expect(hit.right).toBe(true);
            expect(hit.overlap).toBe(false);
          } else {
            expect(m.wordsW, `${cell}: words visible`).toBeGreaterThan(10);
            expect(m.gap, `${cell}: words 8px clear of the first button`).toBeGreaterThanOrEqual(8);
          }
        });
      }
    }
  }
}

test("topbar buttons never shrink when the text grows", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const widths: number[][] = [];
  for (const step of [0, 4] as const) {
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(`${APP}`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    widths.push(
      await page.getByTestId("top-bar").evaluate((el) => {
        const right = el.lastElementChild as HTMLElement;
        return [...right.children].map((b) => b.getBoundingClientRect().width);
      }),
    );
  }
  expect(widths[0].length).toBeGreaterThan(0);
  expect(widths[1]).toHaveLength(widths[0].length);
  for (const [i, w] of widths[0].entries()) {
    expect(widths[1][i], `button ${i} never shrinks at 200%`).toBeGreaterThanOrEqual(w - 1);
  }
});

// After the first visit "My calls" is in the bar too: that is where the words ran into it.
for (const width of [320,360,390,600,768]) for(const step of [0,1,2,3,4]) for(const contrast of ["normal","high"] as const) {
  test(`topbar with My calls ${width} step ${step} ${contrast}: route and hit areas`,async({page})=>{
    await page.setViewportSize({width,height:640});await seedSettings(page,{textStep:step,contrast});
    await seed(page,{helper:null,calls:[seededCalls("en").ok]});
    await page.goto(`${APP}welcome?mode=edit`);await waitForHydration(page);await page.evaluate(()=>document.fonts.ready);
    const myCalls=page.getByTestId("top-bar-my-calls"),brand=page.getByTestId("top-bar-brand");
    if(width<600){await expect(myCalls).toBeHidden();expect(await page.getByRole("link",{name:"My calls",exact:true}).count()).toBe(0);}
    else await expect(myCalls).toBeVisible();
    const metrics=await page.getByTestId("top-bar").evaluate(el=>{
      const controls=[...el.querySelectorAll("a,button")].filter(e=>e.getClientRects().length);
      const bounds=controls.map(e=>{const r=e.getBoundingClientRect();const mark=e.matches('[data-mark-only="true"]');return {id:e.getAttribute("data-testid"),left:r.left-(mark?6:0),right:r.right+(mark?6:0),top:r.top,bottom:r.bottom};});
      return {bounds,overlap:bounds.flatMap((a,i)=>bounds.slice(i+1).filter(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top).map(b=>[a.id,b.id]))};
    });
    expect(metrics.overlap).toEqual([]);for(const b of metrics.bounds) expect(b.bottom-b.top).toBeGreaterThanOrEqual(48);
    await expect(brand).toHaveAttribute("href","/my-calls");await brand.click();await expect(page).toHaveURL(/\/my-calls$/);
  });
}
test("brand without a saved call returns to front page",async({page})=>{
  await page.goto(`${APP}welcome?mode=edit`);await waitForHydration(page);const brand=page.getByTestId("top-bar-brand");await expect(brand).toHaveAttribute("href","/");await brand.click();await expect(page).toHaveURL(/\/$/);
});

import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

test.use({ allowedConsoleErrors: [/503|Service Unavailable/] });

test("V5 call header stays one row for all phone text sizes and statuses", async ({ page }) => {
  await page.clock.install();
  await routeChecks(page, sampleReply);
  await openScripted(page);
  await say(page, SAMPLE_LINES[0]);
  const header = page.getByTestId("top-bar");
  const timer = page.getByTestId("listening-timer");
  const check = async () => {
    for (const width of [320,360,390]) for (const step of [0,1,2,3,4]) {
      await page.setViewportSize({width,height:640});
      await page.evaluate(step => document.documentElement.dataset.textStep=String(step),step);
      await expect(header).toHaveCSS("height","72px");
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const geometry = await header.evaluate(el => {
        const brand = el.querySelector<HTMLElement>('[data-testid="listening-pill"], [data-testid="top-bar-brand"]')!;
        const actions = el.querySelector("nav")!.getBoundingClientRect();
        const text = brand.querySelector(":scope > span:last-child");
        if (!text || !text.getClientRects().length) {
          const mark = brand.getBoundingClientRect();
          return {right:mark.right,actions:actions.left,top:mark.top,bottom:mark.bottom,header:72,size:"",text:""};
        }
        const r = document.createRange(); r.selectNodeContents(text);
        const bounds = r.getBoundingClientRect();
        return {right:bounds.right,actions:actions.left,top:bounds.top,bottom:bounds.bottom,header:el.getBoundingClientRect().bottom,size:getComputedStyle(text).fontSize,text:text.textContent};
      });
      expect(geometry.right, `${width} ${step}: ${JSON.stringify(geometry)}`).toBeLessThanOrEqual(geometry.actions-7.9);
      expect(geometry.top).toBeGreaterThanOrEqual(0);
      expect(geometry.bottom).toBeLessThanOrEqual(geometry.header);
    }
  };
  await expect(timer).toBeVisible();
  await check();
  await page.clock.fastForward(44 * 60 * 1000);
  await expect(timer).toContainText("44:");
  await check();
  await page.evaluate(() => window.__myCallHelperScript!.problem("c"));
  await expect(header.getByTestId("listening-status")).toHaveText("Not listening");
  await check();
  await page.evaluate(() => window.__myCallHelperScript!.recovered());
  await page.route("**/api/check", route => route.fulfill({status:503,body:""}));
  await say(page,"A new line to check.");
  await expect(header.getByTestId("listening-status")).toHaveText("Not checking");
  await check();
  await page.clock.fastForward(1000);
  await page.getByTestId("stop-listening").click();
  await expect(header.getByTestId("listening-problem-status")).toHaveText("Call ended");
  await check();
});
