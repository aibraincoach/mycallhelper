import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from './fixtures';
import { seedSettings } from './helpers';
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from './listening-script';

for (const [width,height] of [[1366,654],[1366,630],[1000,630],[320,568]]) for (const textStep of [0,4] as const) {
  test(`STOP protected presses ${width}x${height} ${textStep}`, async ({page}) => {
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep,contrast:'normal'});
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH});
    for (const line of [SAMPLE_LINES[0],SAMPLE_LINES[1],SAMPLE_LINES[4]]) await say(page,line);
    const warning=page.getByTestId('status-stop');
    await expect(warning).toBeVisible();
    const body=page.locator('[data-listening-body]');
    const link=page.getByTestId('false-alarm');
    await page.waitForTimeout(650);
    const max=await body.evaluate(el=>el.scrollHeight-el.clientHeight);
    for(let scroll=0;scroll<=max;scroll+=8) {
      await waitForWarningScrollHold(page);
      await body.evaluate((el,y)=>el.scrollTop=y,scroll);
      await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      const bounds=await link.boundingBox();
      if(!bounds) continue;
      for(const id of ['more-below','stop-call','i-hung-up']) {
        const target=page.getByTestId(id);
        const control=await target.isVisible() ? await target.boundingBox() : null;
        if(!control) continue;
        const x=bounds.x+bounds.width/2;
        if(x<control.x || x>control.x+control.width) continue;
        for(let dy=1;dy<=24;dy++) {
          const y=control.y-dy;
          if(y<72 || y>=height) continue;
          // Probe every pixel, then use real pointer clicks where the expanded link is near.
          if(y<bounds.y-24 || y>bounds.y+bounds.height+24) continue;
          const otherControl = await page.evaluate(({x,y}) => !!document.elementFromPoint(x,y)?.closest('[data-v5-button], [data-testid="more-below"]'), {x,y});
          if (otherControl) continue;
          await page.mouse.click(x,y);
          await expect(warning).toBeVisible();
        }
      }
    }
    if (await page.getByTestId("more-below").isVisible()) await page.getByTestId("more-below").click();
    await waitForWarningScrollHold(page);
    await link.evaluate(el => el.scrollIntoView({block:"center"}));
    await page.waitForTimeout(700);
    await link.click();
    await expect(warning).toHaveCount(0);
  });
}
