import { waitForWarningScrollHold } from "./helpers";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { FACTS } from "@/lib/facts/facts";
import { en } from "@/lib/i18n/en";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, sampleReply, say } from "./listening-script";

// Issue 413: STOP is there at once. And the designer's one rule (components/useBarFit.ts): every
// word of a warning fits above the bar, or the words scroll and "More below" shows, at every size.

/** The longest fact a warning can show (issue 326): the tallest Be careful card. */
const LONGEST = FACTS.reduce((a, b) => (b.says.length > a.says.length ? b : a));
const withFact = (text: string) => {
  const reply = sampleReply(text);
  if (reply.level !== "careful") return reply;
  const { id, sourceName, sourceUrl, checkedOn } = LONGEST;
  return { ...reply, reasons: (reply.reasons ?? []).map((x) => ({ ...x, why: LONGEST.says, fact: { id, sourceName, sourceUrl, checkedOn } })) };
};

// "More below" only: once the whole card shows, the same pill may read "Notes below" (issue 444).
const pill = (page: Page) => page.getByTestId("more-below");

async function open(page: Page, width: number, height: number, textStep: 0 | 1 | 2 | 3 | 4, fact = false): Promise<void> {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep, contrast: "normal" });
  await routeChecks(page, fact ? withFact : sampleReply);
  await openScripted(page, { helper: SARAH });
}

async function upTo(page: Page, level: "careful" | "stop", from = 0): Promise<void> {
  for (let i = from; i < (level === "careful" ? 2 : 5); i += 1) await say(page, SAMPLE_LINES[i]);
  await expect(page.getByTestId(`status-${level}`)).toBeVisible();
  if (level === "stop") await expect(page.getByTestId("stop-quote")).toBeVisible();
}

const px = (page: Page, sel: string): Promise<number> =>
  page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

test("STOP appears immediately", async ({page})=>{
  await open(page,390,844,0);
  await upTo(page,"careful");
  await upTo(page,"stop",2);
  expect(await page.getByTestId("status-stop").evaluate(el=>[getComputedStyle(el).animationName,getComputedStyle(el).opacity])).toEqual(["none","1"]);
});

for (const level of ["careful","stop","problem","quiet"] as const) {
  test(`V5 warning words remain reachable: ${level}`, async ({page})=>{
    await open(page,390,844,0,true);
    if(level==="problem" || level==="quiet"){
      await say(page,SAMPLE_LINES[0]);
      await page.evaluate(kind=>{
        const script=(window as any).__myCallHelperScript;
        if(kind==="problem")script.problem("d");
        else script.hearing("quiet");
      },level);
    }else await upTo(page,level);
    const card=page.getByTestId(level==="problem"?"problem-d":level==="quiet"?"status-quiet":`status-${level}`);
    await expect(card).toBeVisible();
    if(level==="stop")await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah");
    const original=(await card.innerText()).replace(/\s+/g," ");
    test.setTimeout(300_000);
    for (const [width,height] of [[320,568],[360,640],[390,844],[412,732],[844,390],[768,1024],[1151,691],[1366,480]]) {
      await page.setViewportSize({width,height});
      for(const step of [0,1,2,3,4]){
        await page.evaluate(step=>document.documentElement.dataset.textStep=String(step),step);
        const body=page.locator("[data-listening-body]");
        await waitForWarningScrollHold(page);
        await body.evaluate(el=>el.scrollTop=0);
        const cue=pill(page);
        if(await cue.isVisible()){
          await cue.click();
          await expect(cue).toBeHidden();
        }
        const last=card.locator("p,button").last();
        await waitForWarningScrollHold(page);
        await last.scrollIntoViewIfNeeded();
        await expect(last).toBeInViewport();
        const text=(await card.innerText()).replace(/\s+/g," ");
        expect(text.replace("Call Sarah ", "")).toBe(original.replace("Call Sarah ", ""));
        if(level==="stop") {
          await expect(page.getByTestId("stop-call")).toBeVisible();
          await waitForWarningScrollHold(page);
          await page.getByTestId("stop-call").scrollIntoViewIfNeeded();
          await expect(page.getByTestId("stop-call")).toBeInViewport();
        }
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
      }
    }
  });
}

for (const level of ["careful", "stop"] as const)
  for (const v of [{ w: 320, h: 568, step: 4 }, { w: 360, h: 640, step: 4 }, { w: 360, h: 640, step: 0 }, { w: 844, h: 390, step: 2 }] as const)
    test(`"I can't hear the call right now" is never hidden without the pill: ${level} ${v.w}x${v.h} ${100 + v.step * 25}%`, async ({ page }) => {
      await open(page, v.w, v.h, v.step);
      await upTo(page, level);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
      const again = page.getByTestId("not-hearing-try-again");
      await expect(again).toBeAttached();
      const more = page.getByTestId("more-below");
      const clear = () =>
        again.evaluate((b) => {
          const bar = document.querySelector('.v5-call-actions')?.getBoundingClientRect();
          const r = b.getBoundingClientRect();
          const end = bar && bar.left < r.right && bar.right > r.left && bar.top >= r.top ? Math.min(bar.top, window.innerHeight) : window.innerHeight;
          return r.top >= 0 && r.bottom <= end + 1;
        });
      await expect.poll(async () => (await clear()) || (await more.isVisible())).toBe(true);
      for (let i = 0; i < 12 && (await more.isVisible()); i += 1) {
        await more.click();
        await page.waitForTimeout(300);
      }
      await waitForWarningScrollHold(page);
      await again.scrollIntoViewIfNeeded();
      expect(await clear()).toBe(true);
    });

for (const card of ["tip-card", "status-careful", "status-stop", "problem-d"] as const) {
  test(`a phone on its side: no empty space under the words, ${card}`, async ({ page }) => {
    await open(page, 844, 390, 0);
    if (card === "status-careful") await upTo(page, "careful");
    else if (card === "status-stop") await upTo(page, "stop");
    else await say(page, SAMPLE_LINES[0]);
    if (card === "problem-d")
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("d"));
    await expect(page.getByTestId(card)).toBeVisible();
    for (const step of [0, 2, 4]) {
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      await page.waitForTimeout(250);
      const empty = await page.getByTestId(card).evaluate((el) => {
        const range = document.createRange();
        let end = 0;
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) if (r.width > 2) end = Math.max(end, r.bottom);
        }
        for (const b of el.querySelectorAll("button")) end = Math.max(end, b.getBoundingClientRect().bottom);
        return el.getBoundingClientRect().bottom - end;
      });
      expect(empty, `at ${100 + step * 25}%`).toBeLessThanOrEqual(32);
    }
  });
}

for(const [width,height] of [[844,390],[1366,480]]) {
  test(`V5 short rail keeps I hung up in reach ${width}x${height}`,async({page})=>{
    await open(page,width,height,0);
    await upTo(page,"stop");
    let previous=0;
    for(const step of [0,1,2,3,4]){
      await page.evaluate(s=>document.documentElement.dataset.textStep=String(s),step);
      const button=page.getByTestId("i-hung-up");
      await expect(button).toBeInViewport({ratio:1});
      const size=await px(page,".v5-stop-word");
      expect(size).toBeGreaterThanOrEqual(previous);
      expect(size).toBe(Math.min(52*(1+step*.25),80));
      previous=size;
    }
  });
}

for(const step of [0,1,2,3,4] as const) test(`live problem d: fresh 320x568 cue at ${100+step*25}%`,async({page})=>{
  await open(page,320,568,step);
  await say(page,SAMPLE_LINES[0]);
  await page.evaluate(()=>window.__myCallHelperScript!.problem("d"));
  const card=page.getByTestId("problem-d");await expect(card).toBeVisible();
  const owner=page.locator("[data-listening-body]");
  const hidden=await card.evaluate(el=>el.getBoundingClientRect().bottom>el.closest("[data-listening-body]")!.getBoundingClientRect().bottom+1);
  if(hidden){const cue=pill(page);await expect(cue).toBeVisible();await cue.click();await expect(cue).toHaveCount(0);await expect.poll(()=>owner.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);}
  await waitForWarningScrollHold(page);
  await card.locator("p").last().scrollIntoViewIfNeeded();await expect(card.locator("p").last()).toBeInViewport();
});
