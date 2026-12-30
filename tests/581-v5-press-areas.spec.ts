import { waitForWarningScrollHold } from "./helpers";
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { APP, MY_CALLS, seedSettings, waitForHydration } from './helpers';
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, settledCallPress } from './listening-script';
import { pressRectsOverlap, type PressRect } from '../lib/v5-press-regions';

test.use({ returningVisitor: false, allowedConsoleErrors: [/503|Failed to load resource/] });

type Proof = { owner: number; selector: string; label: string; testId?: string; region: PressRect; base: PressRect; desired: PressRect; falseAlarm: boolean; inline: boolean; button: boolean; expandable: boolean; textTarget: boolean; protected: boolean };

function readPressProof(): Proof[] {
  const selector = 'a[href], button, input, select, textarea, [role=menuitem], [role=checkbox], label:has(input[type=checkbox])';
  const scopes = '[data-v5-screen], [data-v5-header], [data-testid="listening-help-sheet"]';
  const modal = [...document.querySelectorAll('dialog[open], [role=dialog][aria-modal=true]')].reverse().find(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  const elements = modal ? [...modal.querySelectorAll<HTMLElement>(selector)] : [...document.querySelectorAll<HTMLElement>(selector)].filter(el => el.closest(scopes));
  const result: Proof[] = [];
  const rect = (r: DOMRect): PressRect => ({ left:r.left, right:r.right, top:r.top, bottom:r.bottom });
  const union = (a: PressRect,b: PressRect): PressRect => ({left:Math.min(a.left,b.left),top:Math.min(a.top,b.top),right:Math.max(a.right,b.right),bottom:Math.max(a.bottom,b.bottom)});
  for (const [owner, el] of elements.entries()) {
    if (el.matches('input[type=checkbox]') && el.closest('label')) continue;
    const css = getComputedStyle(el);
    const boxes = [...el.getClientRects()].filter(r=>r.width>1&&r.height>1);
    if (!boxes.length || css.visibility !== 'visible' || el.closest('[inert]') || (el.closest('[aria-hidden=true]') && !el.closest('[data-testid=more-below]'))) continue;
    const id = el.dataset.v5PressId;
    const parts:string[]=[];
    for(let node:Element|null=el;node&&node!==document.body;node=node.parentElement){
      if(!node.parentElement)break;
      parts.unshift(`:nth-child(${Array.from(node.parentElement.children).indexOf(node)+1})`);
    }
    const targetSelector=id?`[data-v5-press-id="${id}"]`:`body > ${parts.join(" > ")}`;
    const pseudo = getComputedStyle(el,'::after');
    const inline = css.display === 'inline';
    const base = rect(el.getBoundingClientRect());
    const origin = inline ? rect(boxes[0]) : base;
    const button = el.matches('[data-v5-button], input, select, textarea, label') || (el.tagName==='BUTTON' && pseudo.content==='none');
    const falseAlarm = el.matches('[data-testid=false-alarm]');
    const expandable = pseudo.content !== 'none' && pseudo.position==='absolute' && (pseudo.clipPath.startsWith('path(') || el.matches('.v5-call-link'));
    const textTarget = el.matches('a[href], button, [role=menuitem]') && !el.matches('[data-v5-button], [role=switch]');
    const common = {owner, selector:targetSelector, label:el.getAttribute('aria-label')??el.innerText.trim(),testId:el.dataset.testid, inline, button,falseAlarm,expandable,textTarget,protected:!expandable};
    if (!expandable) { result.push({...common,base,desired:base,region:base}); continue; }
    const x=origin.left+(parseFloat(css.borderLeftWidth)||0)+(parseFloat(pseudo.left)||0);
    const y=origin.top+(parseFloat(css.borderTopWidth)||0)+(parseFloat(pseudo.top)||0);
    const paths=[...pseudo.clipPath.matchAll(/M ([\d.-]+) ([\d.-]+) H ([\d.-]+) V ([\d.-]+) H [\d.-]+ Z/g)];
    const regions=paths.length?paths.map(m=>({left:x+Number(m[1]),top:y+Number(m[2]),right:x+Number(m[3]),bottom:y+Number(m[4])})):
      [{left:x,top:y,right:x+parseFloat(pseudo.width),bottom:y+parseFloat(pseudo.height)}];
    const words:PressRect[]=[];
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      if(!node.textContent?.trim()||node.parentElement?.closest('.visually-hidden'))continue;
      const range=document.createRange();range.selectNodeContents(node);
      for(const r of range.getClientRects()) if(r.width>1&&r.height>1)words.push(rect(r));
    }
    for(const region of regions){
      const matching=boxes.map(rect).filter(b=>b.left<region.right&&b.right>region.left&&b.top<region.bottom&&b.bottom>region.top);
      const natural=inline&&matching.length?matching.reduce(union):base;
      const lineWords=words.filter(b=>b.left<region.right&&b.right>region.left&&b.top<region.bottom&&b.bottom>region.top);
      const w=lineWords.length?lineWords.reduce(union):natural;
      const middle=(w.top+w.bottom)/2;
      const desired=union(natural,{left:w.left-8,right:w.right+8,top:middle-24,bottom:middle+24});
      result.push({...common,base:natural,desired,region});
    }
  }
  return result;
}
async function pressProof(page: Page): Promise<Proof[]> {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#v5-link-press-areas')).toBeAttached();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  return page.evaluate(readPressProof);
}

async function auditVisible(page: Page, screen: string) {
  const proof = await pressProof(page);
  const viewport = page.viewportSize()!;
  const visible = proof.filter(target => target.base.top >= 0 && target.base.bottom <= viewport.height && target.base.left >= 0 && target.base.right <= viewport.width);
  const actual = await page.evaluate(targets => targets.filter(target => {
    const el = document.querySelector(target.selector);
    if (!el) return false;
    const r = target.base;
    // A control partly under a fixed bar is not wholly present in this
    // view. Audit it after scrolling it into the unobscured content area.
    const points = [[r.left + 2, (r.top + r.bottom) / 2], [r.right - 2, (r.top + r.bottom) / 2],
      [(r.left + r.right) / 2, r.top + 2], [(r.left + r.right) / 2, r.bottom - 2]];
    return points.every(([x,y]) => { const hit = document.elementFromPoint(x,y); return !!hit && (el === hit || el.contains(hit)); });
  }), visible);
  const short = actual.filter(target => target.textTarget && target.region.bottom - target.region.top < 23.9);
  const smaller = actual.filter(({ region, base }) => region.left > base.left + .1 || region.right < base.right - .1 || region.top > base.top + .1 || region.bottom < base.bottom - .1);
  const isolated = actual.filter(target => target.expandable && !proof.some(other =>
    other.owner !== target.owner && pressRectsOverlap(target.desired, other.desired, target.falseAlarm && other.button ? 24 : 0)));
  const undersized = isolated.filter(({ region, desired }) => region.bottom - region.top < 47.9 ||
    region.left > desired.left + .1 || region.right < desired.right - .1);
  const menuRows = actual.filter(target => target.protected && ['Read aloud', 'Rename', 'Email', 'Delete'].includes(target.label));
  const overlaps: { a: string; b: string }[] = [];
  for (let i = 0; i < actual.length; i++) for (let j = i + 1; j < actual.length; j++) {
    const a = actual[i], b = actual[j];
    if (a.owner !== b.owner && pressRectsOverlap(a.region, b.region)) overlaps.push({ a: a.label, b: b.label });
  }
  const misses = await page.evaluate(targets => targets.flatMap(target => {
    if (!target.expandable) return [];
    const el = document.querySelector(target.selector)!;
    const r = target.region;
    const points = [[r.left + 2, (r.top + r.bottom) / 2], [r.right - 2, (r.top + r.bottom) / 2], [(r.left + r.right) / 2, r.top + 2], [(r.left + r.right) / 2, r.bottom - 2]];
    return points.filter(([x,y]) => x >= 0 && x < innerWidth && y >= 0 && y < innerHeight).flatMap(([x,y]) => {
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        if (/auto|hidden|scroll|clip/.test(css.overflowX + css.overflowY)) {
          const bounds = parent.getBoundingClientRect();
          if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return [];
        }
      }
      const hit = document.elementFromPoint(x,y);
      return hit && (el === hit || el.contains(hit)) ? [] : [{ label: target.label, x, y, hit: hit?.textContent?.trim().slice(0,60) }];
    });
  }), actual);
  console.log('V5 press areas', screen, JSON.stringify({ count: actual.length, short, smaller, undersized, overlaps, misses }));
  expect.soft(short, `${screen}: minimum 24px`).toEqual([]);
  expect.soft(smaller, `${screen}: existing press regions stay whole`).toEqual([]);
  expect.soft(undersized, `${screen}: isolated text targets get their full 48px and side extensions`).toEqual([]);
  for (const menu of menuRows) expect.soft(menu.region.bottom - menu.region.top, `${screen}: full menu row ${menu.label}`).toBeGreaterThanOrEqual(48);
  expect.soft(overlaps, `${screen}: distinct areas do not overlap`).toEqual([]);
  expect.soft(misses, `${screen}: extensions receive a real hit`).toEqual([]);
  return actual.filter(target => target.textTarget).map(target => target.selector);
}

async function auditTextTargets(page: Page, screen: string) {
  const initial = await pressProof(page);
  const seen = new Set(await auditVisible(page, screen));
  // A fixed bar may obscure part of the page during ordinary scrolling.
  // Measure every reachable text target when brought to the middle of its
  // own scroll area, rather than counting invisible rectangles as hit areas.
  for (const selector of new Set(initial.filter(target => target.textTarget).map(target => target.selector))) {
    if (seen.has(selector)) continue;
    const link = page.locator(selector);
    if (!await link.count() || !await link.isVisible()) continue;
    await waitForWarningScrollHold(page);
    await link.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    for (const reached of await auditVisible(page, `${screen}: scrolled target`)) seen.add(reached);
  }
  const missing = initial.filter(target => target.expandable && target.textTarget && !seen.has(target.selector));
  expect.soft(missing.map(target => target.label), `${screen}: every expandable link can be measured in view`).toEqual([]);
}

for (const size of [{ width: 390, height: 844, step: 0 }, { width: 320, height: 568, step: 4 }, { width: 1366, height: 768, step: 0 }]) {
  test(`V5 measured text press regions ${size.width}x${size.height} at ${100 + size.step*25}%`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: size.step, contrast: 'normal' });
    // Keep the practice start page in its intended pre-call state during its
    // target audit; the live call scenarios use the scripted source later.
    await page.addInitScript(() => {
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor(options?: AudioContextOptions) { super(options); void super.suspend(); }
        get state(): AudioContextState { return 'suspended'; }
        resume(): Promise<void> { return new Promise(() => {}); }
      } as typeof AudioContext;
    });
    await page.goto(APP);
    await expect(page.getByTestId('front-page')).toBeVisible();
    await auditTextTargets(page, 'front including citations and helplines');
    await page.goto(`${APP}allow-microphone`);
    await expect(page.getByTestId('allow-microphone-screen')).toBeVisible();
    await auditTextTargets(page, 'microphone privacy link');
    await page.goto(`${APP}demo`);
    await expect(page.getByTestId('demo-start-screen')).toBeVisible();
    await auditTextTargets(page, 'practice start');
    await page.goto(`${APP}problem?kind=e`);
    await expect(page.getByTestId('problem-page')).toBeVisible();
    await auditTextTargets(page, 'error page');
    await page.goto(`${APP}help`);
    await expect(page.getByTestId('help-screen')).toBeVisible();
    await auditTextTargets(page, 'Help');
    for (const answer of ['stop','recorded','person','cost','cant-hear','who']) {
      await page.getByTestId(`help-q-${answer}`).click();
      await expect(page.getByTestId(`help-a-${answer}`)).toBeVisible();
      await auditTextTargets(page, `Help ${answer}`);
    }
    await page.getByTestId('text-size-trigger').click();
    await expect(page.getByTestId('readability-controls')).toBeVisible();
    await auditVisible(page, 'Text size');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.goto(`${APP}?mode=edit`);
    await expect(page.getByTestId('helper-form')).toBeVisible();
    await auditTextTargets(page, 'helper form');
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as any).__myCallHelperDb;
      for (let i=0;i<6;i++) await db.putCall({ id:`press-${i}`, title:`Call ${i}`, startTime:new Date().toISOString(), length:60, about:['Hello'], fullText:'Hello', notes:[], verdict:'ok', checked:true, summaryFailed:false, reasons:[], todoStates:{}, falseAlarm:false, hungUp:true });
    });
    await page.reload();
    await expect(page.getByTestId('search-button')).toBeVisible();
    await auditTextTargets(page, 'My calls');
    await page.getByTestId('search-button').click();
    await expect(page.getByTestId('search-open')).toBeVisible();
    await auditTextTargets(page, 'My calls search');
    await page.evaluate(async person => (window as any).__myCallHelperDb.setHelper(person), SARAH);
    await page.reload();
    await expect(page.getByTestId('helper-line')).toContainText('Sarah');
    await auditTextTargets(page, 'My calls helper Change');
    await page.goto(`${APP}call?id=press-0`);
    await expect(page.getByTestId('call-title')).toBeVisible();
    await page.getByTestId('call-more').click();
    await expect(page.getByTestId('call-menu')).toBeVisible();
    await auditVisible(page, 'More menu');
    let failed = false;
    await routeChecks(page, sampleReply);
    await page.route('**/api/check', route => failed ? route.fulfill({ status: 503, body: '{"ok":false,"error":"unavailable"}' }) : route.fallback());
    await openScripted(page, { helper: SARAH });
    await page.evaluate(() => window.__myCallHelperScript!.hearing('quiet'));
    await expect(page.getByTestId('quiet-more-help')).toBeVisible();
    await auditTextTargets(page, 'quiet call');
    await page.getByTestId('quiet-more-help').click();
    await expect(page.getByTestId('listening-help-sheet')).toBeVisible();
    await auditTextTargets(page, 'quiet call Help');
    await page.evaluate(() => window.__myCallHelperScript!.hearing('hearing'));
    await expect(page.getByTestId('listening-help-sheet')).toHaveCount(0);
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId('status-careful')).toBeVisible();
    await page.evaluate(() => window.__myCallHelperScript!.problem('c'));
    await expect(page.getByTestId('not-hearing-try-again')).toBeVisible();
    await auditTextTargets(page, 'warning connection help');
    await page.getByTestId('not-hearing-help').click();
    await expect(page.getByTestId('listening-help-sheet')).toBeVisible();
    await auditTextTargets(page, 'connection Help sheet');
    await page.evaluate(() => window.__myCallHelperScript!.recovered());
    await expect(page.getByTestId('listening-help-sheet')).toHaveCount(0);
    failed = true;
    await say(page, 'Please tell me the account number.');
    await expect(page.getByTestId('not-checking-try-again')).toBeVisible({ timeout: 15_000 });
    await auditTextTargets(page, 'warning check retry');
    failed = false;
    await settledCallPress(page.getByTestId('not-checking-try-again'));
    await expect(page.getByTestId('not-checking-row')).toHaveCount(0);
    await say(page, SAMPLE_LINES[4]);
    const stop = page.getByTestId('status-stop');
    await expect(stop).toBeVisible();
    const first = await page.evaluate(() => {
      const body = document.querySelector('[data-listening-body]')!.getBoundingClientRect();
      const stop = document.querySelector('.v5-stop-word')!.getBoundingClientRect();
      const hang = document.querySelector('.v5-stop-hangup')!.getBoundingClientRect();
      return { body: body.bottom, stop: stop.bottom, hang: hang.bottom };
    });
    expect(first.stop).toBeLessThanOrEqual(first.body);
    expect(first.hang).toBeLessThanOrEqual(first.body);
    const end = await page.getByTestId('i-hung-up').boundingBox();
    await waitForWarningScrollHold(page);
    await page.getByTestId('false-alarm').scrollIntoViewIfNeeded();
    await auditVisible(page, 'STOP false alarm');
    const regions = await pressProof(page);
    const alarm = regions.find(target => target.falseAlarm)!;
    expect(alarm.region.bottom - alarm.region.top).toBeGreaterThanOrEqual(47.9);
    for (const button of regions.filter(target => target.button)) expect(pressRectsOverlap(alarm.region, button.region, 24), `false alarm distance from ${button.label}`).toBe(false);
    expect(await page.getByTestId('i-hung-up').boundingBox()).toEqual(end);
    // Test the safety separation while the false-alarm link passes the edge
    // of its scroll column, as well as after a deliberate scroll to it.
    for (const clearance of [48,24,16,8,0]) {
      const clip = await page.getByTestId('false-alarm').evaluate((alarm, clearance) => {
        let scroll=alarm.parentElement;
        while (scroll && !/auto|scroll/.test(getComputedStyle(scroll).overflowY)) scroll=scroll.parentElement;
        if (!scroll) return null;
        scroll.scrollTop += alarm.getBoundingClientRect().bottom - scroll.getBoundingClientRect().bottom + clearance;
        return {top:scroll.getBoundingClientRect().top,bottom:scroll.getBoundingClientRect().bottom};
      },clearance);
      if (!clip) continue;
      const all=await pressProof(page);
      const target=all.find(item=>item.falseAlarm)!;
      const alarmStyle = await page.getByTestId('false-alarm').evaluate(alarm => ({clip:getComputedStyle(alarm).clipPath,pointer:getComputedStyle(alarm).pointerEvents}));
      expect(alarmStyle.clip).toBe('none');
      const region={...target.region,top:Math.max(target.region.top,clip.top),bottom:Math.min(target.region.bottom,clip.bottom)};
      if (alarmStyle.pointer === 'none') {
        const hit = await page.getByTestId('false-alarm').evaluate((alarm, y) => {
          const rect = alarm.getBoundingClientRect();
          return document.elementsFromPoint((rect.left+rect.right)/2,y+1).some(el=>alarm.contains(el));
        },region.bottom);
        expect(hit).toBe(false);
      }
      if(region.bottom<=region.top)continue;
      for(const button of all.filter(item=>item.button)) expect.soft(pressRectsOverlap(region,button.region,24), `false alarm edge ${size.width} clearance ${clearance} from ${button.label}`).toBe(false);
    }
    expect(await page.getByTestId('i-hung-up').boundingBox()).toEqual(end);
  });
}

test('false alarm ignores an early press and accepts a deliberate press after 600ms', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: null });
  await say(page, SAMPLE_LINES[0]);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-testid="status-stop"]')) {
        (window as any).__stopPaintTime = Date.now(); observer.disconnect();
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  });
  await say(page, SAMPLE_LINES[4]);
  const stop = page.getByTestId('status-stop');
  for (let i = 0; i < 100 && !await stop.isVisible(); i++) {
    await page.clock.runFor(50);
    await page.waitForTimeout(20);
  }
  await expect(stop).toBeVisible();
  const alarm = page.getByTestId('false-alarm');
  await page.clock.runFor(200);
  await alarm.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const age = () => page.evaluate(() => Date.now() - (window as any).__stopPaintTime);
  expect(await age()).toBeLessThanOrEqual(300);
  await page.clock.runFor(300 - await age());
  const { x, y, width, height } = (await alarm.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  expect(await age()).toBe(300);
  await expect(stop).toBeVisible();
  await page.clock.runFor(400);
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(page.getByTestId('status-stop')).toHaveCount(0);
});
