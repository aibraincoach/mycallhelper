import { test, expect } from './fixtures';
import { APP, MY_CALLS, seedSettings, waitForHydration } from './helpers';
import type { Page } from '@playwright/test';

const DEMO = { id:'paint-probe', demo:true, startTime:'2026-12-20T10:00:00.000Z', length:40,
  title:'Sample call', about:['Kevin called about the account.'], notes:['Said he was Kevin.'],
  fullText:'Hi, this is Kevin from the phone company.', verdict:'stop', reasons:[{quote:'read me the code',why:'That code unlocks your account.'}], todoStates:{},falseAlarm:false,hungUp:true };

async function installProbe(page: Page) {
  await page.addInitScript(() => {
    const frames: any[] = [];
    (window as any).__paintProbe = frames;
    let prev: Element | null = null;
    let id = 0;
    const tick = () => {
      const card = document.querySelector('[data-testid="verdict-card"]');
      const line = document.querySelector('[data-testid="sample-add-person-line"]');
      const title = document.querySelector('[data-testid="call-title"]');
      if (card && title) {
        if (prev !== card) { id++; prev = card; }
        const titleBox = title.getBoundingClientRect(), cardBox = card.getBoundingClientRect();
        frames.push({ at:performance.timeOrigin + performance.now(), id, cardTop:cardBox.top, titleTop:titleBox.top,
          phone:!!card.closest('[data-testid="phone-top-cards"]'), line:!!line, visible:cardBox.width>0 && cardBox.height>0 });
      }
      if (frames.length < 500) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

for (const view of [{width:390,height:844},{width:320,height:568}]) for (const entry of ['reload','My calls']) for (const demo of [true,false]) {
  test(`V5 saved call phone order before paint ${view.width} ${entry} ${demo?'practice':'STOP'}`, async ({page}) => {
    test.setTimeout(120_000);
    await page.setViewportSize(view);
    await seedSettings(page,{textStep:4,contrast:'normal'});
    await installProbe(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const record = { ...DEMO, demo, title: demo ? DEMO.title : "Bank check", checked:true, summaryFailed:false };
    await page.evaluate(async record => (window as any).__myCallHelperDb.putCall(record), record);
    await page.reload();
    await expect(page.getByText(record.title,{exact:true})).toBeVisible();
    if (entry==='reload') {
      await page.goto(`${APP}call?id=paint-probe`);
      await expect(page.getByTestId('verdict-card')).toBeVisible();
    }
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});
    if (entry==='reload') await page.reload();
    else await page.getByText(record.title,{exact:true}).click();
    await expect(page.getByTestId('verdict-card')).toBeVisible();
    await page.waitForTimeout(1200);
    const frames = await page.evaluate(() => (window as any).__paintProbe) as any[];
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
    const first = frames.find(frame => frame.visible);
    const wrong = frames.filter(frame => frame.visible && (!frame.phone || frame.cardTop >= frame.titleTop));
    const fit = await page.evaluate(() => {
      const heading = document.querySelector('[data-testid="verdict-card"] h2')!.getBoundingClientRect();
      const cue = document.querySelector<HTMLElement>('[data-testid="more-below"][data-shown="true"]');
      return { headingTop: heading.top, headingBottom: heading.bottom,
        cueTop: cue?.getBoundingClientRect().top ?? innerHeight };
    });
    console.log('V5 first painted saved call', view.width, entry, demo ? 'practice' : 'STOP', JSON.stringify({first, frames: frames.length, wrong: wrong.length, fit}));
    expect(frames.length).toBeGreaterThan(0);
    expect(wrong, "warning/practice card leads from the first frame").toEqual([]);
  });
}
