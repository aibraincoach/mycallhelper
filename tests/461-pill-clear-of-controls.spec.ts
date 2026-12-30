import { mkdirSync } from "node:fs";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 461, the designer's rule for every screen: where a button, link or text box is cut by the
// edge, the pill sits 12px above it and the fade stops at its top. Neither ever lies over one. The
// pill waits only where there is no room for it between two. Read from the real boxes while scrolling.

type P = import("@playwright/test").Page;
type Lang = "en" | "fr" | "es";

const SIZES = [[320, 568], [360, 640], [390, 844], [844, 390], [1366, 768]] as const;

// Issue 461: after a size or text-size change, wait until the pill's kind, place
// and box and the card's box are the same on looks 100 ms apart for 300 ms
// (2.5 s at most), then check once. An overlap that stays still fails.
async function waitPillAndCardSettled(page: P, cardSel: string) {
  const look = () =>
    page.evaluate((sel) => {
      const round = (n: number) => Math.round(n * 100) / 100;
      const boxOf = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return [round(r.x), round(r.y), round(r.width), round(r.height)];
      };
      const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      return {
        kind: frame?.dataset.kind ?? "",
        place: frame?.dataset.place ?? "",
        pill: boxOf(frame?.matches("button") ? frame : frame?.querySelector("button") ?? null),
        card: boxOf(document.querySelector(sel)),
      };
    }, cardSel);
  const deadline = Date.now() + 2500;
  let prev = JSON.stringify(await look());
  let held = 0;
  while (Date.now() < deadline) {
    await page.waitForTimeout(100);
    const now = JSON.stringify(await look());
    if (now === prev) {
      held += 100;
      if (held >= 300) return;
    } else {
      held = 0;
      prev = now;
    }
  }
}

async function sweep(page: P, scroller: string, initialOnly=false) {
  return page.evaluate(async ({sel,initialOnly}) => {
    const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    const box = document.querySelector<HTMLElement>(sel);
    const inBox = () => !!box && box.scrollHeight - box.clientHeight > 1 && /auto|scroll/.test(getComputedStyle(box).overflowY);
    const faults = new Set<string>();
    const waits = new Set<string>();
    const seen = { above: 0 };
    // STOP: 12px above a cut control the pill may lie over the email line and "Your notes are still
    // below." only.
    const kept = () => {
      const card = document.querySelector('[data-testid="status-stop"]');
      const els = card ? [...card.querySelectorAll('.v5-stop-word, .v5-stop-hangup, [data-testid="stop-quote"], [data-testid="stop-why"]')] : [];
      return els.flatMap((el) => [...el.getClientRects()]);
    };
    // A plain text link is its words: the touch area around them is empty.
    const shape = (el: HTMLElement) => {
      const css = getComputedStyle(el);
      if (el.tagName === "INPUT" || css.borderTopWidth !== "0px" || css.backgroundColor !== "rgba(0, 0, 0, 0)" || !el.textContent!.trim()) return el.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(el);
      return words.getBoundingClientRect();
    };
    const read = (y: number) => {
      const area = inBox() ? box! : null;
      const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      if (!frame || (frame.dataset.shown !== "true" && !frame.matches("button"))) return;
      const pill = frame.matches("button") ? frame : frame.querySelector("button")!;
      const p = pill.getBoundingClientRect();
      const visible = getComputedStyle(frame).visibility === "visible";
      const edge = area ? frame.parentElement!.getBoundingClientRect().bottom : innerHeight;
      const top = area ? area.getBoundingClientRect().top : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const row = frame.dataset.mode === "row" || frame.parentElement?.dataset.mode === "row";
      const all = [...(area ?? document).querySelectorAll<HTMLElement>("button, a[href], input")]
        .filter((el) => !frame.contains(el) && !el.closest('[data-testid="top-bar"]') && getComputedStyle(el).visibility === "visible")
        .map((el) => ({ el, name: el.textContent!.trim().slice(0, 24), r: shape(el) }))
        .filter(({ r }) => r.width > 2 && r.bottom > top && r.top < edge)
        .sort((a, b) => a.r.top - b.r.top);
      const end = frame.getBoundingClientRect().bottom;
      const start = end - parseFloat(getComputedStyle(frame, "::before").height);
      for (const [i, { el, name, r }] of all.entries()) {
        if (row) {
          const intersection = {left:Math.max(r.left,p.left),right:Math.min(r.right,p.right),top:Math.max(r.top,p.top),bottom:Math.min(r.bottom,p.bottom)};
          if (intersection.right > intersection.left && intersection.bottom > intersection.top) {
            const points = [intersection.left + 0.5, (intersection.left + intersection.right) / 2, intersection.right - 0.5].flatMap(x => [intersection.top + 0.5, (intersection.top + intersection.bottom) / 2, intersection.bottom - 0.5].map(y => [x, y]));
            if (points.some(([x,y]) => el.contains(document.elementFromPoint(x,y)))) faults.add(`row exposes "${name}" under its press area`);
          }
          continue;
        }
        if (visible && r.right > p.left && r.left < p.right && r.bottom > p.top + 0.5 && r.top < p.bottom - 0.5) faults.add(`pill over "${name}"`);
        if (visible && r.bottom > start + 1 && r.top < end - 1) faults.add(`fade over "${name}"`);
        if (r.bottom <= edge + 1) continue;
        const words = kept().filter((k) => k.bottom <= r.top + 1).map((k) => k.bottom);
        if (visible && kept().some((k) => k.right > p.left && k.left < p.right && k.bottom > p.top + 0.5 && k.top < p.bottom - 0.5)) faults.add("pill over STOP's words");
        const room = r.top - Math.max(top, all[i - 1]?.r.bottom ?? 0, ...words);
        if (room < Math.max(56, p.height + 12)) {
          waits.add(name);
          continue;
        }
        if (!visible) faults.add(`no pill above the cut "${name}", y ${y}`);
        else if (Math.abs(r.top - p.bottom - 12) > 1.5) faults.add(`pill ${Math.round(r.top - p.bottom)}px above "${name}", y ${y}`);
        else seen.above += 1;
      }
    };
    const to = (y: number) => (inBox() ? (box!.scrollTop = y) : scrollTo(0, y));
    to(0);
    await frames();
    read(0);
    if(initialOnly) return {faults:[...faults],above:seen.above,waits:[...waits]};
    const max = inBox() ? box!.scrollHeight - box!.clientHeight : document.documentElement.scrollHeight - innerHeight;
    const by = Math.max(23, max / 24);
    const ys: number[] = [];
    for (let y = by; y < max; y += by) ys.push(y);
    for (const y of [...ys, max, ...ys.reverse(), 0]) {
      to(y);
      await frames();
      read(Math.round(y));
    }
    return { faults: [...faults].slice(0, 6), above: seen.above, waits: [...waits] };
  }, {sel:scroller,initialOnly});
}

/** Every size at the given text steps, on the screen that is open. */
async function everySize(page: P, name: string, scroller: string, steps: number[]) {
  await page.evaluate(() => document.fonts.ready);
  let above = 0;
  for (const step of steps)
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      await page.waitForTimeout(200);
      const m = await sweep(page, scroller, name.startsWith("microphone blocked"));
      above += m.above;
      if (m.waits.length) console.log("461 waits", name, `${width}x${height} ${100 + step * 25}%`, m.waits.join(" | "));
      expect.soft(m.faults, `${name} ${width}x${height} ${100 + step * 25}%`).toEqual([]);
    }
  console.log("461", name, "above a cut control:", above);
}

const steps = (lang: Lang) => (lang === "en" ? [0, 2, 3, 4] : [4]);

const PAGES = [
  ["start", "welcome", '[data-testid="welcome-scroll"]'],
  ["call not found", "call?id=not-on-this-device", '[data-testid="call-not-found-scroll"]'],
  ["problem a", "problem?kind=a", '[data-testid="problem-scroll"]'],
  ["problem e", "problem?kind=e", '[data-testid="problem-scroll"]'],
  ["microphone", "allow-microphone", '[data-testid="allow-scroll"]'],
  ["microphone blocked", "allow-microphone", '[data-testid="allow-scroll"]'],
] as const;

async function openPage(page: P, name: string, url: string, lang: Lang) {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  if (lang !== "en") await previewLang(page, lang);
  if (name === "microphone blocked")
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied in test", "NotAllowedError"));
    });
  await page.goto(`${APP}${url}`);
  await waitForHydration(page);
  if (name === "microphone blocked") {
    await page.getByTestId("allow-continue").click();
    await page.waitForTimeout(500);
  }
}

const CARDS = ["calm", "quiet", "problem", "careful", "careful, not hearing", "stop", "stop, not hearing"] as const;

async function openCard(page: P, card: string, lang: Lang, contrast: "normal" | "high" = "normal") {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast });
  if (lang !== "en") await previewLang(page, lang);
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const lines = card.startsWith("stop") ? 5 : card.startsWith("careful") ? 2 : 1;
  for (let i = 0; i < lines; i += 1) await say(page, SAMPLE_LINES[i]);
  await expect(page.getByTestId("note").first()).toBeAttached({ timeout: 10_000 });
  if (lines === 5) await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  if (lines === 5) await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  if (lines === 2) await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await page.evaluate((c) => {
    const script = (window as unknown as { __myCallHelperScript: { hearing(s: string): void; problem(k: string): void } }).__myCallHelperScript;
    if (c === "quiet") script.hearing("quiet");
    else if (c === "problem" || c.endsWith("not hearing")) script.problem("d");
  }, card);
  if (card.endsWith("not hearing")) await expect(page.getByTestId("not-hearing")).toBeVisible();
  await page.waitForTimeout(400);
}

for (const lang of ["en", "fr", "es"] as const) {
  for (const [name, url, scroller] of PAGES)
    test(`${name}, ${lang}: the pill and fade keep clear of every control`, async ({ page }) => {
      test.setTimeout(120_000);
      await openPage(page, name, url, lang);
      await everySize(page, `${name} ${lang}`, scroller, steps(lang));
    });
  for (const card of CARDS)
    test(`${card}, ${lang}: the pill and fade keep clear of every control`, async ({ page }) => {
      test.setTimeout(120_000);
      await openCard(page, card, lang);
      await everySize(page, `${card} ${lang}`, "[data-listening-body]", steps(lang));
    });
}

test("STOP arriving while a pill shows: STOP is whole at once, with nothing over its words", async ({ page }) => {
  await openCard(page, "careful", "en");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.dataset.textStep = "4"));
  await expect(page.locator('[data-testid="more-below"]:is(button,[data-shown="true"])')).toBeVisible();
  for (let i = 2; i < 5; i += 1) await say(page, SAMPLE_LINES[i]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".v5-stop-word")).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("more-below")).toHaveCount(1);
  const clear = await page.evaluate(() => {
    const pill = document.querySelector('button[data-testid="more-below"], [data-testid="more-below"] button')!.getBoundingClientRect();
    return pill.top - document.querySelector(".v5-stop-word")!.getBoundingClientRect().bottom;
  });
  expect(clear).toBeGreaterThanOrEqual(0);
});

test("STOP at 100% on a 360x640 phone: a Try again out of sight has the pill", async ({ page }) => {
  await openCard(page, "stop, not hearing", "en");
  await page.setViewportSize({ width: 360, height: 640 });
  await expect(page.locator('[data-testid="more-below"]:is(button,[data-shown="true"]) button, button[data-testid="more-below"]')).toBeVisible();
});

// PR 470: over a cut button "Notes below" lies on none of the card's words: they could all be read
// before the pill came, so it waits. "More below" may, because words are hidden then anyway.
const NOTE_SIZES = [[320, 568], [360, 640], [360, 780], [375, 667], [390, 844], [412, 732], [430, 932], [667, 375], [844, 390], [768, 1024], [1151, 691], [1366, 480], [1366, 768]] as const;
for (const lang of ["en", "fr", "es"] as const)
  for (const card of ["quiet", "problem", "careful, not hearing"] as const)
    test(`"Notes below" over a cut button lies on no card word: ${card}, ${lang}`, async ({ page }) => {
      test.setTimeout(110_000);
      await openCard(page, card, lang);
      for (const [width, height] of NOTE_SIZES)
        for (const step of [0, 1, 2, 3, 4]) {
          await page.setViewportSize({ width, height });
          await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
          await waitPillAndCardSettled(page, '[data-testid="advice"]');
          const covered = await page.evaluate(() => {
            const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]:is(button,[data-shown="true"])');
            if (!frame) return [];
            const p = (frame.matches("button") ? frame : frame.querySelector("button")!).getBoundingClientRect();
            const walk = document.createTreeWalker(document.querySelector('[data-testid="advice"]')!, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            const hit: string[] = [];
            for (let n = walk.nextNode(); n; n = walk.nextNode()) {
              range.selectNodeContents(n);
              const owner=n.parentElement?.closest(".v5-status-scroll,[data-listening-body]");
              const bounds=owner?.getBoundingClientRect();
              if ([...range.getClientRects()].some(r => {
                const top=Math.max(r.top,p.top,bounds?.top??0),bottom=Math.min(r.bottom,p.bottom,bounds?.bottom??innerHeight);
                const left=Math.max(r.left,p.left),right=Math.min(r.right,p.right);
                return right-left>1 && bottom-top>1 && document.elementsFromPoint((left+right)/2,(top+bottom)/2).some(el=>el===n.parentElement||n.parentElement?.contains(el));
              })) hit.push(n.textContent!.trim());
            }
            return hit;
          });
          expect.soft(covered, `${card} ${lang} ${width}x${height} ${100 + step * 25}%`).toEqual([]);
        }
    });

// Designer (issue 461): on every bordered card the fade starts inside the border. The side line looks
// the same with the pill's fade and without it.
for (const contrast of ["normal", "high"] as const)
  for (const where of ["problem a", "problem", "careful"] as const)
    test(`the card's side line is never faded: ${where}, ${contrast}`, async ({ page }) => {
      const url = where === "problem a" ? "problem?kind=a" : null;
      if (url) {
        await openPage(page, where, url, "en");
        await page.evaluate((c) => (document.documentElement.dataset.contrast = c), contrast);
      } else await openCard(page, where, "en", contrast);
      await page.setViewportSize({ width: 320, height: 568 });
      await page.evaluate(() => (document.documentElement.dataset.textStep = "4"));
      await page.waitForTimeout(500);
      const at = await page.evaluate((sel) => {
        const card = document.querySelector<HTMLElement>(sel)!;
        const c = card.getBoundingClientRect();
        const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]:is(button,[data-shown="true"])')!;
        const row = frame.dataset.mode === "row" || frame.parentElement?.dataset.mode === "row";
        const edge = row ? frame.getBoundingClientRect().top : frame.getBoundingClientRect().bottom;
        const end = Math.min(edge, c.bottom - 24);
        return { x: Math.round(c.left), y: Math.round(end) - 52, line: Math.floor(card.clientLeft) };
      }, where === "careful" ? '[data-testid="status-careful"]' : where === "problem" ? '[data-testid="problem-d"]' : '[data-testid="problem-a"]');
      const clip = { x: at.x, y: at.y, width: Math.max(1, at.line), height: 48 };
      const faded = await page.screenshot({ clip });
      await page.addStyleTag({ content: '[data-testid="more-below"] { opacity: 0 !important; }' });
      await page.waitForTimeout(100);
      expect(faded.equals(await page.screenshot({ clip }))).toBe(true);
    });

// For the designer: PILL_SHOTS=<folder>.
const SHOTS = [
  ["stop", 360, 640, "normal"], ["stop", 320, 568, "normal"], ["stop", 360, 640, "high"], ["careful, not hearing", 320, 568, "normal"],
  ["problem", 390, 844, "normal"], ["problem", 844, 390, "normal"], ["microphone", 320, 568, "normal"], ["microphone blocked", 320, 568, "normal"],
  ["start", 360, 640, "normal"], ["start", 844, 390, "normal"], ["problem a", 360, 640, "normal"], ["call not found", 320, 568, "normal"],
] as const;
test("pictures at 200%", async ({ browser }) => {
  const dir = process.env.PILL_SHOTS;
  test.skip(!dir, "only when asked for");
  test.setTimeout(200_000);
  mkdirSync(dir!, { recursive: true });
  for (const [name, width, height, contrast] of SHOTS) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const found = PAGES.find((x) => x[0] === name);
    if (found) await openPage(page, name, found[1], "en");
    else await openCard(page, name, "en", contrast);
    await page.setViewportSize({ width, height });
    await page.evaluate(() => (document.documentElement.dataset.textStep = "4"));
    await page.waitForTimeout(500);
    // Scrolled to where the last control is cut in half: that is where the rule shows.
    await page.evaluate((sel) => {
      const box = document.querySelector<HTMLElement>(sel)!;
      const area = box.scrollHeight - box.clientHeight > 1 && /auto|scroll/.test(getComputedStyle(box).overflowY) ? box : null;
      const all = [...(area ?? document).querySelectorAll<HTMLElement>("button, a[href]")].filter((el) => !el.closest('[data-testid="more-below"], [data-testid="top-bar"]') && el.offsetWidth > 2);
      const r = all[area ? all.length - 1 : 0]?.getBoundingClientRect();
      if (!r) return;
      const edge = area ? area.getBoundingClientRect().bottom : innerHeight;
      (area ?? window).scrollBy(0, r.top + r.height / 2 - edge);
    }, found?.[2] ?? "[data-listening-body]");
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}/${name.replace(/\W+/g, "-")}-${width}x${height}${contrast === "high" ? "-high" : ""}.png` });
    await context.close();
  }
});

for(const lang of ["en","fr","es"] as const) for(const input of ["wheel","touch"] as const) {
  test(`blocked microphone ${lang} ${input} removes cue after real scroll`,async({page,context})=>{
    await page.setViewportSize({width:390,height:844});
    await seedSettings(page,{textStep:4,contrast:"normal"});
    if(lang!=="en")await previewLang(page,lang);
    await page.addInitScript(()=>{navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException("denied","NotAllowedError"));});
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await page.getByTestId("allow-continue").click();
    await expect(page.getByTestId("allow-blocked")).toBeVisible();
    const cue=page.locator('[data-testid="more-below"][data-shown="true"] button');
    await expect(cue).toBeVisible();
    const before=await page.evaluate(()=>scrollY);
    if(input==="wheel"){await page.mouse.move(150,300);await page.mouse.wheel(0,160);}
    else {
      const cdp=await context.newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:150,y:400}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:150,y:230}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(before);
    await expect(cue).toHaveCount(0);
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    await expect(page.getByTestId("privacy-footer")).toBeInViewport({ratio:0.99});
  });
}
