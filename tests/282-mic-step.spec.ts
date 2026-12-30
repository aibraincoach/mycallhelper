import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { messages } from "../lib/i18n";

// V5 removes the drawn browser prompt and the separate Block link. Denial
// of the actual microphone request opens the accessible retry message.
for(const {width,height} of [{width:320,height:568},{width:360,height:640},{width:360,height:780},{width:390,height:844},{width:430,height:932},{width:820,height:1180},{width:1440,height:900}]){
  for(const textStep of [0,3,4] as const) for(const lang of ["en","fr","es"] as const){
    test(`V5 microphone ${width}x${height} ${100+25*textStep}% ${lang}`,async({page})=>{
      await page.setViewportSize({width,height});
      await seedSettings(page,{textStep,contrast:"normal"});
      if(lang!=="en")await previewLang(page,lang);
      await page.addInitScript(()=>{
        let requests=0;
        (window as any).__micProbe={ stopped:0, requests:()=>requests };
        Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async()=>{
          if(++requests===1)throw new DOMException("Test blocked microphone","NotAllowedError");
          return {getTracks:()=>[{stop:()=>{(window as any).__micProbe.stopped++;}}]};
        },configurable:true});
      });
      await page.goto("/allow-microphone");
      await waitForHydration(page);
      const t=messages(lang);
      await expect(page.getByRole("heading",{level:1})).toHaveText(t.allowMicrophone.v5.title);
      const allow=page.getByTestId("allow-continue");
      const notice=page.getByTestId("allow-quiet-note");
      await expect(notice).toHaveText(t.privacyNotice.sent);
      await expect(page.getByTestId("allow-notice-why")).toHaveText(t.privacyNotice.why);
      await expect(page.getByTestId("allow-prompt-sample")).toHaveCount(0);
      await expect(allow).toHaveText(t.allowMicrophone.continue);
      await expect(allow).toHaveCSS("border-radius","12px");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
      expect.soft(await midWordBreaks(page)).toEqual([]);
      const cue=page.getByTestId("more-below").locator("button");
      const clipped=await page.getByTestId("allow-notice").evaluate(el=>{const dock=document.querySelector('[data-v5-page-dock]')!;const edge=getComputedStyle(dock).position==="fixed"?dock.getBoundingClientRect().top:innerHeight;return el.getBoundingClientRect().bottom>edge+1;});
      if(clipped) await expect(cue).toBeVisible();
      if(await cue.isVisible()){
        await cue.click();
        await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown","false");
      }
      await notice.scrollIntoViewIfNeeded();
      await expect(notice).toBeInViewport();
      await page.getByTestId("allow-notice-why").scrollIntoViewIfNeeded();
      await expect(page.getByTestId("allow-notice-why")).toBeInViewport();
      await page.evaluate(()=>(document.activeElement as HTMLElement)?.blur());
      for(let i=0;i<20 && !(await allow.evaluate(el=>el===document.activeElement));i++) await page.keyboard.press("Tab");
      await expect(allow).toBeFocused();
      await page.keyboard.press("Enter");
      const blocked=page.getByTestId("allow-blocked");
      await expect(blocked).toHaveText(t.allowMicrophone.blocked);
      await expect(blocked).toBeFocused();
      await expect(blocked).toHaveAttribute("role","alert");
      const geometry=await blocked.evaluate(el=>{
        const r=el.getBoundingClientRect();
        const header=document.querySelector("[data-v5-header]")!.getBoundingClientRect();
        const dock=document.querySelector("[data-v5-page-dock]")!;
        const bottom=getComputedStyle(dock).position==="fixed"?dock.getBoundingClientRect().top:innerHeight;
        const range=document.createRange(); range.selectNodeContents(el);
        const first=range.getClientRects()[0];
        return {height:r.height,top:r.top,bottom:r.bottom,available:bottom-header.bottom,missing:r.height-(bottom-header.bottom),firstTop:first.top,firstBottom:first.bottom,headerBottom:header.bottom,edge:bottom};
      });
      console.log("blocked geometry",width,height,textStep,lang,geometry);
      if(geometry.missing>1){
        expect(geometry.firstTop).toBeGreaterThanOrEqual(geometry.headerBottom-1);
        expect(geometry.firstBottom).toBeLessThanOrEqual(geometry.edge);
        await expect(cue).toBeVisible();
        await blocked.evaluate(el=>el.scrollIntoView({block:"end"}));
        const end=await blocked.evaluate(el=>el.getBoundingClientRect().bottom);
        expect(end).toBeLessThanOrEqual(geometry.edge+1);
      }else{
        expect(geometry.top).toBeGreaterThanOrEqual(geometry.headerBottom-1);
        expect(geometry.bottom).toBeLessThanOrEqual(geometry.edge+1);
      }
      await expect(blocked).toHaveAttribute("tabindex","-1");
      await expect(allow).toHaveText(t.problems.tryAgain);
      await blocked.focus();
      const notNow = page.getByRole("button", { name: t.welcome.notNow, exact: true });
      const positions = await Promise.all([allow.boundingBox(), notNow.boundingBox()]);
      const notNowFirst = positions[1]!.y < positions[0]!.y || (positions[1]!.y === positions[0]!.y && positions[1]!.x < positions[0]!.x);
      await page.keyboard.press("Tab");
      if (notNowFirst) {
        await expect(notNow).toBeFocused();
        await page.keyboard.press("Tab");
      }
      await expect(allow).toBeFocused();
      if (!notNowFirst) {
        await page.keyboard.press("Tab");
        await expect(notNow).toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await expect(allow).toBeFocused();
      }
      console.log("blocked message tab order", width, height, textStep, lang, notNowFirst ? "Not now → Try again" : "Try again → Not now", positions);

      // The keyboard scroll dismisses the one-use cue; no second press is needed.
      await allow.scrollIntoViewIfNeeded();
      if(!(await allow.evaluate(el=>{const r=el.getBoundingClientRect(); return r.top>=0&&r.bottom<=innerHeight}))) {await page.keyboard.press("PageDown");}

      await expect(allow).toBeInViewport({ratio:1});
      let requested=false;
      let release!:()=>void;
      const held=new Promise<void>(resolve=>{release=resolve;});
      await page.route("**/listening**",async route=>{requested=true;await held;await route.continue().catch(()=>{});});
      try{
        await allow.click({noWaitAfter:true});
        await expect.poll(()=>requested).toBe(true);
        expect(await page.evaluate(()=>(window as any).__micProbe.requests())).toBe(2);
        expect(await page.evaluate(()=>(window as any).__micProbe.stopped)).toBe(1);
        expect(await page.evaluate(()=>sessionStorage.getItem("mch.startIntent"))).not.toBeNull();
      }finally{await page.close();release();}
    });
  }
}
