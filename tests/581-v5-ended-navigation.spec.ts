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

for (const exit of ['top-bar-help','top-bar-brand','after-open','countdown'] as const) {
  test(`V5 already STOP preserves last real transcription when ${exit} leaves a slow save`, async ({page}) => {
    test.setTimeout(45_000);
    await page.setViewportSize({width:390,height:844});
    const { installFakeCall, routeFakeCall, openRealListening, hear } = await import('./73-real-path');
    await installFakeCall(page);await routeFakeCall(page,sampleReply);
    // Control only the microphone level. The real transcription commit policy
    // must have fresh uncommitted speech when the caller presses I hung up.
    await page.addInitScript(() => {
      (window as any).__finalAudioLevel = 0;
      AnalyserNode.prototype.getFloatTimeDomainData = function (samples) {
        samples.fill((window as any).__finalAudioLevel);
      };
    });
    const summaryInputs:string[]=[];
    await page.route('**/api/summary',route=>{summaryInputs.push(String(route.request().postDataJSON().text));return route.fulfill({json:{ok:true,title:'Final words',about:['Last words saved'],verdict:'stop',reasons:[],todo:[]}});});
    await openRealListening(page);
    await page.waitForTimeout(650);await page.getByTestId('said-it').click();
    const id=await page.evaluate(()=>sessionStorage.getItem('mch.activeCall'));
    const commits=()=>page.evaluate(()=>(window as any).__fake.pcs.at(-1).dc.sent.filter((m:string)=>m.includes('input_audio_buffer.commit')).length);
    // Each simulated completed turn acknowledges exactly one real audio commit.
    for (const line of [SAMPLE_LINES[0],SAMPLE_LINES[4]]) {
      const beforeTurn=await commits();
      await page.evaluate(() => { (window as any).__finalAudioLevel = 0.2; });
      await page.waitForTimeout(200);
      await page.evaluate(() => { (window as any).__finalAudioLevel = 0; });
      await expect.poll(commits).toBe(beforeTurn+1);
      await hear(page,line);
    }
    await expect(page.getByTestId('status-stop')).toBeVisible();
    const before=await commits();
    await page.evaluate(() => { (window as any).__finalAudioLevel = 0.2; });
    await page.waitForTimeout(200);
    await holdSaveCompletion(page);
    await page.getByTestId('i-hung-up').click();
    await expect(page.getByTestId('after-card')).toBeVisible();
    // Even while hungUp's completion callback is held, the commit starts immediately.
    await expect.poll(commits,{timeout:2400}).toBe(before+1);
    await page.evaluate(()=>{(window as any).__fake.pcs.at(-1).emit({type:'input_audio_buffer.committed',item_id:'final-held'});});
    if(exit==='top-bar-help'||exit==='top-bar-brand')await page.getByTestId(exit).click();
    else if(exit==='after-open'){await page.waitForTimeout(650);await page.getByTestId(exit).click();}
    await expect(page).toHaveURL(/\/listening/);
    const last='These are the final real transcription words.';
    await page.evaluate(last=>{const pc=(window as any).__fake.pcs.at(-1);pc.emit({type:'conversation.item.input_audio_transcription.completed',item_id:'final-held',transcript:last});},last);
    await expect.poll(()=>page.evaluate(async id=>(await (window as any).__myCallHelperDb.getCall(id))?.fullText,id)).toContain(last);
    // Leave only after the independent transcription and save waits.
    const url=exit==='top-bar-help'?/\/help$/:exit==='top-bar-brand'?/\/my-calls$/:/\/call\?id=/;
    await expect(page).toHaveURL(url,{timeout:10000});
    expect(summaryInputs).toHaveLength(0);
    // Background write remains held after navigation. Releasing it is what
    // permits the summary request to use the newly read final transcript.
    await page.evaluate(()=>(window as any).__releaseSaves());
    await expect.poll(()=>page.evaluate(async id=>(await (window as any).__myCallHelperDb.getCall(id))?.length,id)).toBeGreaterThan(0);
    if(exit==='after-open'||exit==='countdown'){
      await expect.poll(()=>summaryInputs.length).toBe(1);
      expect(summaryInputs[0]).toContain(last);
      await expect(page.getByTestId('call-title')).toHaveText('Final words');
    } else {
      await page.goto(`/call?id=${id}&writing=1`);
      await expect.poll(()=>summaryInputs.length).toBe(1);
      expect(summaryInputs[0]).toContain(last);
    }
  });
}

test('V5 summary waits ten seconds for the ending save and can retry without sending incomplete words', async ({page},testInfo) => {
  test.setTimeout(45_000);
  await page.setViewportSize({width:390,height:844});
  await routeChecks(page,sampleReply);
  let posts=0;
  await page.route('**/api/summary',route=>{posts++;return route.fulfill({json:{ok:true,title:'Saved summary',about:['All the words'],verdict:'stop',reasons:[],todo:[]}});});
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);await say(page,SAMPLE_LINES[4]);await expect(page.getByTestId('status-stop')).toBeVisible();
  const id=await page.evaluate(()=>sessionStorage.getItem('mch.activeCall'));
  await holdSaveCompletion(page);
  await page.getByTestId('i-hung-up').click();await expect(page.getByTestId('after-card')).toBeVisible();
  await page.waitForTimeout(650);await page.getByTestId('after-open').click();
  await expect(page).toHaveURL(/\/call\?id=/,{timeout:10000});
  await expect(page.getByTestId('call-writing')).toBeVisible();
  expect(posts).toBe(0);
  await expect(page.getByTestId('summary-save-retry')).toBeVisible({timeout:14000});
  expect(posts).toBe(0);
  await expect(page.getByTestId('summary-failed')).toBeVisible();
  await expect(page.getByTestId('show-everything-said')).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('summary-save-timeout-390x844-100.png')});
  await page.evaluate(()=>(window as any).__releaseSaves());
  await expect.poll(()=>page.evaluate(async id=>(await (window as any).__myCallHelperDb.getCall(id))?.length,id)).toBeGreaterThan(0);
  await page.getByTestId('summary-save-retry').click();
  await expect.poll(()=>posts).toBe(1);
  await expect(page.getByTestId('call-title')).toHaveText('Saved summary');
});

for (const outcome of ["saved", "length-failed", "words-failed-stop", "words-failed-calm"] as const) {
  test(`V5 saved-call slow save message reflects actual ${outcome} state in place`, async ({ page }, info) => {
    test.setTimeout(55_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    let posts = 0;
    await page.route("**/api/summary", route => {
      posts++;
      return route.fulfill({ json: { ok: true, title: "Recorded", about: ["All the words"], verdict: "stop", reasons: [], todo: [] } });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const warning = outcome !== "words-failed-calm";
    if (warning) {
      await say(page, SAMPLE_LINES[4]);
      await expect(page.getByTestId("status-stop")).toBeVisible();
    } else {
      await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    }
    await holdSaveCompletion(page);
    const wordsFailed = outcome.startsWith("words-failed");
    const missing = "These words cannot be saved on this device.";
    if (wordsFailed) {
      await page.evaluate(missing => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          if (this.name === "calls" && value.fullText?.includes(missing)) throw new DOMException("Forced transcript write failure", "QuotaExceededError");
          return put.call(this, value, key);
        };
      }, missing);
      await say(page, missing);
    }
    await page.getByTestId(warning ? "i-hung-up" : "stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await page.waitForTimeout(650);
    await page.getByTestId("after-open").click();
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 16000 });
    const card = page.getByTestId("summary-failed-card");
    await expect(card).toBeVisible({ timeout: 14000 });
    const status = card.getByTestId("summary-save-status");
    await expect(status).toHaveText("I'm still saving what was said, so please keep this page open.");
    await expect(status).toHaveAttribute("aria-live", "polite");
    await expect(card.getByTestId("show-everything-said")).toBeVisible();
    await expect(card.getByTestId("summary-save-retry")).toBeVisible();
    const before = await card.getByTestId("summary-save-retry").boundingBox();
    await page.screenshot({ path: info.outputPath("summary-save-pending-390x844.png") });
    if (outcome === "length-failed") {
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          if (this.name === "calls" && value.length > 0) throw new DOMException("Forced length write failure", "QuotaExceededError");
          return put.call(this, value, key);
        };
      });
    }
    await page.evaluate(() => (window as any).__releaseSaves());
    if (!wordsFailed) {
      await expect(status).toHaveText("Everything that was said is saved.");
      expect(posts).toBe(0);
      await expect(card.getByTestId("show-everything-said")).toBeVisible();
      await expect(card.getByTestId("summary-save-retry")).toBeVisible();
      expect((await card.getByTestId("summary-save-retry").boundingBox())!.y).toBeCloseTo(before!.y, 0);
      await page.screenshot({ path: info.outputPath(`summary-save-${outcome}-390x844.png`) });
      if (outcome === "length-failed") {
        await card.getByTestId("summary-save-retry").click();
        await expect.poll(() => posts).toBe(1);
      }
      return;
    }
    await expect(card).toContainText("I'm sorry — I couldn't save all of this call on this device, so some of what was said may be missing. I couldn't write a summary.");
    await expect(card.getByRole("button", { name: "Show what I saved" })).toHaveAttribute("data-v5-button", "plain");
    await expect(card.getByTestId("summary-save-retry")).toHaveCount(0);
    expect(posts).toBe(0);
    if (warning) {
      const warningCard = page.getByTestId("verdict-card");
      await expect(warningCard).toHaveAttribute("data-verdict", "stop");
      expect((await warningCard.boundingBox())!.y).toBeLessThan((await card.boundingBox())!.y);
    } else await expect(page.locator('[data-verdict="ok"]')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`summary-save-${outcome}-390x844.png`) });
    await card.getByRole("button", { name: "Show what I saved" }).click();
    await expect(page.getByTestId("saved-full-text")).toContainText(SAMPLE_LINES[0]);
    await expect(page.getByTestId("saved-full-text")).not.toContainText(missing);
    await page.getByTestId("top-bar-back").click();
    await expect(page.getByTestId("call-row-label").first()).toHaveText(warning ? "STOP" : "Not checked");
    await page.getByTestId("call-row").first().click();
    await expect(page.getByTestId("summary-failed-card")).toContainText("I couldn't save all of this call");
    expect(posts).toBe(0);
  });
}
