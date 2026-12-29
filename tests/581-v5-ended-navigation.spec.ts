import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

for (const link of ["top-bar-help", "top-bar-brand"] as const) {
  for (const outcome of ["ok", "stop", "timeout", "failed-save"] as const) {
    test(`V5 ${link}, ended call ${outcome}`, async ({ page }) => {
      test.setTimeout(45_000);
      await page.setViewportSize({ width: 390, height: 844 });
      const last = outcome === "stop" ? SAMPLE_LINES[4] : "Thanks, I'll call tomorrow.";
      let release!: () => void;
      const hold = new Promise<void>(resolve => { release = resolve; });
      let lastSeen = false;
      let posts = 0;
      await routeChecks(page, sampleReply);
      await page.route("**/api/check", async route => {
        if (String(route.request().postDataJSON()?.text).includes(last)) {
          lastSeen = true;
          await hold;
        }
        await route.fallback();
      });
      await page.route("**/api/helper-email", route => {
        posts++;
        return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true,"id":"test"}' });
      });
      await openScripted(page, { helper: SARAH });
      const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
      await say(page, last);
      await expect.poll(() => lastSeen).toBe(true);
      await page.getByTestId("stop-listening").click();
      await expect(page.getByTestId("after-card")).toBeVisible();
      await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
      await expect(page.getByTestId("listening-timer")).toHaveCount(0);
      const go = page.getByTestId(link);
      const href = await go.getAttribute("href");
      await go.click();
      const destination = link === "top-bar-help" ? "Help" : "My calls";
      await expect(page.getByTestId("after-exit-status")).toHaveText(`One moment, please. I'm checking the last words, then I'll open ${destination}.`);
      await go.click();
      await expect(page).toHaveURL(/\/listening/);
      await page.getByRole("button", { name: "Text size" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      if (outcome === "failed-save") {
        await page.evaluate(() => {
          const original = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === "calls") throw new DOMException("Test write failure", "QuotaExceededError");
            return original.apply(this, args);
          };
        });
      }
      if (outcome !== "timeout") release();
      if (outcome === "stop") {
        await expect(page.getByTestId("status-stop")).toBeVisible();
        await expect(page.getByTestId("after-exit-status")).toHaveCount(0);
        await expect.poll(() => posts).toBe(1);
        await expect(page).toHaveURL(/\/listening/);
        await go.click();
      }
      await expect(page).toHaveURL(new RegExp(`${href}$`), { timeout: 20_000 });
      const saved = await page.evaluate(async id => (window as any).__myCallHelperDb.getCall(id), id);
      expect(saved).toBeTruthy();
      expect(saved.fullText).toContain(last);
      expect(saved.verdict).toBe(outcome === "stop" ? "stop" : "ok");
      if (outcome === "timeout") expect(saved.checkedUpTo).toBeLessThan(saved.fullText.length);
      expect(posts).toBe(outcome === "stop" ? 1 : 0);
      release();
    });
  }
}

// Suppress notification of completed writes, without cancelling the transactions.
// Release the callbacks after navigation to prove the original save can finish.
async function holdSaveCompletion(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete')!;
    const held: Array<() => void> = [];
    (window as any).__heldSaves = held;
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
      configurable:true,
      get() { return descriptor.get!.call(this); },
      set(fn: ((this:IDBTransaction,event:Event)=>unknown)|null) {
        if (this.mode !== 'readwrite' || !fn) return descriptor.set!.call(this,fn);
        const transaction=this;
        descriptor.set!.call(this,(event:Event) => { held.push(() => fn.call(transaction,event)); });
      },
    });
    (window as any).__releaseSaves = () => {
      Object.defineProperty(IDBTransaction.prototype,'oncomplete',descriptor);
      for (const release of held.splice(0)) release();
    };
  });
}

for (const link of ['top-bar-help','top-bar-brand'] as const) for (const lateStop of [false,true]) {
  test(`V5 ${link} bounded hung save ${lateStop?'with late STOP':'without STOP'}`, async ({page}) => {
    test.setTimeout(40_000);
    await page.setViewportSize({width:390,height:844});
    const last=lateStop?SAMPLE_LINES[4]:"Thanks, I'll call tomorrow.";
    let releaseCheck!:()=>void, releaseEmail!:()=>void, checkSeen=false, posts=0;
    const checkHold=new Promise<void>(r=>{releaseCheck=r;});
    const emailHold=new Promise<void>(r=>{releaseEmail=r;});
    await routeChecks(page,sampleReply);
    await page.route('**/api/check',async route=>{if(String(route.request().postDataJSON()?.text).includes(last)){checkSeen=true;await checkHold;}await route.fallback();});
    await page.route('**/api/helper-email',async route=>{posts++;await emailHold;await route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"id":"test"}'});});
    await openScripted(page,{helper:SARAH});
    const id=await page.evaluate(()=>sessionStorage.getItem('mch.activeCall'));
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId('tip-card').getByRole('heading')).toHaveText('No warning signs yet');
    await holdSaveCompletion(page);
    await say(page,last);await expect.poll(()=>checkSeen).toBe(true);
    await page.getByTestId('stop-listening').click();await expect(page.getByTestId('after-card')).toBeVisible();
    const go=page.getByTestId(link),href=await go.getAttribute('href');
    await go.click();await expect(page.getByTestId('after-exit-status')).toContainText('One moment, please.');
    await expect.poll(()=>page.evaluate(()=>(window as any).__heldSaves.length)).toBeGreaterThan(0);
    releaseCheck();
    if(lateStop){
      await expect(page.getByTestId('status-stop')).toBeVisible();
      await expect(page.getByTestId('after-exit-status')).toHaveCount(0);
      await expect.poll(()=>posts).toBe(1);
      await go.click();
      // Save deadline passes while the email response is still held. Do not
      // navigate before the existing, separately bounded STOP send settles.
      await page.waitForTimeout(3200);
      await expect(page).toHaveURL(/\/listening/);
      if (link === 'top-bar-help') releaseEmail();
      // For the app-name case let the email's own ten-second timeout expire.
    } else {
      await expect(page.getByTestId('after-open')).toBeVisible();
      await page.waitForTimeout(700);
      await expect(page).toHaveURL(/\/listening/);
    }
    await expect(page).toHaveURL(new RegExp(`${href}$`),{timeout:lateStop && link === 'top-bar-brand' ? 15000 : 6000});
    releaseEmail();
    expect(posts).toBe(lateStop?1:0);
    // The route changed even with pending completion callbacks. Allow those
    // callbacks to finish in the background and read the saved call.
    const savedLength = () => page.evaluate(async id=>(await (window as any).__myCallHelperDb.getCall(id))?.length,id);
    expect(await savedLength()).toBe(0);
    await page.evaluate(()=>(window as any).__releaseSaves());
    await expect.poll(savedLength).toBeGreaterThan(0);
    await expect.poll(()=>page.evaluate(async id=>(await (window as any).__myCallHelperDb.getCall(id))?.verdict,id)).toBe(lateStop?'stop':'ok');
  });
}
