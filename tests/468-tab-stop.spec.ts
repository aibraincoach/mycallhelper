// Issue 468: the scroll box is a tab stop only while it scrolls. When everything
// fits it is not a stop; when it scrolls there is exactly one stop on it and the
// arrow keys move it.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

test.use({ returningVisitor: false });

type Stop = { label: string; isBox: boolean; repeat: boolean };

// Tabs until the same element comes back, so a page is walked exactly once.
// Elements are marked in the page itself, by identity, not by name. isBox is
// true only when the box itself has focus, not one of its children.
async function tabStops(page: Page, box: string, max = 30): Promise<Stop[]> {
  const stops: Stop[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press("Tab");
    const stop: Stop = await page.evaluate((boxTestid: string) => {
      const w = window as unknown as { __tabSeen?: Element[] };
      w.__tabSeen = w.__tabSeen ?? [];
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return { label: "(page: focus left the controls)", isBox: false, repeat: false };
      if (w.__tabSeen.includes(el)) return { label: "repeat", isBox: false, repeat: true };
      w.__tabSeen.push(el);
      const testid = el.dataset.testid ?? el.tagName.toLowerCase();
      return {
        label: `${el.tagName.toLowerCase()}: ${testid}`,
        isBox: el.matches(`[data-testid="${boxTestid}"]`),
        repeat: false,
      };
    }, box);
    if (stop.repeat) break;
    stops.push(stop);
  }
  return stops;
}

const SCREENS = [
  {name:"welcome",url:`${APP}welcome`,box:"front-page"},
  {name:"call-not-found",url:`${APP}call?id=nope`,box:"call-not-found-scroll"},
  {name:"problem",url:`${APP}problem?kind=a`,box:"problem-scroll"},
] as const;
for (const s of SCREENS) for (const [width,height,step] of [[1280,800,0],[360,640,4],[320,568,4],[844,390,4]]) {
  test(`${s.name}: keyboard scroll owner and tab stop ${width}x${height} step ${step}`,async({page})=>{
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep:step,contrast:"normal"});
    await page.goto(s.url); await waitForHydration(page);
    const box=page.getByTestId(s.box); await expect(box).toBeVisible();
    const inner=await box.evaluate(el=>/auto|scroll/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+1);
    const stops=await tabStops(page,s.box);
    expect(stops.filter(x=>x.isBox)).toHaveLength(inner?1:0);
    if(inner){
      await box.focus(); await expect(box).toBeFocused();
      await expect.poll(async()=>{await page.keyboard.press("ArrowDown");return box.evaluate(el=>el.scrollTop);}).toBeGreaterThan(0);
      await page.setViewportSize({width:1280,height:800}); await expect(box).toBeFocused();
      await page.keyboard.press("Tab"); await expect(box).not.toBeFocused();
    } else {
      const scroll=await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+1);
      if(scroll){await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();window.scrollTo(0,0);});await expect.poll(async()=>{await page.keyboard.press("ArrowDown");return page.evaluate(()=>scrollY);}).toBeGreaterThan(0);}
    }
  });
}

test("Problem overflow has one keyboard scroll stop, retained only until blur after resize", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await seedSettings(page,{textStep:0,contrast:"normal"});
  await page.goto(`${APP}problem?kind=a`);
  await waitForHydration(page);
  const box=page.getByTestId("problem-scroll");
  // The signed short/large layout may use page scrolling. Extend the
  // existing words in a normal-size phone fixture to force the inner box.
  await page.getByTestId("problem-words").evaluate(words=>{
    const paragraph=words.querySelector("p");
    if(!paragraph)throw Error("Problem advice paragraph missing");
    for(let i=0;i<12;i++)words.append(paragraph.cloneNode(true));
  });
  await expect.poll(()=>box.evaluate(el=>({scrollable:/auto|scroll/.test(getComputedStyle(el).overflowY),overflow:el.scrollHeight>el.clientHeight+1}))).toEqual({scrollable:true,overflow:true});
  await expect(box).toHaveAttribute("tabindex","0");
  let reached=false;
  for(let n=0;n<12;n++){
    await page.keyboard.press("Tab");
    if(await box.evaluate(el=>document.activeElement===el)){reached=true;break;}
  }
  expect(reached,"real Tab reaches overflowing problem box").toBe(true);
  await expect.poll(async()=>{
    await page.keyboard.press("ArrowDown");
    return box.evaluate(el=>el.scrollTop);
  }).toBeGreaterThan(0);
  await page.setViewportSize({width:1280,height:800});
  await expect(box).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(box).not.toBeFocused();
  await expect(box).not.toHaveAttribute("tabindex","0");
  await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();delete (window as any).__tabSeen;});
  const stops=await tabStops(page,"problem-scroll");
  expect(stops.filter(stop=>stop.isBox)).toHaveLength(0);
  expect(stops.filter(stop=>stop.label.includes("problem-try-again"))).toHaveLength(1);
});
