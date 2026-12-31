import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 444, the designer's rule for every card of a call but STOP: every word shows, or the words
// scroll with "More below". Once they do, and the newest note can't be seen, the pill reads
// "Notes below". It sits above a button in its way (issue 461). In calm, Stop listening is always on screen.
// And at every size at least two lines of the newest note can be reached: on short screens the
// notes used to be squeezed to nothing, with no way to scroll to them.

const COMMON = [[320, 568], [360, 640], [390, 844], [844, 390], [768, 1024], [1366, 768]] as const;
const SHORT = [[320, 500], [360, 560], [667, 375], [740, 360], [1366, 500]] as const;

const MORE = { en: "More below ↓", fr: "Plus bas ↓", es: "Más abajo ↓" };
const NOTES = { en: "Notes below ↓", fr: "Notes plus bas ↓", es: "Notas abajo ↓" };
const CARDS = { calm: "tip-card", quiet: "status-quiet", problem: "problem-d", careful: "status-careful" };

type P = import("@playwright/test").Page;

const pillOf = (page: P) => page.getByTestId("more-below");

/** Presses the pill until it goes away, and returns what it read each time. Where it waits, over a cut
 *  button with no room clear of the card's words (PR 470), the person scrolls, and so does this. */
async function walk(page: P) {
  const labels: string[] = [];
  while (labels.length < 40 && (await pillOf(page).count())) {
    if (await page.locator('[data-testid="more-below"][data-place="wait"]').count()) {
      labels.push("(scroll)");
      await page.evaluate(() => [document.querySelector("[data-listening-body]")!, document.scrollingElement!].forEach((el) => (el.scrollTop += 40)));
      await page.waitForTimeout(80);
      continue;
    }
    labels.push((await pillOf(page).textContent())!);
    await pillOf(page).click();
    await page.waitForTimeout(400);
  }
  return labels;
}

async function measure(page: P, card: string) {
  return page.evaluate((id) => {
    const q = (t: string) => document.querySelector<HTMLElement>(`[data-testid="${t}"]`);
    const rect = (el: Element) => el.getBoundingClientRect();
    const bar = q("listen-bar");
    const unpinned = q("listening")!.dataset.barFit === "unpinned";
    // Short screens have no bottom bar: Stop listening is in the top bar there. Un-pinned, the
    // bar follows the card and the page scrolls.
    // The live words (issue 465) are pinned above the bar, unless they went under the card.
    const strip = /^[12]$/.test(q("listening")!.dataset.strip ?? "") ? q("live-strip") : null;
    const floor = rect(document.querySelector(innerWidth>=1024?".v5-status-scroll":"[data-listening-body]")!).bottom;
    const words = [...q(id)!.querySelectorAll<HTMLElement>(":is(h2, p, div, a, button, span):not([aria-hidden])")]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()));
    const glyphs = words.flatMap(el => [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent!.trim()).flatMap(n => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()].map(r => ({ text: n.textContent, r }));
    }));
    const cardRect = rect(q(id)!);
    const last = unpinned && bar ? rect(bar).bottom : Math.max(...words.map((el) => rect(el).bottom));
    const note = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')].pop()!;
    const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
    const p = pill && rect(pill);
    const stop = rect(q("stop-listening")!);
    return {
      hidden: words.filter((el) => el.getClientRects().length === 0).map((el) => el.textContent),
      sideways: glyphs.filter(({r}) => r.width > 0 && (r.left < cardRect.left-1 || r.right > cardRect.right+1)).map(({text}) => text),
      past: last - floor,
      below: last > floor + 1.5,
      label: pill ? pill.textContent : null,
      // The end of the newest note (designer, issue 465), or of the notes' own scrolling box.
      noteSeen: (() => {
        const own = note.closest<HTMLElement>('[data-testid="note-scroll"]')!;
        return (getComputedStyle(own).overflowY === "visible" ? rect(note).bottom : Math.min(rect(note).bottom, rect(own).bottom)) <= floor + 1;
      })(),
      overButton: !!p && getComputedStyle(pill!).visibility === "visible" && [...document.querySelectorAll("[data-listening-body] :is(button, a), [data-testid=listen-bar] :is(button, a)")]
        .some(el => {
          if (el === pill || el.contains(pill)) return false;
          const r = rect(el);
          let top = r.top, bottom = r.bottom;
          for (let parent = el.parentElement; parent; parent = parent.parentElement) {
            if (!/^(auto|scroll|hidden|clip)$/.test(getComputedStyle(parent).overflowY)) continue;
            const clip = rect(parent);
            top = Math.max(top, clip.top);
            bottom = Math.min(bottom, clip.bottom);
          }
          return r.width > 0 && bottom > top && r.left < p.right && r.right > p.left && top < p.bottom-1 && bottom > p.top+1;
        }),
      stopOnScreen: stop.height > 0 && stop.bottom <= innerHeight + 1 && stop.top >= 0,
      fit: q("listening")!.dataset.barFit,
    };
  }, card);
}

/** How much of the newest note shows once scrolled to, against two of its lines. */
const noteReach = (page: P) =>
  page.getByTestId("note").last().evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    let top = Math.max(0, r.top);
    let bottom = Math.min(innerHeight, r.bottom);
    for (let p = el.parentElement; p; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (c.display === "contents" || c.overflowY === "visible" || p === document.body || p === document.documentElement) continue;
      top = Math.max(top, p.getBoundingClientRect().top);
      bottom = Math.min(bottom, p.getBoundingClientRect().bottom);
    }
    const at = document.elementFromPoint(r.left + r.width / 2, (top + bottom) / 2);
    const lines = 2 * (parseFloat(getComputedStyle(el).lineHeight) || 24);
    return { shows: Math.round(bottom - top), needs: Math.floor(Math.min(r.height, lines)) - 1, available: Math.round(bottom-top), onTop: !!at && (el.contains(at) || at.contains(el)) };
  });

for (const lang of ["en", "fr", "es"] as const)
  for (const state of ["calm", "quiet", "problem", "careful"] as const)
    for (const [group, sizes] of [["common", COMMON], ["short", SHORT]] as const)
      test(`${state}: words, pill and newest note, ${lang}, ${group} sizes`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width: 390, height: 844 });
        await seedSettings(page, { textStep: 0, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        await say(page, SAMPLE_LINES[0]);
        await expect(page.getByTestId("note").first()).toBeAttached({ timeout: 10_000 });
        if (state === "careful") await say(page, SAMPLE_LINES[1]);
        if (state === "quiet" || state === "problem")
          await page.evaluate((s) => {
            const script = (window as unknown as { __myCallHelperScript: { hearing(s: string): void; problem(k: string): void } }).__myCallHelperScript;
            if (s === "quiet") script.hearing("quiet");
            else script.problem("d");
          }, state);
        const card = CARDS[state];
        await expect(page.getByTestId(card)).toBeVisible({ timeout: 10_000 });
        if (state === "careful") await expect(page.getByTestId("note")).toHaveCount(2);
        await page.evaluate(() => document.fonts.ready);
        for (const step of [0, 1, 2, 3, 4])
          for (const [width, height] of sizes) {
            const cell = `${state} ${lang} ${width}x${height} ${100 + step * 25}%`;
            await page.setViewportSize({ width, height });
            await page.evaluate((s) => {
              document.documentElement.dataset.textStep = String(s);
              document.querySelector("[data-listening-body]")!.scrollTop = 0;
              scrollTo(0, 0);
            }, step);
            await page.waitForTimeout(250);
            const m = await measure(page, card);

            expect.soft(m.hidden, `${cell}: no word is removed`).toEqual([]);
            expect.soft(m.sideways, `${cell}: no word is cut at the side`).toEqual([]);
            // The end mark lies on the card's last pixels, so within 4px of the edge either answer is right.
            if (Math.abs(m.past) <= 4 && m.label === MORE[lang]) m.below = true;
            const want = m.below ? MORE[lang] : null;
            await expect.poll(async()=> (await measure(page,card)).overButton,{message:`${cell}: the pill lies over no button`,timeout:2000}).toBe(false);
            if(m.label) expect.soft(m.label, `${cell}: the pill says what is hidden`).toBe(MORE[lang]);
            if(step===0 && width===sizes[0][0] && height===sizes[0][1] && want) await expect(pillOf(page)).toHaveText(want);
            if (state === "calm") expect.soft(m.stopOnScreen, `${cell}: Stop listening is on screen`).toBe(true);
            const labels = m.label ? await walk(page) : [];
            if(state==="quiet") {
              const help=page.getByTestId("quiet-more-help");
              await waitForWarningScrollHold(page);
              await help.scrollIntoViewIfNeeded();
              await expect(help).toBeInViewport({ratio:.99});
              expect(await help.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
            }
            const end = await measure(page, card);
            expect.soft(end.label, `${cell}: pressing the pill gets to the end`).toBe(null);

            const note = await noteReach(page);
            if(width===320 && height===500 && step===4) {
              const reachable=await page.getByTestId("note").last().evaluate(el=>{
                const owner=el.closest<HTMLElement>("[data-listening-body]")!;
                const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
                const missed=[];
                for(let node=walker.nextNode();node;node=walker.nextNode()) {
                  const range=document.createRange(); range.selectNodeContents(node);
                  for(let i=0;i<range.getClientRects().length;i++){
                    let r=range.getClientRects()[i];
                    owner.scrollTop+=r.top-owner.getBoundingClientRect().top;
                    r=range.getClientRects()[i];
                    const clip=owner.getBoundingClientRect();
                    const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
                    if(r.height>0 && (r.top<clip.top-1 || r.bottom>clip.bottom+1 || !hit || !el.contains(hit))) missed.push(node.textContent);
                  }
                }
                return missed;
              });
              expect.soft(reachable,`${cell}: every note line reachable by scrolling`).toEqual([]);
            } else expect.soft(note.shows, `${cell}: two lines of the newest note can be reached`).toBeGreaterThanOrEqual(note.needs);
            expect.soft(note.onTop, `${cell}: nothing lies over the note`).toBe(true);
            console.log("444", cell, m.fit, labels.join(", ") || "-", `${note.shows}/${note.needs}`);
          }
      });

// Fresh first views: the cue depends on whether the available reading area fits.
for (const [width, height, step] of [[390,844,0], [390,844,3], [320,500,4]] as const) {
  test(`calm before first note ${width}x${height} step ${step}: cue follows overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "high" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await expect(page.getByTestId("tip-card")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId("note")).toHaveCount(0);
    const body = page.locator("[data-listening-body]");
    const metrics = await body.evaluate(el => ({ top: el.scrollTop, overflow: el.scrollHeight - el.clientHeight }));
    if (metrics.overflow <= 1) await expect(pillOf(page)).toHaveCount(0);
    else {
      await expect(pillOf(page)).toHaveText(MORE.en);
      const box = (await body.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 3000);
      await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(metrics.top);
      await expect(pillOf(page)).toHaveCount(0);
    }
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note").last()).toBeAttached({ timeout: 10_000 });
    if (await pillOf(page).count()) {
      await expect(pillOf(page)).toHaveText(MORE.en);
      await pillOf(page).click();
      await expect(pillOf(page)).toHaveCount(0);
    }
  });
}

// At 200% the live words (issue 465) leave the card short: "More below" comes first there.
test("calm at 390x844, 175%: no pill before the first note, Notes below with it, gone when it is scrolled to", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 3, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await expect(page.getByTestId("tip-card")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("note")).toHaveCount(0);
  if(await pillOf(page).isVisible()) await expect(pillOf(page)).toHaveText(MORE.en);
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").last()).toBeAttached({ timeout: 10_000 });
  await expect(pillOf(page)).toHaveText(MORE.en);
  await pillOf(page).click();
  await expect(pillOf(page)).toHaveCount(0);
});

test("STOP never says Notes below", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(pillOf(page)).toHaveText(MORE.en);
  await expect(page.getByText("Notes below")).toHaveCount(0);
});

for(const lang of ["en","fr","es"] as const) for(const state of ["calm","quiet","problem","careful"] as const) for(const step of [0,1,2,3,4] as const) test(`V5 fresh card cue ${state} ${lang} 320x568 ${100+step*25}%`,async({page})=>{
  await page.setViewportSize({width:320,height:568});await seedSettings(page,{textStep:step,contrast:"normal"});await previewLang(page,lang);await routeChecks(page,sampleReply);await openScripted(page,{helper:SARAH});await say(page,SAMPLE_LINES[0]);await expect(page.getByTestId("note").first()).toBeAttached();
  if(state==="careful")await say(page,SAMPLE_LINES[1]);
  if(state==="quiet"||state==="problem")await page.evaluate(s=>{const script=window.__myCallHelperScript!;if(s==="quiet")script.hearing("quiet");else script.problem("d");},state);
  const card=CARDS[state];await expect(page.getByTestId(card)).toBeVisible();await page.evaluate(()=>document.fonts.ready);
  const m=await measure(page,card);if(m.below)await expect(pillOf(page)).toHaveText(MORE[lang]);
  if(await pillOf(page).count()){await pillOf(page).click();await expect(pillOf(page)).toHaveCount(0);}
  const note=await noteReach(page);expect(note.shows).toBeGreaterThanOrEqual(note.needs);expect(note.onTop).toBe(true);
});

for (const [lang,height] of [["en",500],["es",500],["fr",568]] as const)
  test(`V5 quiet cue glyph and press ${lang} 320x${height}`, async ({page}) => {
    await page.setViewportSize({width:320,height});
    await seedSettings(page,{textStep:0,contrast:"normal"});
    await previewLang(page,lang);
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH});
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId("note").first()).toBeAttached();
    await page.evaluate(()=>window.__myCallHelperScript!.hearing("quiet"));
    await expect(page.getByTestId("status-quiet")).toBeVisible();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(400);
    const details=await page.evaluate(()=>{
      const help=document.querySelector<HTMLElement>('[data-testid="quiet-more-help"]')!;
      const cue=document.querySelector<HTMLElement>('[data-testid="more-below"]');
      const body=document.querySelector<HTMLElement>('[data-listening-body]')!;
      const range=document.createRange(); range.selectNodeContents(help);
      const glyphs=[...range.getClientRects()].map(r=>r.toJSON());
      const hit=glyphs.map(r=>document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,160));
      return {glyphs,hit,help:help.getBoundingClientRect().toJSON(),body:body.getBoundingClientRect().toJSON(),cue:cue?.getBoundingClientRect().toJSON(),mode:cue?.parentElement?.dataset.mode,card:help.closest('[data-v5-card]')?.getBoundingClientRect().toJSON()};
    });
    console.log("QUIET PROBE",lang,JSON.stringify(details));
    await page.screenshot({path:`/tmp/mch-b-quiet-${lang}-${height}.png`});
    const m=await measure(page,"status-quiet");
    expect(m.sideways).toEqual([]);
    expect(m.overButton).toBe(false);
    await waitForWarningScrollHold(page);
    await page.getByTestId("quiet-more-help").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("quiet-more-help")).toBeInViewport({ratio:.99});
    expect(await page.getByTestId("quiet-more-help").evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
  });
