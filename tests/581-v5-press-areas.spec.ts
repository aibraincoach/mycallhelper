import { waitForWarningScrollHold } from "./helpers";
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { APP, MY_CALLS, seedSettings, waitForHydration } from './helpers';
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, settledCallPress } from './listening-script';
import { pressRectsOverlap } from '../lib/v5-press-regions';
import { auditTextTargets, auditVisible, pressProof } from './press-proof';

test.use({ returningVisitor: false, allowedConsoleErrors: [/503|Failed to load resource/] });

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
