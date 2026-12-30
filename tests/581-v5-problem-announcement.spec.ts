import { expect,test } from './fixtures';
import { openScripted,routeChecks,sampleReply,SAMPLE_LINES,say } from './listening-script';
import { PROBLEMS } from '../lib/listening/problems';

for(const kind of ['c','d'] as const) for(const level of ['ok','careful','stop'] as const) {
  test(`problem ${kind} at ${level} speaks its title once`,async({page})=>{
    await routeChecks(page,sampleReply);
    await openScripted(page);
    await say(page,SAMPLE_LINES[0]);
    if(level!=='ok') await say(page,SAMPLE_LINES[1]);
    if(level==='stop') await say(page,SAMPLE_LINES[4]);
    if(level!=='ok') await expect(page.getByTestId(`status-${level}`)).toBeVisible();
    await page.evaluate(title=>{
      const selector='[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"]';
      const seen=new Map<Element,boolean>();
      (window as any).__problemTitleCount=0;
      const read=()=>{for(const el of document.querySelectorAll(selector)) {
        const present=el.textContent?.includes(title)??false;
        if(present&&!seen.get(el)) (window as any).__problemTitleCount++;
        seen.set(el,present);
      }};
      read(); new MutationObserver(read).observe(document.body,{childList:true,characterData:true,subtree:true});
    },PROBLEMS[kind].title);
    await page.evaluate(k=>window.__myCallHelperScript!.problem(k),kind);
    await expect.poll(()=>page.evaluate(()=> (window as any).__problemTitleCount)).toBe(1);
    if(level==='ok') {
      await expect(page.getByTestId(`problem-${kind}`)).toBeVisible();
      await expect(page.getByTestId('listening-problem-status')).toHaveText('');
      await say(page,SAMPLE_LINES[1]);
      await expect(page.getByTestId('status-careful')).toBeVisible();
    } else await expect(page.getByTestId('listening-problem-status')).toHaveText(PROBLEMS[kind].title);
    await page.waitForTimeout(350);
    expect(await page.evaluate(()=> (window as any).__problemTitleCount)).toBe(1);
  });
}
