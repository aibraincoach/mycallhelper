import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 475 (designer on PR 474): beside a label that wraps, the icon sits 0.4em from the longest line,
// and icon and label are centred in the button as one group.

const SIZES = [[320, 568], [344, 700], [360, 640], [390, 844], [430, 932], [844, 390], [1366, 768]] as const;

const read = (page: Page, button: string) =>
  page.locator(button).first().evaluate((el) => {
    const range=document.createRange(); range.selectNodeContents(el);
    const lines=[...range.getClientRects()].filter(r=>r.width>1);
    const b=el.getBoundingClientRect();
    const left=Math.min(...lines.map(r=>r.left)),right=Math.max(...lines.map(r=>r.right));
    return {lines:lines.length,group:Math.abs((left+right-b.left-b.right)/2),font:parseFloat(getComputedStyle(el).fontSize),inside:left>=b.left-.5&&right<=b.right+.5};

  });

for (const [name, path, button] of [
  ["Start listening", "my-calls", '[data-testid="start-card"] button'],
  ["the sample call", "demo", '[data-testid="demo-start-button"]'],
] as const)
  for (const lang of ["en", "fr", "es"] as const)
    test(`${name}, ${lang}: V5 label is centred and readable`, async ({ page }) => {
      // The sample page waits for a press only where the browser holds sound back.
      await page.addInitScript(() => {
        Object.defineProperty(AudioContext.prototype, "state", { get: () => "suspended" });
        AudioContext.prototype.resume = () => new Promise(() => {});
      });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await page.goto(`${APP}${path}`);
      await waitForHydration(page);
      await expect(page.locator(button).first()).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => document.fonts.ready);
      const wrapped: string[] = [];
      let font = 0;
      for (const [width, height] of SIZES)
        // Up and down again, on the open page: the width follows both ways.
        for (const [i, step] of [0, 1, 2, 3, 4, 0].entries()) {
          await page.setViewportSize({ width, height });
          await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
          await page.waitForTimeout(80);
          const cell = `${name} ${lang} ${width}x${height} ${100 + step * 25}%`;
          const m = await read(page, button);
          expect.soft(m.group,`${cell}: label centred`).toBeLessThanOrEqual(2);
          expect.soft(m.inside, `${cell}: inside the button`).toBe(true);
          if (i < 5) expect.soft(m.font, `${cell}: the label never gets smaller`).toBeGreaterThanOrEqual(i ? font : 0);
          font = m.font;
          if (m.lines > 1) {
            wrapped.push(`${width}@${100 + step * 25}`);
            if (width === 320 && step === 4) await page.screenshot({ path: proofPath(`475-${path}-${lang}-320-200.png`) });
          }
        }
      console.log("475 wraps", name, lang, wrapped.join(" ") || "never");
    });

// Nothing hidden under the pinned button without the pill (designer, issue 413): the taller button can
// cover the ticks whole. Pressing the pill brings the last one up.
for (const lang of ["en", "fr", "es"] as const)
  test(`the sample page, ${lang}: every word shows, or More below leads to it`, async ({ page }) => {
    test.setTimeout(240_000);
    const shown: string[]=[];
    for(const [width,height] of SIZES) for(const step of [0,1,2,3,4]) {
        const cellPage=await page.context().newPage();
        await cellPage.addInitScript(()=>{Object.defineProperty(AudioContext.prototype,"state",{get:()=>"suspended"});AudioContext.prototype.resume=()=>new Promise(()=>{});});
        await seedSettings(cellPage,{textStep:step,contrast:"normal"});
        await previewLang(cellPage,lang);
        await cellPage.setViewportSize({width,height});
        await cellPage.goto(`${APP}demo`);
        await waitForHydration(cellPage);
        const start=cellPage.getByTestId("demo-start-button");
        await expect(start).toBeVisible();
        const pill=cellPage.locator('[data-testid="more-below"][data-shown="true"] button');
        const under=()=>cellPage.evaluate(()=>{
          const pin=document.querySelector('[data-testid="demo-start-button"]')!.parentElement!;
          const pinned=getComputedStyle(pin).position==="fixed";
          const last=document.querySelector('[data-testid="demo-start-screen"] > p:last-of-type')!;
          return last.getBoundingClientRect().bottom-(pinned?innerHeight-pin.getBoundingClientRect().height:innerHeight);
        });
        await cellPage.waitForTimeout(250);
        const cell = `${lang} ${width}x${height} ${100 + step * 25}%`;
        const hidden = (await under()) > 1;
        const hint=cellPage.locator('[data-testid="demo-start-screen"] > p:last-of-type');
        await expect(hint).toHaveCSS("font-size",`${17*(1+step*.25)}px`);
        expect(await hint.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await expect.soft(pill, `${cell}: the pill shows exactly when words are hidden`).toHaveCount(hidden ? 1 : 0);
        if (!hidden || !(await pill.count())) { await cellPage.close(); continue; }
        shown.push(`${width}@${100 + step * 25}`);
        if (width === 320 && step === 4) await cellPage.screenshot({ path: proofPath(`475-demo-pill-${lang}-320-200.png`) });
        const clear = await pill.evaluate((el) => {
          const [a, b] = [el.getBoundingClientRect(), document.querySelector('[data-testid="demo-start-button"]')!.getBoundingClientRect()];
          const row=el.parentElement?.dataset.noDockRow==="true";
          const start=document.querySelector('[data-testid="demo-start-button"]')!;
          const overlap={left:Math.max(a.left,b.left),right:Math.min(a.right,b.right),top:Math.max(a.top,b.top),bottom:Math.min(a.bottom,b.bottom)};
          const disjoint=overlap.right<=overlap.left||overlap.bottom<=overlap.top;
          const points=disjoint?[]:[overlap.left+.25,(overlap.left+overlap.right)/2,overlap.right-.25].flatMap(x=>[overlap.top+.25,(overlap.top+overlap.bottom)/2,overlap.bottom-.25].map(y=>[x,y]));
          const hits=points.map(([x,y])=>({x,y,above:document.elementFromPoint(x,y)?.getAttribute("data-call-action"),start:document.elementsFromPoint(x,y).some(hit=>start.contains(hit))}));
          const clipped=row && getComputedStyle(document.querySelector("main.page")!).clipPath!=="none";
          return {clear:disjoint||(clipped&&hits.every(hit=>!hit.start)&&hits.some(hit=>hit.above==="more-below")),row,clipped,hits,cue:a.toJSON(),button:b.toJSON()};
        });
        expect.soft(clear.clear, `${cell}: the pill is not on the button ${JSON.stringify(clear)}`).toBe(true);
        for (let i = 0; i < 6 && (await pill.count()); i++) {
          await pill.click();
          await expect.poll(()=>cellPage.evaluate(()=>scrollY)).toBeGreaterThan(0);
        }
        await start.scrollIntoViewIfNeeded();
        await expect(start).toBeInViewport({ratio:1});
        await cellPage.locator('[data-testid="demo-start-screen"] > p:last-of-type').scrollIntoViewIfNeeded();
        expect.soft(await under(), `${cell}: the end is reachable`).toBeLessThanOrEqual(2);
        await cellPage.close();
      }
    console.log("475 pill", lang, shown.join(" ") || "never");
  });
