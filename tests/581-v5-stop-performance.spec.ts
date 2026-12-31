import { expect, test } from './fixtures';
import { openScripted, routeChecks, say, sampleReply } from './listening-script';

test('STOP first paint and end press with 60 notes and 6x CPU', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const notes=Array.from({length:60},(_,i)=>`Note ${i+1}: the caller discussed their account.`);
  await routeChecks(page, text => ({...sampleReply(text),notes}));
  await openScripted(page,{helper:null});
  await say(page,'The caller is discussing an account.');
  await expect(page.getByTestId('note')).toHaveCount(60);
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});
  await page.evaluate(()=>{
    const state={stopPaint:0,stopResponse:0,pressed:0,afterPaint:0};
    (window as any).__stopPerf=state;
    const original=window.fetch;
    window.fetch=async (...args)=>{
      const response=await original(...args);
      if(String(args[0]).includes('/api/check')){
        void response.clone().json().then(body=>{if(body.level==='stop'&&!state.stopResponse)state.stopResponse=performance.now();});
      }
      return response;
    };
    document.addEventListener('pointerdown',e=>{if((e.target as Element).closest('[data-testid=i-hung-up]'))state.pressed=performance.now();},true);
    const tick=()=>{
      if(!state.stopPaint&&document.querySelector('[data-testid=status-stop]'))state.stopPaint=performance.now();
      if(state.pressed&&!state.afterPaint&&document.querySelector('[data-testid=after-card]'))state.afterPaint=performance.now();
      if(!state.afterPaint)requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    let scroller=document.querySelector('[data-testid=note-list]')?.parentElement;
    while(scroller&&!/auto|scroll/.test(getComputedStyle(scroller).overflowY))scroller=scroller.parentElement;
    const script=window.__myCallHelperScript!;
    let n=0;
    const timer=setInterval(()=>{
      script.partial('Rapid live words '+(++n));
      if(scroller)scroller.scrollTop+=30;
      if(n>=80)clearInterval(timer);
    },30);
  });
  await say(page,'Read me the code we just texted you.');
  await expect(page.getByTestId('status-stop')).toBeVisible();
  await page.waitForTimeout(650);
  const end=page.getByTestId('i-hung-up');
  const box=(await end.boundingBox())!;
  await page.mouse.click(box.x+box.width/2,box.y+box.height-3);
  await expect(page.getByTestId('after-card')).toBeVisible();
  const result=await page.evaluate(()=> (window as any).__stopPerf);
  expect(result.stopResponse).toBeGreaterThan(0);
  expect(result.stopPaint).toBeGreaterThan(0);
  expect(result.afterPaint).toBeGreaterThanOrEqual(result.pressed);
  console.log('STOP PERF',JSON.stringify({...result,responseToPaint:result.stopPaint-result.stopResponse,pressToPaint:result.afterPaint-result.pressed}));
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
});
