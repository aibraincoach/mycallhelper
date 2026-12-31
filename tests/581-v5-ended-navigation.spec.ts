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
    (window as any).__restoreSaveNotifications = () => Object.defineProperty(IDBTransaction.prototype,'oncomplete',descriptor);
    (window as any).__releaseSaves = () => {
      (window as any).__restoreSaveNotifications();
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

for (const outcome of ["saved", "length-failed", "words-failed-stop", "words-failed-calm", "words-failed-unchecked", "saved-calm"] as const) {
  test(`V5 saved-call slow save message reflects actual ${outcome} state in place`, async ({ page }, info) => {
    test.setTimeout(55_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    const noCheck = outcome === "words-failed-unchecked";
    if (noCheck) await page.route("**/api/check", route => route.fulfill({ json: { ok: false, error: "unavailable" } }));
    let posts = 0;
    await page.route("**/api/summary", route => {
      posts++;
      return route.fulfill({ json: { ok: true, title: "Recorded", about: ["All the words"], verdict: "stop", reasons: [], todo: [] } });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const warning = outcome !== "words-failed-calm" && outcome !== "saved-calm" && !noCheck;
    if (warning) {
      await say(page, SAMPLE_LINES[4]);
      await expect(page.getByTestId("status-stop")).toBeVisible();
    } else if (noCheck) {
      await expect(page.getByTestId("problem-d")).toBeVisible();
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
    await expect(card.getByTestId("show-everything-said")).toHaveAttribute("data-v5-button", "plain");
    await expect(card.getByTestId("summary-save-retry")).toHaveAttribute("data-v5-button", "plain");
    await expect(card.getByTestId("summary-failed")).toHaveCSS("font-weight", "400");
    expect((await card.boundingBox())!.y).toBeGreaterThan((await page.getByTestId("call-title").boundingBox())!.y);
    expect((await card.boundingBox())!.y).toBeGreaterThan((await page.getByRole("group", { name: "What to show" }).boundingBox())!.y);
    if (warning) expect((await page.getByTestId("verdict-card").boundingBox())!.y).toBeLessThan((await card.boundingBox())!.y);
    else {
      await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText("Checking this call");
      await expect(page.getByTestId("verdict-card")).toContainText("Please wait a moment. I'll show what I found here.");
      await expect(page.getByTestId("verdict-card").getByRole("button")).toHaveCount(0);
    }
    const measureHeld = () => page.evaluate(() => {
      const bounds = (selector: string) => {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        return { top: box.top + scrollY, height: box.height };
      };
      return { card: bounds('[data-testid="verdict-card"]'), title: bounds('[data-testid="call-title"]'),
        date: bounds('[data-testid="call-facts"]'), tabs: bounds('[role="group"][aria-label]') };
    });
    const heldBefore = await measureHeld();
    await expect(page.getByTestId("show-everything-said")).toHaveCount(1);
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
      if (warning) expect((await card.getByTestId("summary-save-retry").boundingBox())!.y).toBeCloseTo(before!.y, 0);
      else {
        await expect(page.getByTestId("verdict-card").getByRole("heading")).not.toHaveText("Checking this call");
        expect(await measureHeld()).toEqual(heldBefore);
      }
      await expect(page.getByTestId("show-everything-said")).toHaveCount(1);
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
    } else {
      await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(noCheck ? "I couldn't check this call" : "I couldn't check all of this call");
      await expect(page.getByTestId("verdict-card")).toContainText(noCheck
        ? "I heard the words, but I couldn't check them for warning signs."
        : "I checked some of this call for warning signs, but I couldn't check all of it.");
      await expect(page.getByTestId("verdict-card").getByRole("button")).toHaveCount(0);
      expect(await measureHeld()).toEqual(heldBefore);
      await expect(page.locator('[data-verdict="ok"]')).toHaveCount(0);
    }
    await expect(page.getByTestId("words-failure-announcement")).toContainText("some of what was said may be missing");
    await page.screenshot({ path: info.outputPath(`summary-save-${outcome}-390x844.png`) });
    await card.getByRole("button", { name: "Show what I saved" }).click();
    await expect(page.getByTestId("saved-full-text")).toContainText(SAMPLE_LINES[0]);
    await expect(page.getByTestId("saved-full-text")).not.toContainText(missing);
    await page.getByTestId("top-bar-back").click();
    await expect(page.getByTestId("call-row-label").first()).toHaveText(warning ? "STOP" : "Not checked");
    await page.getByTestId("call-row").first().click();
    await expect(page.getByTestId("summary-failed-card")).toContainText("I couldn't save all of this call");
    await expect(page.getByTestId("words-failure-announcement")).toContainText("some of what was said may be missing");
    expect(posts).toBe(0);
  });
}

async function failTranscriptPiece(page: import('@playwright/test').Page, marker: string) {
  await page.evaluate(marker => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "calls" && value.fullText?.includes(marker)) throw new DOMException("Forced word write failure", "QuotaExceededError");
      return put.call(this, value, key);
    };
  }, marker);
}

/**
 * Substitute one actual word write with a deferred commit. Keep the app's original
 * transaction completion pending until that commit finishes. Other DB reads are
 * real, and must see only the earlier words while the deferred write is held.
 */
async function deferWordCommit(page: import("@playwright/test").Page, marker: string) {
  await page.evaluate(marker => {
    const put = IDBObjectStore.prototype.put;
    const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
    let delayed: { tx: IDBTransaction; id: string; segment: { at: number; text: string }; complete?: () => void } | undefined;
    IDBObjectStore.prototype.put = function(value, key) {
      if (!delayed && this.name === "calls" && value.fullText?.endsWith(marker)) {
        delayed = { tx: this.transaction, id: value.id, segment: value.segments.at(-1) };
        // Don't write the new words to storage yet.
        return this.get(value.id);
      }
      return put.call(this, value, key);
    };
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true,
      get() { return descriptor.get!.call(this); },
      set(fn: ((this: IDBTransaction, event: Event) => unknown)|null) {
        if (delayed?.tx !== this || !fn) return descriptor.set!.call(this, fn);
        descriptor.set!.call(this, (event: Event) => {
          delayed!.complete = () => fn.call(this, event);
          (window as any).__deferredReady = true;
        });
      },
    });
    (window as any).__releaseSaves = async () => {
      if (!delayed?.complete) throw new Error("Deferred write has not started");
      Object.defineProperty(IDBTransaction.prototype, "oncomplete", descriptor);
      IDBObjectStore.prototype.put = put;
      const { tx, id, segment, complete } = delayed;
      await new Promise<void>((resolve, reject) => {
        const write = tx.db.transaction("calls", "readwrite");
        const store = write.objectStore("calls");
        const request = store.get(id);
        request.onsuccess = () => {
          const record = request.result;
          if (!record) return;
          put.call(store, { ...record, fullText: `${record.fullText} ${segment.text}`, segments: [...record.segments, segment] });
        };
        write.oncomplete = () => resolve();
        write.onabort = write.onerror = () => reject(write.error);
      });
      complete();
    };
  }, marker);
}

for (const outcome of ["laptop-saved", "phone-words-failed"] as const) {
  test(`V5 open transcript refreshes in place after an actual delayed commit: ${outcome}`, async ({ page }) => {
    test.setTimeout(50_000);
    const phone = outcome === "phone-words-failed";
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1366, height: 768 });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    await say(page, SAMPLE_LINES[0]); await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    const marker = "A really late committed sentence.";
    await deferWordCommit(page, marker);
    await say(page, marker);
    await expect.poll(() => page.evaluate(() => (window as any).__deferredReady)).toBe(true);
    if (phone) {
      await failTranscriptPiece(page, "Missing final sentence.");
      await say(page, "Missing final sentence.");
    }
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await page.waitForTimeout(650); await page.getByTestId("after-open").click();
    await expect(page.getByTestId("summary-save-status")).toContainText("still saving", { timeout: 15000 });
    const focus = phone ? page.getByRole("button", { name: "Everything said", exact: true }) : page.getByTestId("call-more");
    if (phone) await focus.click(); else await focus.focus();
    const words = page.getByTestId("saved-full-text");
    await expect(words).toBeVisible();
    await expect(words).not.toContainText(marker);
    expect(await page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id))?.fullText, id)).not.toContain(marker);
    const scroll = await page.evaluate(() => window.scrollY);
    await page.evaluate(() => (window as any).__releaseSaves());
    await expect(words).toContainText(marker);
    if (phone) {
      await expect(words).not.toContainText("Missing final sentence.");
      await expect(page.getByTestId("transcript-save-line")).toHaveText("Some of what was said may be missing. I couldn't save all of it on this device.");
    } else await expect(page.getByTestId("summary-save-status")).toHaveText("Everything that was said is saved.");
    await expect(focus).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(scroll, 0);
  });
}

for (const scenario of ["help-saved", "my-calls-pending", "my-calls-missing-words", "my-calls-summary-fails"] as const) {
  test.describe(scenario, () => {
    if (scenario === "my-calls-summary-fails") test.use({ allowedConsoleErrors: [/^Failed to load resource: the server responded with a status of 503 \(Service Unavailable\)$/] });
  test(`V5 owed summary from ${scenario} uses complete stored words only, once`, async ({ page }, info) => {
    test.setTimeout(55_000);
    await page.setViewportSize(scenario === "help-saved" ? { width: 1366, height: 768 } : { width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    const inputs: string[] = [];
    await page.route("**/api/summary", route => {
      inputs.push(String(route.request().postDataJSON().text));
      if (scenario === "my-calls-summary-fails") return route.fulfill({ status: 503, json: { ok: false, error: "service_unavailable" } });
      return route.fulfill({ json: { ok: true, title: "Complete summary", about: ["All the words"], verdict: "ok", reasons: [], todo: [] } });
    });
    await openScripted(page, { helper: SARAH });
    const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    const marker = "These are the last words of the call.";
    if (scenario === "my-calls-pending") await deferWordCommit(page, marker);
    else await holdSaveCompletion(page);
    if (scenario === "my-calls-missing-words") await failTranscriptPiece(page, marker);
    await say(page, marker);
    if (scenario === "my-calls-pending") await expect.poll(() => page.evaluate(() => (window as any).__deferredReady)).toBe(true);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await page.getByTestId(scenario === "help-saved" ? "top-bar-help" : "top-bar-brand").click();
    if (scenario === "help-saved") {
      await expect(page).toHaveURL(/\/help$/, { timeout: 15000 });
      await page.evaluate(() => (window as any).__releaseSaves());
      await expect.poll(() => page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id))?.length, id)).toBeGreaterThan(0);
      await page.getByTestId("top-bar-my-calls").click();
    }
    await expect(page).toHaveURL(/\/my-calls$/, { timeout: 15000 });
    const callRow = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`));
    await expect(callRow).toBeVisible();
    if (scenario !== "help-saved") {
      await expect(callRow.getByTestId("call-row-label")).toHaveText("Saving…");
      await expect(callRow.getByTestId("call-row-label")).toHaveCSS("color", "rgb(90, 87, 80)");
      await expect(callRow.getByTestId("call-row-label").locator('[class*="statusDot"]')).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("my-calls-saving-row.png"), animations: "disabled" });
    }
    await callRow.click();
    if (scenario !== "help-saved") {
      await expect(page.getByTestId("summary-pending-save")).toBeVisible();
      await expect(page.locator('[data-verdict="ok"]')).toHaveCount(0);
      await expect(page.getByTestId("call-more")).toBeVisible();
      await page.getByTestId("call-more").click();
      const read = page.getByTestId("menu-read-aloud");
      const email = page.getByTestId("email-helper");
      await expect(read).toHaveAttribute("aria-disabled", "true");
      await expect(email).toHaveAttribute("aria-disabled", "true");
      await read.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "I'm still saving this call. Please try again in a moment." })).toBeVisible();
      await page.keyboard.press("Escape");
      expect(inputs).toHaveLength(0);
      await page.evaluate(() => (window as any).__releaseSaves());
    }
    if (scenario === "my-calls-missing-words") {
      await expect(page.getByTestId("summary-failed-card")).toContainText("I couldn't save all of this call");
      expect(inputs).toHaveLength(0);
      await page.getByTestId("top-bar-back").click();
      await expect(callRow.getByTestId("call-row-label")).toHaveText("Not checked");
      await callRow.click();
      await expect(page.getByTestId("summary-failed-card")).toContainText("I couldn't save all of this call");
      expect(inputs).toHaveLength(0);
    } else if (scenario === "my-calls-summary-fails") {
      await expect(page.getByTestId("call-writing")).toHaveCount(0);
      await expect.poll(() => page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id))?.summaryFailed, id)).toBe(true);
      expect(inputs).toHaveLength(1);
      expect(inputs[0]).toContain(marker);
      await page.getByTestId("top-bar-back").click();
      await expect(callRow).toBeVisible();
      await callRow.click();
      await expect(page.getByTestId("call-title")).toBeVisible();
      expect(inputs).toHaveLength(1);
    } else {
      await expect(page.getByTestId("call-title")).toHaveText("Complete summary");
      expect(inputs).toHaveLength(1);
      expect(inputs[0]).toContain(marker);
      await page.getByTestId("top-bar-back").click();
      await expect(callRow).toContainText("Complete summary");
      await callRow.click();
      await expect(page.getByTestId("call-title")).toHaveText("Complete summary");
      expect(inputs).toHaveLength(1);
    }
  });
  });
}

for (const mode of ["single", "all-pending"] as const) {
  test(`V5 deletion clears in-page warning evidence and cannot be undone by a late ${mode} save`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    let summaries = 0;
    await page.route("**/api/summary", route => { summaries++; return route.fulfill({ json: {ok:true,title:"No resurrected call",about:[],verdict:"ok",reasons:[],todo:[]} }); });
    await openScripted(page, { helper: null });
    const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    await say(page, SAMPLE_LINES[0]); await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    if (mode === "all-pending") await holdSaveCompletion(page);
    const missing = "These transcription words were not saved.";
    await failTranscriptPiece(page, missing); await say(page, missing);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    if (mode === "single") {
      await page.waitForTimeout(650); await page.getByTestId("after-open").click();
      await expect(page.getByTestId("summary-failed-card")).toContainText("I couldn't save all of this call");
      // Keep an identical prior SPA history entry so Back can revisit a deleted URL.
      await page.evaluate(() => { history.pushState(history.state, "", location.href); (window as any).__samePage = true; });
      await page.getByTestId("call-more").click(); await page.getByTestId("delete-call").click();
      await page.getByTestId("delete-confirm").click();
      await expect(page).toHaveURL(/\/my-calls$/);
    } else {
      await page.getByTestId("top-bar-brand").click();
      await expect(page).toHaveURL(/\/my-calls$/, { timeout: 15000 });
      const row = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`));
      await expect(row.getByTestId("call-row-label")).toHaveText("STOP");
      await row.click();
      await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "stop");
      await page.getByTestId("top-bar-back").click();
      await page.evaluate(async () => {
        (window as any).__restoreSaveNotifications();
        (window as any).__samePage = true;
        await (window as any).__myCallHelperDb.putCall({ id:"still-running", startTime:new Date().toISOString(), length:0, title:"Still running", about:[], notes:[], fullText:"", verdict:"ok", reasons:[], todoStates:{}, falseAlarm:false, hungUp:false });
      });
      await page.getByTestId("delete-all-calls").click(); await page.getByTestId("delete-all-confirm").click();
      await expect(page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`))).toHaveCount(0);
      await page.evaluate(() => (window as any).__releaseSaves());
      expect(await page.evaluate(() => (window as any).__myCallHelperDb.getCall("still-running"))).toBeTruthy();
    }
    await expect.poll(() => page.evaluate(id => (window as any).__myCallHelperDb.getCall(id), id)).toBeUndefined();
    await page.goBack();
    await expect(page).toHaveURL(/\/call\?id=/);
    expect(await page.evaluate(() => (window as any).__samePage)).toBe(true);
    await expect(page.getByTestId("call-not-found")).toBeVisible();
    await expect(page.getByTestId("verdict-card")).toHaveCount(0);
    await expect(page.getByTestId("summary-failed-card")).toHaveCount(0);
    expect(summaries).toBe(0);
    expect(await page.evaluate(id => (window as any).__myCallHelperDb.getCall(id), id)).toBeUndefined();
  });
}

// Hold the final read, after the summary's STOP record is already committed.
async function holdFinalSummaryReads(page: import("@playwright/test").Page, id: string) {
  await page.evaluate(id => {
    const get = IDBObjectStore.prototype.get;
    const descriptor = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "onsuccess")!;
    const reads = new WeakSet<IDBRequest>();
    const held: Array<() => void> = [];
    IDBObjectStore.prototype.get = function(key) {
      const request = get.call(this, key);
      if (this.name === "calls" && this.transaction.mode === "readonly" && key === id) reads.add(request);
      return request;
    };
    Object.defineProperty(IDBRequest.prototype, "onsuccess", {
      configurable: true,
      get() { return descriptor.get!.call(this); },
      set(fn: ((this: IDBRequest, event: Event) => unknown)|null) {
        if (!fn || !reads.has(this)) return descriptor.set!.call(this, fn);
        descriptor.set!.call(this, (event: Event) => {
          if (this.result?.title === "STOP summary") {
            held.push(() => fn.call(this, event));
            (window as any).__finalReadHeld = true;
          } else fn.call(this, event);
        });
      },
    });
    (window as any).__releaseFinalReads = () => {
      IDBObjectStore.prototype.get = get;
      Object.defineProperty(IDBRequest.prototype, "onsuccess", descriptor);
      for (const release of held.splice(0)) release();
    };
  }, id);
}

for (const phone of [true, false]) {
test(`V5 reopen twice during a held summary keeps the words and never exposes stale calm: ${phone ? "phone" : "laptop"}`, async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1366, height: 768 });
  await routeChecks(page, sampleReply);
  let posts = 0;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/summary", async route => {
    posts++;
    await held;
    await route.fulfill({ json: { ok: true, title: "STOP summary", about: ["The final check raised a warning."], verdict: "stop", reasons: [], todo: [] } });
  });
  await openScripted(page, { helper: SARAH });
  const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
  await say(page, SAMPLE_LINES[0]);
  for (const sentence of ["The meeting is at noon.", "I'll bring the papers.", "The blue folder is at home.",
    "We can speak again tomorrow.", "The bus arrives at two.", "I'll leave the number with you."]) await say(page, sentence);
  await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("after-card")).toBeVisible();
  await page.getByTestId("top-bar-brand").click();
  await expect(page).toHaveURL(/\/my-calls$/);
  const row = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`));
  await row.click();
  await expect.poll(() => posts).toBe(1);
  await expect(page.getByTestId("call-writing")).toHaveText("Writing your summary…");
  // The first view leaves while its request is still in flight. Reopen twice
  // via actual same-page navigation and keep the same request alive.
  for (let opening = 0; opening < 2; opening++) {
    await page.getByTestId("top-bar-brand").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await row.click();
    await expect(page.getByTestId("call-writing")).toBeVisible();
    expect(posts).toBe(1);
  }
  const words = page.getByTestId("saved-full-text");
  const full = page.getByRole("button", { name: "Everything said", exact: true });
  if (phone) {
    await full.click();
    await expect(words).toBeVisible();
    await page.getByRole("button", { name: "Summary", exact: true }).click();
    await expect(page.getByTestId("call-writing")).toBeVisible();
    await full.click();
  }
  await expect(words).toContainText(SAMPLE_LINES[0]);
  await page.screenshot({ path: info.outputPath(phone ? "inline-writing-phone.png" : "inline-writing-laptop.png") });
  await words.locator(".transcript-row").first().evaluate(el => el.scrollIntoView({ block: "center" }));
  if (phone) {
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown", "false");
    await page.screenshot({ path: info.outputPath("inline-writing-phone-reading.png") });
  }
  const anchor = await words.locator(".transcript-row").evaluateAll(rows => {
    const i = rows.findIndex(row => row.getBoundingClientRect().bottom > 72 && row.getBoundingClientRect().top < innerHeight);
    return { i, top: rows[i].getBoundingClientRect().top };
  });
  await holdFinalSummaryReads(page, id);
  if (phone) await page.addStyleTag({ content: '[data-testid="verdict-card"][data-verdict="stop"] { min-height: 520px; }' });
  await page.evaluate(phone => {
    (window as any).__failedCardFlashed = false;
    (window as any).__warningPressGuarded = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="summary-failed-card"]')) (window as any).__failedCardFlashed = true;
      // Force a taller warning only in this test. A new press before 600ms
      // on the moved Summary tab must be cancelled, not take the reader away.
      if (phone && document.querySelector('[data-testid="verdict-card"][data-verdict="stop"]') && !(window as any).__warningPressTested) {
        (window as any).__warningPressTested = true;
        const tab = document.querySelector('[data-call-action="saved-summary-tab"]')!;
        tab.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
        (window as any).__warningPressGuarded = !tab.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  }, phone);
  release();
  await expect.poll(() => page.evaluate(() => (window as any).__finalReadHeld)).toBe(true);
  if (phone) await expect(page.getByTestId("call-writing")).toHaveCount(0);
  else await expect(page.getByTestId("call-writing")).toBeVisible();
  await expect(words).toBeVisible();
  await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "pending");
  await expect(page.getByTestId("call-more")).toBeVisible();
  await expect(page.getByTestId("email-helper")).toHaveCount(0);
  await page.evaluate(() => (window as any).__releaseFinalReads());
  await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "stop");
  await expect(page.getByTestId("call-title")).toHaveText("STOP summary");
  expect(await page.evaluate(() => (window as any).__failedCardFlashed)).toBe(false);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await expect(words).toContainText(SAMPLE_LINES[0]);
  if (phone) {
    await expect(full).toBeFocused();
    const top = await words.locator(".transcript-row").nth(anchor.i).evaluate(el => el.getBoundingClientRect().top);
    expect(Math.abs(top - anchor.top)).toBeLessThanOrEqual(2);
    await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown", "false");
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("main.page")!).clipPath)).toBe("none");
    expect(await page.evaluate(() => (window as any).__warningPressGuarded)).toBe(true);
    await page.waitForTimeout(650);
    await page.getByRole("button", { name: "Summary", exact: true }).click();
    await expect(page.getByRole("button", { name: "Summary", exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  expect(posts).toBe(1);
});
}

for (const warning of [false, true]) {
  test(`V5 persisted lost words survive reload: ${warning ? "partly saved warning" : "all words and notes lost"}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: warning ? 1366 : 390, height: 844 });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
    const lost = "These last words cannot be saved.";
    if (warning) {
      await say(page, SAMPLE_LINES[0]);
      await say(page, SAMPLE_LINES[1]);
      await expect(page.getByTestId("status-careful")).toBeVisible();
    }
    await page.evaluate(({ warning, lost }) => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === "calls" && (warning ? value.fullText?.includes(lost) : !!value.fullText?.trim() || !!value.notes?.length)) {
          throw new DOMException("Test lost words", "QuotaExceededError");
        }
        return put.call(this, value, key);
      };
    }, { warning, lost });
    await say(page, lost);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await page.getByTestId("top-bar-brand").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    const stored = () => page.evaluate(async id => {
      const call = await (window as any).__myCallHelperDb.getCall(id);
      return { checked: call.checked, checkedUpTo: call.checkedUpTo, summaryFailed: call.summaryFailed,
        fullText: call.fullText, notes: call.notes };
    }, id);
    await expect.poll(async () => {
      const call = await stored();
      return [call.checked, call.checkedUpTo, call.summaryFailed];
    }).toEqual([false, 0, true]);
    if (!warning) { expect((await stored()).fullText).toBe(""); expect((await stored()).notes).toEqual([]); }
    else expect((await stored()).fullText).toContain(SAMPLE_LINES[0]);
    const row = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`));
    await page.reload();
    await expect(row.getByTestId("call-row-label")).toHaveText(warning ? "Be careful" : "Not checked");
    await row.click();
    await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(warning ? "Be careful" : "I couldn't check this call");
    await expect(page.getByTestId("summary-failed-card")).toContainText("some of what was said may be missing");
    let sends = 0;
    await page.route("**/api/helper-email", route => { sends++; return route.fulfill({ json: { ok: true } }); });
    await page.evaluate(() => { (window as any).__lostReads = 0; window.speechSynthesis.speak = () => { (window as any).__lostReads++; }; });
    await page.getByTestId("call-more").click();
    const read = page.getByTestId("menu-read-aloud");
    await expect(read).toHaveAttribute("aria-disabled", "true");
    await read.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Some of this call couldn't be saved, so I can't read it aloud." })).toBeVisible();
    const email = page.getByTestId("email-helper");
    await expect(email).toHaveAttribute("aria-disabled", "true");
    await email.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Some of this call couldn't be saved, so I can't email it." })).toBeVisible();
    expect(sends).toBe(0);
    expect(await page.evaluate(() => (window as any).__lostReads)).toBe(0);
    await page.keyboard.press("Escape");
    if (!warning) await page.getByRole("button", { name: "Everything said", exact: true }).click();
    await expect(page.getByTestId("transcript-save-line")).toContainText("Some of what was said may be missing");
    if (warning) await expect(page.getByTestId("saved-full-text")).not.toContainText(lost);
    // Reload controls: absent checked is not the explicit failure marker.
    await page.evaluate(async () => {
      const db = (window as any).__myCallHelperDb;
      const base = { startTime: new Date().toISOString(), length: 60, about: [], notes: [], reasons: [],
        verdict: "ok", todoStates: {}, falseAlarm: false, hungUp: false, summaryFailed: true, checkedUpTo: 0 };
      await db.putCall({ ...base, id: "lost-control-silent", title: "Truly silent", fullText: "" });
      await db.putCall({ ...base, id: "lost-control-unchecked", title: "Old unchecked", fullText: "Hello" });
    });
    await page.goto("/my-calls");
    for (const [controlId, heading] of [["lost-control-silent", "I didn't hear anything"], ["lost-control-unchecked", "I couldn't check this call"]]) {
      const control = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${controlId}"]`));
      await control.click();
      await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(heading);
      await expect(page.getByTestId("words-failure-announcement")).toBeEmpty();
      await page.getByTestId("call-more").click();
      await expect(page.getByTestId("menu-read-aloud")).not.toHaveAttribute("aria-disabled", "true");
      await page.goto("/my-calls");
    }
  });
}

for (const renameTiming of ["while held", "just before completion"] as const) {
  test(`V5 More remains in place and a name set ${renameTiming} wins over the summary`, async ({ page }, info) => {
    test.setTimeout(50_000);
    await page.setViewportSize({ width: renameTiming === "while held" ? 390 : 1366, height: 844 });
    await routeChecks(page, sampleReply);
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let requests = 0;
    await page.route("**/api/summary", async route => {
      requests++;
      await held;
      await route.fulfill({ json: { ok: true, title: "The model title", about: ["Complete call."], verdict: "ok", reasons: [], todo: [] } });
    });
    await openScripted(page, { helper: SARAH });
    const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await page.getByTestId("top-bar-brand").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    const row = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`));
    await row.click();
    await expect.poll(() => requests).toBe(1);
    await expect(page.getByTestId("call-writing")).toHaveText("Writing your summary…");
    const more = page.getByTestId("call-more");
    const position = await more.boundingBox();
    await more.click();
    const read = page.getByTestId("menu-read-aloud");
    const email = page.getByTestId("email-helper");
    await expect(read).toHaveAttribute("aria-disabled", "true");
    await expect(email).toHaveAttribute("aria-disabled", "true");
    await read.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "I'm still writing the summary. Please try again in a moment." })).toBeVisible();
    const gap = await read.evaluate(el => {
      const reason = document.getElementById(el.getAttribute("aria-describedby")!)!;
      return reason.getBoundingClientRect().top - el.getBoundingClientRect().bottom;
    });
    expect(gap).toBeCloseTo(13, 0); // 5px focus ring plus 8px clear.
    await page.screenshot({ path: info.outputPath(renameTiming === "while held" ? "more-writing-phone.png" : "more-writing-laptop.png") });
    await page.getByTestId("change-name").click();
    const name = renameTiming === "while held" ? "My own name during the summary" : "My own name before completion";
    await page.getByTestId("call-title-input").fill(name);
    await page.getByTestId("call-title-save").click();
    await expect(page.getByTestId("call-title")).toHaveText(name);
    expect(await page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id)).title, id)).toBe(name);
    if (renameTiming === "while held") {
      await page.getByTestId("top-bar-brand").click();
      await expect(page).toHaveURL(/\/my-calls$/);
      await row.click();
      await expect(page.getByTestId("call-writing")).toBeVisible();
      await expect(page.getByTestId("call-title")).toHaveText(name);
    }
    await more.click();
    await read.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "I'm still writing the summary. Please try again in a moment." })).toBeVisible();
    release();
    await expect(page.getByTestId("call-writing")).toHaveCount(0);
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "ok");
    await expect(page.getByTestId("call-title")).toHaveText(name);
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(read).not.toHaveAttribute("aria-disabled", "true");
    await expect(email).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("status").filter({ hasText: "I'm still writing the summary. Please try again in a moment." })).toHaveCount(0);
    expect((await more.boundingBox())!.y).toBeCloseTo(position!.y, 0);
    expect(await page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id)).title, id)).toBe(name);
    await page.keyboard.press("Escape");
    await more.click();
    await expect(page.getByRole("status").filter({ hasText: "I'm still writing the summary. Please try again in a moment." })).toHaveCount(0);
    expect(requests).toBe(1);
  });
}

test("V5 Delete works while the summary is held and its late result cannot resurrect the call", async ({ page }) => {
  await routeChecks(page, sampleReply);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let requests = 0, finished = false;
  await page.route("**/api/summary", async route => {
    requests++;
    await held;
    await route.fulfill({ json: { ok: true, title: "Late title", about: [], verdict: "ok", reasons: [], todo: [] } });
    finished = true;
  });
  await openScripted(page);
  const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("after-card")).toBeVisible();
  await page.getByTestId("top-bar-brand").click();
  await expect(page).toHaveURL(/\/my-calls$/);
  const row = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`));
  await row.click();
  await expect.poll(() => requests).toBe(1);
  await expect(page.getByTestId("call-writing")).toBeVisible();
  await page.getByTestId("call-more").click();
  await page.getByTestId("delete-call").click();
  await page.getByTestId("delete-confirm").click();
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(row).toHaveCount(0);
  release();
  await expect.poll(() => finished).toBe(true);
  await page.reload();
  await expect(row).toHaveCount(0);
  expect(await page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id)) == null, id)).toBe(true);
  expect(requests).toBe(1);
});

for (const size of [{ width: 768, height: 1024 }, { width: 1366, height: 768 }]) {
  test(`V5 calm saved layout stays fixed through saving, writing and result at ${size.width}`, async ({ page }) => {
    test.setTimeout(50_000);
    await page.setViewportSize(size);
    await routeChecks(page, sampleReply);
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let posts = 0;
    await page.route("**/api/summary", async route => {
      posts++;
      await held;
      await route.fulfill({ json: { ok: true, title: "Doctor", about: ["A calm call."], verdict: "ok", reasons: [], todo: [] } });
    });
    await openScripted(page, { helper: SARAH });
    const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    await holdSaveCompletion(page);
    await say(page, "The appointment is tomorrow.");
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await page.getByTestId("top-bar-brand").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`)).click();
    await expect(page.getByTestId("summary-pending-save")).toBeVisible();
    await expect(page.getByTestId("call-more")).toBeVisible();
    if (size.width === 768) await page.getByRole("button", { name: "Everything said", exact: true }).click();
    await expect(page.getByTestId("transcript-save-line")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const measure = () => page.evaluate(() => {
      const bounds = (selector: string) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const box = el.getBoundingClientRect();
        return { x: box.x, y: box.y, height: box.height };
      };
      return { title: bounds('[data-testid="call-title"]'), date: bounds('[data-testid="call-facts"]'),
        more: bounds('[data-testid="call-more"]'), card: bounds('[data-testid="verdict-card"]'),
        tabs: bounds('[role="group"][aria-label]'), firstWords: bounds('.transcript-row'), scroll: scrollY };
    });
    const saving = await measure();
    expect(saving.scroll).toBe(0);
    expect(saving.firstWords).not.toBeNull();
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "I'm still saving this call. Please try again in a moment." })).toBeVisible();
    await page.evaluate(() => (window as any).__releaseSaves());
    await expect.poll(() => posts).toBe(1);
    await expect(page.getByTestId("transcript-save-line")).toHaveCount(0);
    await expect(page.getByTestId("call-more")).toBeVisible();
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "pending");
    await expect(page.getByRole("status").filter({ hasText: "I'm still writing the summary. Please try again in a moment." })).toBeVisible();
    const writing = await measure();
    release();
    await expect(page.getByTestId("call-title")).toHaveText("Doctor");
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "ok");
    await expect(page.getByRole("status").filter({ hasText: "I'm still writing the summary. Please try again in a moment." })).toHaveCount(0);
    const result = await measure();
    console.log("CALM FIXED", size.width, JSON.stringify({ saving, writing, result }));
    expect(writing).toEqual(saving);
    expect(result).toEqual(saving);
    expect(posts).toBe(1);
  });
}

for (const explicit of [false, true]) {
test(`V5 a two-line summary title guards moved tabs and keeps the words in place (${explicit ? "Open now" : "My calls"})`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const longTitle = "The phone company called";
  await page.route("**/api/summary", async route => {
    await held;
    await route.fulfill({ json: { ok: true, title: longTitle, about: ["A calm call."], verdict: "ok", reasons: [], todo: [] } });
  });
  await openScripted(page, { helper: SARAH });
  const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
  await say(page, SAMPLE_LINES[0]);
  for (const line of ["The appointment is tomorrow.", "I'll bring the papers.", "The blue folder is at home.", "The train arrives at two."]) await say(page, line);
  await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("after-card")).toBeVisible();
  if (explicit) {
    await page.waitForTimeout(650);
    await page.getByTestId("after-open").click();
  } else {
    await page.getByTestId("top-bar-brand").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`)).click();
  }
  await expect(page.getByTestId("call-writing")).toBeVisible();
  const full = page.getByRole("button", { name: "Everything said", exact: true });
  await full.click();
  const words = page.getByTestId("saved-full-text");
  await expect(words).toBeVisible();
  await words.locator(".transcript-row").first().evaluate(el => el.scrollIntoView({ block: "center" }));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const before = await page.evaluate(() => {
    const title = document.querySelector('[data-testid="call-title"]')!;
    const tab = document.querySelector('[data-call-action="saved-summary-tab"]')!;
    const rows = [...document.querySelectorAll('.transcript-row')];
    const index = rows.findIndex(row => row.getBoundingClientRect().bottom > 72 && row.getBoundingClientRect().top < innerHeight);
    return { title: title.getBoundingClientRect().height, tab: tab.getBoundingClientRect().top + scrollY,
      index, word: rows[index].getBoundingClientRect().top };
  });
  await page.evaluate(title => {
    (window as any).__titlePressGuarded = null;
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-testid="call-title"]')?.textContent !== title) return;
      const button = document.querySelector('[data-call-action="saved-summary-tab"]')!;
      button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      (window as any).__titlePressGuarded = !button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }, longTitle);
  await page.evaluate(()=>{
    const frames:any[]=[];
    (window as any).__summaryFrames=frames;
    let n=0;
    const sample=()=>{
      const row=document.querySelector(".transcript-row");
      const title=document.querySelector('[data-testid="call-title"]');
      frames.push({title:title?.textContent,top:row?.getBoundingClientRect().top,y:scrollY,height:document.documentElement.scrollHeight});
      if(++n<90) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  release();
  await expect(page.getByTestId("call-title")).toHaveText(longTitle);
  expect(await page.evaluate(() => (window as any).__titlePressGuarded)).toBe(true);
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(full).toBeFocused();
  const after = await page.evaluate(index => {
    const title = document.querySelector('[data-testid="call-title"]')!;
    const tab = document.querySelector('[data-call-action="saved-summary-tab"]')!;
    return { title: title.getBoundingClientRect().height, tab: tab.getBoundingClientRect().top + scrollY,
      word: document.querySelectorAll('.transcript-row')[index].getBoundingClientRect().top };
  }, before.index);
  const frames=await page.evaluate(()=> (window as any).__summaryFrames as {title:string;top:number;y:number;height:number}[]);
  console.log("TWO LINE TITLE", JSON.stringify({ before, after, frames }));
  for(const frame of frames) expect(Math.abs(frame.top-before.word)).toBeLessThanOrEqual(0.5);
  expect(after.title).toBeCloseTo(before.title * 2, 0);
  expect(after.tab - before.tab).toBeCloseTo(after.title - before.title, 0);
  expect(after.word).toBeCloseTo(before.word, 0);
  await page.waitForTimeout(650);
  await page.getByRole("button", { name: "Summary", exact: true }).click();
  await expect(page.getByRole("button", { name: "Summary", exact: true })).toHaveAttribute("aria-pressed", "true");
});
}

for (const scenario of [
  { width: 390, height: 844, step: 0, exit: "countdown" },
  { width: 320, height: 568, step: 4, exit: "countdown" },
  { width: 1366, height: 768, step: 0, exit: "countdown" },
  { width: 390, height: 844, step: 0, exit: "open" },
  { width: 390, height: 844, step: 0, exit: "late-stop" },
] as const) {
  test(`V5 explicit ${scenario.exit} opens the saved page from its first frame at ${scenario.width}`, async ({ page }, info) => {
    test.setTimeout(45_000);
    await page.setViewportSize({ width: scenario.width, height: scenario.height });
    const { seedSettings } = await import("./helpers");
    await seedSettings(page, { textStep: scenario.step, contrast: "normal" });
    await routeChecks(page, sampleReply);
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let posts = 0;
    await page.route("**/api/summary", async route => {
      posts++;
      await held;
      await route.fulfill({ json: { ok: true, title: "Doctor", about: ["Complete call."], verdict: "ok", reasons: [], todo: [] } });
    });
    let releaseCheck!: () => void;
    if (scenario.exit === "late-stop") {
      const check = new Promise<void>(resolve => { releaseCheck = resolve; });
      await page.route("**/api/check", async route => {
        if (String(route.request().postDataJSON()?.text).includes("Read me the code")) await check;
        await route.fallback();
      });
    }
    await openScripted(page);
    const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    if (scenario.exit === "late-stop") {
      await say(page, SAMPLE_LINES[4]);
      await holdSaveCompletion(page);
    }
    await page.evaluate(phone => {
      const first = { observed: false, bad: false };
      (window as any).__explicitFirstFrame = first;
      new MutationObserver(() => {
        const root = document.querySelector('[data-testid="call-summary"]');
        const writing = document.querySelector('[data-testid="call-writing"]');
        if (!root && !writing) return;
        first.observed = true;
        if (!root || !root.querySelector('[data-testid="call-more"]') || !root.querySelector('[data-testid="call-title"]') ||
            !root.querySelector('[data-testid="call-facts"]') || !root.querySelector('[data-testid="verdict-card"]') ||
            (phone && !root.querySelector('[data-testid="saved-call-navigation"]'))) first.bad = true;
      }).observe(document.body, { childList: true, subtree: true });
    }, scenario.width < 600);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    if (scenario.exit === "late-stop") {
      releaseCheck();
      await expect(page.getByTestId("status-stop")).toBeVisible();
      await page.waitForTimeout(650);
      await page.getByTestId("after-see").click();
    } else if (scenario.exit === "open") {
      await page.waitForTimeout(650);
      await page.getByTestId("after-open").click();
    }
    await expect(page.getByTestId("call-writing")).toHaveText("Writing your summary…", { timeout: 15000 });
    await expect(page.getByTestId("summary-spinner")).toHaveCount(0);
    await expect(page.getByTestId("call-more")).toBeVisible();
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", scenario.exit === "late-stop" ? "stop" : "pending");
    await expect(page.getByTestId("call-writing")).toHaveAttribute("role", "status");
    expect(await page.evaluate(() => (window as any).__explicitFirstFrame)).toEqual({ observed: true, bad: false });
    if (scenario.exit === "countdown") await page.screenshot({ path: info.outputPath(`explicit-writing-${scenario.width}x${scenario.height}-${100 + scenario.step * 25}.png`) });
    if (scenario.exit === "late-stop") {
      expect(posts).toBe(0);
      await page.evaluate(() => (window as any).__releaseSaves());
    }
    await expect.poll(() => posts).toBe(1);
    if (scenario.exit === "open") {
      await page.getByTestId("top-bar-brand").click();
      await expect(page).toHaveURL(/\/my-calls$/);
      await page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`)).click();
      await expect(page.getByTestId("call-writing")).toBeVisible();
      expect(posts).toBe(1);
    }
    release();
    await expect(page.getByTestId("call-title")).toHaveText("Doctor");
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", scenario.exit === "late-stop" ? "stop" : "ok");
    expect(posts).toBe(1);
  });
}

test("V5 sample slow save, rename and Try again keeps the name and one summary request on reopen", async ({ page }, info) => {
  test.setTimeout(55_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let posts = 0;
  await page.route("**/api/summary", async route => {
    posts++;
    await held;
    await route.fulfill({ json: { ok: true, title: "Model sample name", about: ["Practice words."], verdict: "stop", reasons: [], todo: [] } });
  });
  await page.goto("/listening?demoSample=1&audioSource=script");
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(() => !!(window as any).__myCallHelperScript);
  const id = (await page.evaluate(() => sessionStorage.getItem("mch.activeCall")))!;
  await say(page, SAMPLE_LINES[0]); await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await holdSaveCompletion(page);
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("after-card")).toBeVisible();
  await page.waitForTimeout(650);
  await page.getByTestId("after-open").click();
  await expect(page.getByTestId("practice-bar")).toBeVisible();
  await expect(page.getByTestId("summary-save-retry")).toBeVisible({ timeout: 15000 });
  await page.getByTestId("call-more").click();
  await page.getByTestId("change-name").click();
  await page.getByTestId("call-title-input").fill("My practice name");
  // Restore the hook for new writes so the name can commit while the
  // ending save still awaits its original held notifications.
  await page.evaluate(() => (window as any).__restoreSaveNotifications());
  await page.getByTestId("call-title-save").click();
  await expect(page.getByTestId("call-title")).toHaveText("My practice name");
  await expect(page.getByTestId("summary-save-status")).toContainText("still saving");
  await page.evaluate(() => (window as any).__releaseSaves());
  await page.getByTestId("summary-save-retry").click();
  await expect(page.getByTestId("call-writing")).toHaveText("Writing your summary…");
  await expect(page.getByTestId("practice-bar")).toContainText("That was a practice call");
  await expect(page.getByTestId("call-more")).toBeVisible();
  await page.screenshot({ path: info.outputPath("sample-writing-390x844-100.png") });
  await expect.poll(() => posts).toBe(1);
  await page.getByTestId("top-bar-brand").click();
  await expect(page).toHaveURL(/\/my-calls$/);
  const row = page.getByTestId("call-row").and(page.locator(`[href="/call?id=${id}"]`));
  await row.click();
  await expect(page.getByTestId("call-writing")).toBeVisible();
  await expect(page.getByTestId("call-title")).toHaveText("My practice name");
  release();
  await expect(page.getByTestId("call-writing")).toHaveCount(0);
  await expect(page.getByTestId("call-title")).toHaveText("My practice name");
  expect(await page.evaluate(async id => (await (window as any).__myCallHelperDb.getCall(id)).title, id)).toBe("My practice name");
  expect(posts).toBe(1);
  await page.getByTestId("top-bar-brand").click();
  await row.click();
  await expect(page.getByTestId("call-title")).toHaveText("My practice name");
  expect(posts).toBe(1);
});

for (const [lang, defaultName] of [["fr", "Appel d'exemple"], ["es", "Llamada de ejemplo"]] as const) {
  test(`V5 sample summary compares the default title in the call's ${lang} language`, async ({ page }) => {
    let posts = 0;
    await page.route("**/api/summary", route => {
      posts++;
      return route.fulfill({ json: { ok: true, title: "Model name", about: ["Practice words."], verdict: "ok", reasons: [], todo: [] } });
    });
    await page.goto("/my-calls");
    await page.evaluate(async ({ lang, defaultName }) => {
      const db = (window as any).__myCallHelperDb;
      const base = { startTime: new Date().toISOString(), length: 60, fullText: "Sample words", about: [], notes: [], reasons: [],
        verdict: "ok", todoStates: {}, falseAlarm: false, hungUp: true, demo: true, lang };
      await db.putCall({ ...base, id: "default-sample", title: defaultName });
      await db.putCall({ ...base, id: "named-sample", title: "My practice name" });
    }, { lang, defaultName });
    await page.goto("/call?id=default-sample&writing=1");
    await expect(page.getByTestId("call-title")).toHaveText("Model name");
    await page.goto("/call?id=named-sample&writing=1");
    await expect(page.getByTestId("call-writing")).toHaveCount(0);
    await expect.poll(() => posts).toBe(2);
    await expect(page.getByTestId("call-title")).toHaveText("My practice name");
    await expect.poll(() => page.evaluate(async () => (await (window as any).__myCallHelperDb.getCall("named-sample")).about.length)).toBe(1);
    expect(await page.evaluate(async () => (await (window as any).__myCallHelperDb.getCall("named-sample")).title)).toBe("My practice name");
    await page.goto("/call?id=named-sample");
    await expect(page.getByTestId("call-title")).toHaveText("My practice name");
    expect(posts).toBe(2);
  });
}
