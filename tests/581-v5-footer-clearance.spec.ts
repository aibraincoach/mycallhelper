import { expect,test } from './fixtures';
import { seedSettings,waitForHydration } from './helpers';
import { mintInviteToken } from '../lib/server/helper-email/consent';
for(const [width,height] of [[320,568],[390,844],[844,390]]) for(const textStep of [0,4] as const) {
  test(`V5 footer reaches end clear of bar ${width}x${height} ${textStep}`,async({page})=>{
    await page.setViewportSize({width,height}); await seedSettings(page,{textStep,contrast:'normal'});
    await page.addInitScript(()=>{const Original=window.AudioContext;window.AudioContext=class extends Original{get state():AudioContextState{return 'suspended';}resume():Promise<void>{return new Promise(()=>{});}} as typeof AudioContext;});
    const token=mintInviteToken({email:'helper@example.test',helperName:'Helper',personFirstName:'Sarah'},Date.now(),'playwright-test-session-secret');
    for(const [url,id,last] of [['/','front-page','front-lost-money'],['/allow-microphone','allow-microphone-screen','allow-notice'],['/demo','demo-start-screen','demo-start-screen'],[`/helper/confirm#t=${encodeURIComponent(token)}&a=agree`,'helper-confirm-yes','helper-confirm-line'],['/problem?kind=d','problem-page','problem-page'],['/?mode=edit','helper-form','helper-form']]){
      await page.goto(url); if(url.includes('#'))await page.reload();await waitForHydration(page);await expect(page.getByTestId(id)).toBeVisible();
      const footer=page.getByTestId('privacy-footer');
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      const geometry=await footer.evaluate((el,last)=>{
        const dock=[...document.querySelectorAll('[data-v5-page-dock]')].find(el=>getComputedStyle(el).position==='fixed');
        const edge=dock?.getBoundingClientRect().top??innerHeight;
        const box=el.getBoundingClientRect();
        const content=document.querySelector(`[data-testid="${last}"]`)!;
        const walker=document.createTreeWalker(content,NodeFilter.SHOW_TEXT);let bottom=-Infinity;
        for(let n=walker.nextNode();n;n=walker.nextNode()){
          if(n.parentElement?.closest('[data-v5-page-dock],[hidden],[aria-hidden=true]'))continue;
          const range=document.createRange();range.selectNodeContents(n);for(const r of range.getClientRects())if(r.width>1)bottom=Math.max(bottom,r.bottom);
        }
        return {fixed:!!dock,privacyGap:edge-box.bottom,lastGap:edge-bottom,footerTop:box.top};
      },last);
      console.log(url,width,height,textStep,geometry);
      if(geometry.fixed){expect(geometry.privacyGap,`${url} Privacy to bar`).toBeGreaterThanOrEqual(15);expect(geometry.lastGap,`${url} final text to bar`).toBeGreaterThanOrEqual(15);}
      await expect(footer).toBeInViewport({ratio:.99});
    }
  });
}
