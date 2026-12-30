import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { hear, installFakeCall, openRealListening, routeFakeCall } from "./73-real-path";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, settledCallPress } from "./listening-script";
import type { Page } from "@playwright/test";

test.use({ allowedConsoleErrors: [/503|Failed to load resource/] });

async function railFit(page: Page, cardId: string, step: number, actionId?: string) {
  await page.evaluate(async step => { document.documentElement.dataset.textStep = String(step); await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); }, step);
  const card = page.getByTestId(cardId);
  await expect(card).toBeVisible();
  const result = await card.evaluate(el => {
    const header = document.querySelector<HTMLElement>('[data-testid="top-bar"]')!;
    const content = document.querySelector<HTMLElement>('[data-listening-body]')!;
    const heading = el.querySelector('h2')!.getBoundingClientRect();
    const mainLine = (el.querySelector<HTMLElement>('.stop-line') ?? [...el.querySelectorAll<HTMLElement>('p')].find(p => !p.classList.contains('visually-hidden')))?.getBoundingClientRect();
    const view = content.getBoundingClientRect();
    const actions = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
    const status = header.querySelector<HTMLElement>('[data-testid="listening-pill"], [data-testid="connecting-bar-label"], [data-testid="listening-status"], [data-testid="top-bar-brand"]');
    return { rootWidth: document.documentElement.scrollWidth, rootHeight: document.documentElement.scrollHeight, headerScrollWidth: header.scrollWidth, scrollTop:content.scrollTop, contentScrollHeight:content.scrollHeight, contentClientHeight:content.clientHeight, width: innerWidth, height: innerHeight,
      header: header.getBoundingClientRect().toJSON(), view: view.toJSON(), heading: heading.toJSON(),
      mainLine: mainLine?.toJSON(), status: status?.getBoundingClientRect().toJSON(), actions: actions?.getBoundingClientRect().toJSON(),
      buttons: [...(actions?.querySelectorAll<HTMLElement>('[data-v5-button]') ?? [])].map(button => ({ label: button.innerText, size: getComputedStyle(button).fontSize, rect: button.getBoundingClientRect().toJSON() })) };
  });
  const cell = `${cardId} ${result.width}x${result.height} ${100 + step * 25}%`;
  console.log('RAIL FIT', cell, JSON.stringify({ headingBottom: result.heading.bottom, mainBottom: result.mainLine?.bottom, contentBottom: result.view.bottom, contentWidth: result.view.width, railBottom: result.header.bottom, dockTop: result.actions?.top, buttons: result.buttons }));
  expect.soft(result.rootWidth, cell).toBe(result.width);
  expect.soft(result.rootHeight, cell).toBe(result.height);
  expect.soft(result.header.width, cell).toBe(320);
  expect.soft(result.headerScrollWidth, `${cell}: rail text stays inside`).toBeLessThanOrEqual(321);
  expect.soft(result.view.right + 24, cell).toBeLessThanOrEqual(result.header.left + 1);
  expect.soft(result.heading.top, cell).toBeGreaterThanOrEqual(result.view.top - 1);
  expect.soft(result.heading.bottom, cell).toBeLessThanOrEqual(result.view.bottom + 1);
  if (cardId === 'status-stop' && result.mainLine) expect.soft(result.mainLine.bottom, `${cell}: STOP instruction`).toBeLessThanOrEqual(result.view.bottom + 1);
  if (result.scrollTop + result.contentClientHeight < result.contentScrollHeight - 2) await expect(page.getByTestId('more-below'), `${cell}: scroll cue`).toBeVisible();
  if (result.actions) {
    expect.soft(result.header.bottom, cell).toBeLessThanOrEqual(result.actions.top);
    expect.soft(result.actions.bottom, cell).toBeCloseTo(result.height - 16, 0);
    for (const button of result.buttons) {
      expect.soft(button.rect.width, cell).toBe(320);
      expect.soft(parseFloat(button.size), cell).toBeLessThanOrEqual(32);
    }
  }
  if (actionId) await expect(page.getByTestId(actionId)).toBeInViewport({ ratio: 0.99 });
  return result.buttons.at(-1)?.rect;
}

for (const size of [{ width:844, height:390 }, { width:740, height:360 }, { width:1366, height:480 }]) {
  test(`V5 side rail all call states ${size.width}x${size.height}`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await seedSettings(page, { textStep:0, contrast:'normal' });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper:SARAH, reminder:true });
    const end: unknown[] = [];
    for (const step of [0,1,2,3,4]) end.push(await railFit(page, 'recording-reminder', step, 'stop-listening'));
    await settledCallPress(page.getByTestId('said-it'));
    await expect(page.getByTestId('tip-card')).toBeVisible();
    for (const step of [0,1,2,3,4]) expect.soft(await railFit(page, 'tip-card', step, 'stop-listening')).toEqual(end[step]);
    await expect.poll(() => page.getByTestId('listening-pill').innerText()).toMatch(/^Listening\n\d+:\d{2}$/);
    await page.evaluate(() => window.__myCallHelperScript!.problem('d'));
    for (const step of [0,1,2,3,4]) expect.soft(await railFit(page, 'problem-d', step, 'stop-listening')).toEqual(end[step]);
    await expect(page.getByTestId('listening-status')).toHaveText('Not listening');
    await settledCallPress(page.getByTestId('listening-try-again'));
    await page.evaluate(() => window.__myCallHelperScript!.hearing('quiet'));
    for (const step of [0,1,2,3,4]) expect.soft(await railFit(page, 'status-quiet', step, 'stop-listening')).toEqual(end[step]);
    await page.evaluate(() => window.__myCallHelperScript!.hearing('hearing'));
    await say(page, SAMPLE_LINES[0]);
    const body = page.locator('[data-listening-body]');
    await waitForWarningScrollHold(page);
    await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId('status-careful')).toBeVisible();
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBe(0);
    for (const step of [0,1,2,3,4]) expect.soft(await railFit(page, 'status-careful', step, 'stop-listening')).toEqual(end[step]);
    await waitForWarningScrollHold(page);
    await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId('status-stop')).toBeVisible();
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBe(0);
    for (const step of [0,1,2,3,4]) expect.soft(await railFit(page, 'status-stop', step, 'i-hung-up')).toEqual(end[step]);
    await expect(page.getByTestId('stop-call')).toBeInViewport({ ratio:0.99 });
    await expect(page.getByTestId('top-bar-help')).toHaveCount(0);
    await page.screenshot({ path:testInfo.outputPath(`side-rail-stop-${size.width}x${size.height}-200.png`) });
    await page.getByTestId('i-hung-up').click();
    await expect(page.getByTestId('after-card')).toBeVisible();
    await expect(page.getByTestId('top-bar-help')).toBeVisible();
    await expect(page.getByTestId('listening-timer')).toHaveCount(0);
    await railFit(page,'after-card',4);
  });
}

test('V5 rotation preserves microphone, call warning and focused end action', async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await installFakeCall(page);
  const log = await routeFakeCall(page,sampleReply);
  await openRealListening(page);
  await settledCallPress(page.getByTestId('said-it'));
  await hear(page,SAMPLE_LINES[0]);
  await hear(page,SAMPLE_LINES[4]);
  await expect(page.getByTestId('status-stop')).toBeVisible();
  const before = await page.getByTestId('status-stop').textContent();
  const end = page.getByTestId('i-hung-up');
  await end.focus();
  for (const size of [{width:844,height:390},{width:1366,height:480},{width:390,height:844}]) {
    await page.setViewportSize(size);
    await expect(end).toBeFocused();
    expect(await page.getByTestId('status-stop').textContent()).toBe(before);
    expect(log.secrets).toBe(1);
    expect(log.offers).toBe(1);
    expect(await page.evaluate(() => (window as any).__fake.gum)).toBe(1);
  }
});

for (const size of [{width:844,height:390},{width:740,height:360},{width:1366,height:480}]) {
  for (const helper of [SARAH,null]) {
    test(`V5 side rail late STOP ${size.width}x${size.height} ${helper ? 'helper' : 'no helper'}`, async ({page},testInfo) => {
      await page.setViewportSize(size);
      await seedSettings(page,{textStep:0,contrast:'normal'});
      await routeChecks(page,sampleReply);
      let release!: () => void;
      const hold = new Promise<void>(resolve => { release=resolve; });
      await page.route('**/api/check', async route => {
        if (String(route.request().postDataJSON()?.text).includes('Read me the code')) await hold;
        await route.fallback();
      });
      await openScripted(page,{helper});
      await say(page,SAMPLE_LINES[0]);
      await expect(page.getByTestId('note').last()).toBeVisible();
      await say(page,SAMPLE_LINES[4]);
      await page.getByTestId('stop-listening').click();
      await expect(page.getByTestId('after-card')).toBeVisible();
      release();
      await expect(page.getByTestId('status-stop')).toContainText("Don't call them back.");
      for (const step of [0,1,2,3,4]) await railFit(page,'status-stop',step,'after-see');
      await expect(page.getByTestId('after-see')).toHaveAttribute('data-v5-button','plain');
      await expect(page.getByTestId('top-bar-help')).toBeVisible();
      await expect(page.getByTestId('after-see')).toBeInViewport({ratio:0.99});
      await expect(page.getByTestId('stop-call')).toHaveCount(helper ? 1 : 0);
      await page.screenshot({path:testInfo.outputPath(`side-rail-late-stop-${size.width}x${size.height}-${helper?'helper':'no-helper'}-200.png`)});
    });
  }
  test(`V5 side rail STOP without helper ${size.width}x${size.height}`, async ({page},testInfo) => {
    await page.setViewportSize(size);
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:null});
    await say(page,SAMPLE_LINES[0]);
    await say(page,SAMPLE_LINES[4]);
    for (const step of [0,1,2,3,4]) await railFit(page,'status-stop',step,'i-hung-up');
    await expect(page.getByTestId('stop-call')).toHaveCount(0);
    await page.screenshot({path:testInfo.outputPath(`side-rail-stop-${size.width}x${size.height}-no-helper-200.png`)});
  });
  test(`V5 side rail connecting and restored warning ${size.width}x${size.height}`, async ({page},testInfo) => {
    test.setTimeout(60_000);
    await page.setViewportSize(size);
    await installFakeCall(page);
    await routeFakeCall(page,sampleReply);
    let release!: () => void;
    let hold = new Promise<void>(resolve => { release=resolve; });
    await page.route('https://api.openai.com/v1/realtime/calls',async route => { await hold; await route.fallback(); });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem('mch.startIntent',String(Date.now())));
    await page.goto(`${APP}listening`);
    await expect(page.getByTestId('listen-connecting')).toBeVisible();
    for (const step of [0,1,2,3,4]) await railFit(page,'listen-connecting',step,'cancel-connecting');
    await expect(page.getByTestId('connecting-bar-label')).toContainText('Connecting');
    await expect(page.getByTestId('listening-timer')).toHaveCount(0);
    release();
    await expect(page.getByTestId('said-it')).toBeVisible();
    await settledCallPress(page.getByTestId('said-it'));
    await hear(page,SAMPLE_LINES[0]);
    await hear(page,SAMPLE_LINES[4]);
    await expect(page.getByTestId('status-stop')).toBeVisible();
    const id=await page.evaluate(() => sessionStorage.getItem('mch.activeCall'));
    await expect.poll(() => page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id))?.verdict,id)).toBe('stop');
    hold=new Promise<void>(resolve => { release=resolve; });
    await page.reload();
    await expect(page.getByTestId('listening-status')).toHaveText('Reconnecting…');
    const heading = page.getByTestId('status-stop').getByRole('heading');
    await expect(heading).toBeFocused();
    await expect(heading).toHaveCSS('outline-style','none');
    await expect(heading).toHaveCSS('box-shadow','none');
    for (const step of [0,1,2,3,4]) await railFit(page,'status-stop',step,'i-hung-up');
    await expect(page.getByTestId('listening-timer')).toHaveCount(0);
    await page.screenshot({path:testInfo.outputPath(`side-rail-reconnecting-${size.width}x${size.height}-200.png`)});
    release();
  });
}

test('V5 short-wide real check outage stays visible at 740x360 200%', async ({page}) => {
  await page.setViewportSize({width:740,height:360});
  await seedSettings(page,{textStep:4,contrast:'normal'});
  await routeChecks(page,sampleReply);
  let failing=false;
  await page.route('**/api/check',route => failing ? route.fulfill({status:503,body:'{"ok":false}'}) : route.fallback());
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await say(page,SAMPLE_LINES[1]);
  await expect(page.getByTestId('status-careful')).toBeVisible();
  failing=true;
  await say(page,'Please tell me what my account number is.');
  await expect(page.getByTestId('listening-status')).toHaveText('Not checking',{timeout:15_000});
  await expect(page.getByTestId('listening-status')).toBeInViewport({ratio:0.99});
  await railFit(page,'status-careful',4,'stop-listening');
  failing=false;
  await page.getByTestId('not-checking-try-again').click();
  await expect(page.getByTestId('listening-problem-status')).toHaveText('Listening');
});

test('V5 late STOP no-helper summary fallback follows fit, not text scale, and stays while reading', async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:4,contrast:'normal'});
  await routeChecks(page,sampleReply);
  let release!:()=>void;
  const hold=new Promise<void>(r=>{release=r;});
  await page.route('**/api/check',async route=>{if(String(route.request().postDataJSON()?.text).includes('Read me the code'))await hold;await route.fallback();});
  await openScripted(page,{helper:null});
  await say(page,SAMPLE_LINES[0]);await expect(page.getByTestId('note').last()).toBeVisible();
  await say(page,SAMPLE_LINES[4]);await page.getByTestId('stop-listening').click();
  await expect(page.getByTestId('after-card')).toBeVisible();release();
  const card=page.getByTestId('status-stop'),bar=page.getByTestId('listen-bar'),summary=page.getByTestId('after-see');
  await expect(card).toContainText("Don't call them back.");
  await expect(bar).toHaveCount(0);
  await expect(card.getByTestId('after-see')).toBeVisible();
  const body=page.locator('[data-listening-body]');
  await waitForWarningScrollHold(page);
  await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await expect(bar).toHaveCount(0);await expect(card.getByTestId('after-see')).toBeVisible();
  await page.evaluate(()=>{document.documentElement.dataset.textStep='3';});
  await expect(bar.getByTestId('after-see')).toHaveAttribute('data-v5-button','plain');
  await page.evaluate(()=>{document.documentElement.dataset.textStep='4';});
  await expect(bar).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});
  await expect(bar.getByTestId('after-see')).toHaveAttribute('data-v5-button','plain');
  await expect(summary).toBeInViewport({ratio:0.99});
});
