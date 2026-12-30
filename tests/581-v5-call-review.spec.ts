import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from "./fixtures";
import { SUPERSEDE_AFTER_MS } from "../lib/listening/check-client";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

test.use({ allowedConsoleErrors: [/503|Failed to load resource/] });

test("V5 Help traps Shift+Tab and returns focus after sound comes back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { reminder: true });
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet.getByRole("heading")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(sheet.getByRole("button", { name: "Back to the call" })).toBeFocused();
  await page.evaluate(() => window.__myCallHelperScript!.hearing("hearing"));
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("recording-reminder").getByRole("heading")).toBeFocused();
});

test("V5 Help closes onto new warning heading, even when quiet continues", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page);
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful").getByRole("heading")).toBeFocused();
  await expect(sheet).toHaveCount(0);
});

for (const warning of ["careful"] as const) {
  test(`V5 check-only outage under ${warning}, retry check and announce recovery`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let failing = false;
    let checks = 0;
    await routeChecks(page, text => {
      const reply = sampleReply(text);
      // STOP without heard proof can still request the exact quote.
      return String(warning) === "stop" && reply.level === "stop" ? { ...reply, reasons: reply.reasons?.map(r => ({ ...r, quote: "" })) } : reply;
    });
    await page.route("**/api/check", async route => {
      checks++;
      if (failing) await route.fulfill({ status: 503, body: '{"ok":false,"error":"unavailable"}' });
      else await route.fallback();
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    const card = page.getByTestId(`status-${warning}`);
    await expect(card).toBeVisible();
    const words = await card.innerText();
    failing = true;
    await say(page, "Please tell me what my account number is.");
    await expect(page.getByTestId("listening-status")).toHaveText("Not checking", { timeout: 15_000 });
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Something went wrong on our side");
    await expect(page.getByTestId("listening-timer")).toHaveCount(0);
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", "d");
    const row = page.getByTestId("not-checking-row");
    await expect(row).toContainText("I've stopped checking for warning signs");
    await expect(row).toContainText("I can still hear the call, but I can't warn you right now. Please be careful.");
    await expectRecoveryMarkOnFirstLine(row);
    expect(await card.innerText()).toBe(words);
    const previous = checks;
    failing = false;
    await page.getByTestId("not-checking-try-again").click();
    await expect.poll(() => checks).toBeGreaterThan(previous);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Listening");
    await expect(page.getByTestId("listening-timer")).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(card).toBeVisible();
  });
}

for (const size of [{width:390,height:844},{width:844,height:390}]) for (const replyLevel of ["ok", "stop"] as const) {
  test(`V5 ordinary check fails after earlier STOP; explicit retry ${replyLevel} preserves the warning and one email at ${size.width}`, async ({ page }) => {
    test.setTimeout(45_000);
    await page.setViewportSize(size);
    const marker = "The last words before the earlier warning appears.";
    let releaseStop!: () => void;
    let releaseFailure!: () => void;
    const heldStop = new Promise<void>(resolve => { releaseStop = resolve; });
    const heldFailure = new Promise<void>(resolve => { releaseFailure = resolve; });
    let stopRequest = false;
    let markerRequests = 0;
    let retry = false;
    let posts = 0;
    await routeChecks(page, sampleReply);
    await page.route("**/api/helper-email", route => {
      posts++;
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true,"id":"test"}' });
    });
    await page.route("**/api/check", async route => {
      const body = route.request().postDataJSON();
      if (String(body.text).includes(marker)) {
        markerRequests++;
        if (retry) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok:true, seq:body.seq, level:replyLevel, notes:["Do not replace the warning"], reasons:[{ quote:marker, why:"This must not replace the existing reason." }], highlight:0 }) });
        await heldFailure;
        return route.fulfill({ status: 503, contentType: "application/json", body: '{"ok":false,"error":"unavailable"}' });
      }
      if (String(body.text).includes("Read me the code")) { stopRequest = true; await heldStop; }
      await route.fallback();
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    await say(page, SAMPLE_LINES[4]);
    await expect.poll(() => stopRequest).toBe(true);
    await page.waitForTimeout(SUPERSEDE_AFTER_MS + 200);
    await say(page, marker);
    await expect.poll(() => markerRequests).toBe(1);
    releaseStop();
    const card = page.getByTestId("status-stop");
    await expect(card).toBeVisible();
    await expect.poll(() => posts).toBe(1);
    await expect(page.getByTestId("stop-quote")).toBeVisible();
    const reason = await page.getByTestId("stop-why").innerText();
    const quote = await page.getByTestId("stop-quote").innerText();
    releaseFailure();
    await expect(page.getByTestId("listening-status")).toHaveText("Not checking");
    await expect(page.getByTestId("not-checking-row")).toBeVisible();
    await expectRecoveryMarkOnFirstLine(page.getByTestId("not-checking-row"));
    retry = true;
    await page.getByTestId("not-checking-try-again").click();
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Listening");
    await expect(page.getByTestId("not-checking-row")).toHaveCount(0);
    await expect(card).toBeVisible();
    await expect(page.getByTestId("stop-why")).toHaveText(reason);
    await expect(page.getByTestId("stop-quote")).toHaveText(quote);
    await page.waitForTimeout(3000);
    expect(markerRequests).toBe(2);
    expect(posts).toBe(1);
  });
}

for (const size of [{ width: 1366, height: 568 },{ width: 1024, height: 600 }]) for (const helper of [SARAH, null]) {
  test(`V5 200% short laptop STOP fully shows both headings ${size.width}x${size.height} ${helper ? "with" : "without"} helper`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[4]);
    const card = page.getByTestId("status-stop");
    await expect(card).toBeVisible();
    const fit = await card.evaluate(el => {
      const view = el.closest(".v5-status-scroll")!.getBoundingClientRect();
      const stop = el.querySelector(".stop-word")!.getBoundingClientRect();
      const line = el.querySelector(".stop-line")!.getBoundingClientRect();
      return { top: view.top, bottom: view.bottom, stopTop: stop.top, instructionBottom: line.bottom, wordSize: getComputedStyle(el.querySelector(".stop-word")!).fontSize };
    });
    await page.screenshot({ path: testInfo.outputPath(`short-laptop-stop-${helper ? "helper" : "no-helper"}-${size.width}x${size.height}-200.png`) });
    expect(fit.stopTop).toBeGreaterThanOrEqual(fit.top);
    console.log("SHORT LAPTOP", JSON.stringify({ size, helper: !!helper, ...fit, spare:fit.bottom-fit.instructionBottom }));
    expect(fit.wordSize).toBe("80px");
    expect(fit.bottom - fit.instructionBottom, JSON.stringify(fit)).toBeGreaterThanOrEqual(16);
    await expect(card.getByTestId("stop-call")).toHaveCount(helper ? 1 : 0);
    await expect(page.getByTestId("i-hung-up")).toBeInViewport({ ratio: 0.99 });
  });
}

for(const kind of ['check','c','f'] as const) {
  test(`V5 announces both failed ${kind} retry presses`, async ({page}) => {
    test.setTimeout(45_000);
    await page.setViewportSize({width:390,height:844});
    let failing=false;
    await routeChecks(page,sampleReply);
    await page.route('**/api/check',route=>failing?route.fulfill({status:503,body:'{"ok":false}'}):route.fallback());
    await openScripted(page);
    await say(page,SAMPLE_LINES[0]);
    await say(page,SAMPLE_LINES[1]);
    await expect(page.getByTestId('status-careful')).toBeVisible();
    if(kind==='check'){
      failing=true;await say(page,'Please tell me what my account number is.');
    } else if(kind==='c') {
      await page.evaluate(()=>{
        Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
        window.__myCallHelperScriptConnect=()=>Promise.reject(new Error('fake reconnect rejected'));
        window.__myCallHelperScript!.problem('c');
      });
    } else {
      await page.evaluate(()=>window.__myCallHelperScript!.micStopped());
    }
    const status=kind==='check'?'Not checking':'Not listening';
    await expect(page.getByTestId('listening-status')).toHaveText(status,{timeout:15000});
    const retryStatus=page.getByTestId(kind==='check'?'listening-retry-status':'listening-problem-status');
    const announced=kind==='f'?'The microphone stopped':kind==='c'?"I've lost the internet connection":'Something went wrong on our side';
    await expect(retryStatus).toHaveText(kind==='check'?'':announced,{timeout:2000});
    await retryStatus.evaluate(el=>{
      (window as any).__retryAnnouncements=[];
      new MutationObserver(()=>((window as any).__retryAnnouncements as string[]).push(el.textContent??'')).observe(el,{subtree:true,childList:true,characterData:true});
    });
    for(let press=1;press<=2;press++){
      const button=page.getByTestId(kind==='check'?'not-checking-try-again':'not-hearing-try-again');
      await expect(button).toBeVisible();
      await button.click();
      await expect.poll(()=>page.evaluate(status=>((window as any).__retryAnnouncements as string[]).filter(v=>v===status).length,announced),{timeout:15000}).toBe(press);
      await expect(retryStatus).toHaveText(announced);
      await expect(page.getByTestId('listening-status')).toHaveText(status);
    }
    expect(await page.evaluate(value=>((window as any).__retryAnnouncements as string[]).includes(value),kind==='check'?'':'Reconnecting…')).toBe(true);
  });
}

for(const action of ['listening-try-again','start-again','stop-call','said-it'] as const) {
  test(`V5 focus goes to the current heading when ${action} leaves the upper slot`, async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH,reminder:action==='said-it'});
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId('note').last()).toBeVisible();
    if(action==='listening-try-again') await page.evaluate(()=>window.__myCallHelperScript!.problem('d'));
    if(action==='start-again') await page.evaluate(()=>window.__myCallHelperScript!.closed());
    if(action==='stop-call') {await say(page,SAMPLE_LINES[4]);await expect(page.getByTestId('status-stop')).toBeVisible();}
    const button=page.getByTestId(action);
    await expect(button).toBeVisible();await page.waitForTimeout(650);await button.focus();
    if(action==='stop-call') await page.getByTestId('false-alarm').evaluate(el=>(el as HTMLElement).click());
    else await page.keyboard.press('Enter');
    const card=page.getByTestId('tip-card');
    await expect(card).toBeVisible();
    await expect(card.getByRole('heading')).toBeFocused();
    await expect(page.getByTestId('stop-listening')).not.toBeFocused();
  });
}

for(const size of [{width:390,height:844},{width:844,height:390}]) {
  for(const warning of ['careful','stop'] as const) {
    test(`V5 real reconnect shows Reconnecting during ${warning} at ${size.width}`,async({page})=>{
      test.setTimeout(45_000);
      await page.setViewportSize(size);
      const {installFakeCall,routeFakeCall,openRealListening,hear,setConnection}=await import('./73-real-path');
      await installFakeCall(page);await routeFakeCall(page,sampleReply);await openRealListening(page);
      await page.waitForTimeout(650);await page.getByTestId('said-it').click();
      await hear(page,SAMPLE_LINES[0]);await hear(page,warning==='stop'?SAMPLE_LINES[4]:SAMPLE_LINES[1]);
      const card=page.getByTestId(`status-${warning}`);await expect(card).toBeVisible();const words=await card.textContent();
      let release!:()=>void;const hold=new Promise<void>(r=>{release=r;});
      if(warning==='stop'){
        await page.evaluate(()=>{const f=(window as any).__fake;const track=f.tracks.at(-1);track.stop();track.dispatchEvent(new Event('ended'));});
        await page.evaluate(()=>{
          const open=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          const hold=new Promise<void>(r=>{(window as any).__releaseMic=r;});
          navigator.mediaDevices.getUserMedia=async constraints=>{await hold;return open(constraints);};
        });
      } else {
        await setConnection(page,'failed');
        await page.route('**/api/transcription/secret',async route=>{await hold;await route.fallback();});
      }
      await expect(page.getByTestId('listening-status')).toHaveText('Not listening');
      await page.getByTestId('not-hearing-try-again').click();
      await expect(page.getByTestId('listening-status')).toHaveText('Reconnecting…',{timeout:3000});
      await expect(page.getByTestId('listening-timer')).toHaveCount(0);expect(await card.textContent()).toBe(words);
      if(warning==='stop') await page.evaluate(()=>(window as any).__releaseMic());else release();
      await expect(page.getByTestId('listening-timer')).toBeVisible();expect(await card.textContent()).toBe(words);
    });
  }
  for(const warning of ['calm','stop'] as const) {
    test(`V5 reconnect with no new words does not falsely stop checking ${warning} at ${size.width}`,async({page})=>{
      await page.setViewportSize(size);await page.clock.install();await routeChecks(page,sampleReply);
      await openScripted(page);await say(page,SAMPLE_LINES[0]);await expect(page.getByTestId('tip-card').getByRole('heading')).toHaveText('No warning signs yet');
      if(warning==='stop'){
        await say(page,SAMPLE_LINES[4]);await expect(page.getByTestId('status-stop')).toBeVisible();
        const id=await page.evaluate(()=>sessionStorage.getItem('mch.activeCall'));
        await expect.poll(()=>page.evaluate(async id=>(await (window as any).__myCallHelperDb.getCall(id))?.verdict,id)).toBe('stop');
        await page.reload();await expect(page.getByTestId('status-stop')).toBeVisible();
      }else{
        await page.evaluate(()=>window.__myCallHelperScript!.problem('c'));
        await expect(page.getByTestId('listening-try-again')).toBeVisible();await page.waitForTimeout(650);await page.getByTestId('listening-try-again').click();
        await expect(page.getByTestId('problem-c')).toHaveCount(0);
      }
      await expect(page.getByTestId('listening-timer')).toBeVisible();
      await page.clock.fastForward(21_000);
      await expect(page.getByTestId('listening-problem-status')).toHaveText('Listening',{timeout:1000});
      await expect(page.getByTestId('listening-timer')).toBeVisible();
      await expect(page.getByTestId('not-checking-row')).toHaveCount(0);
      if(warning==='calm')await expect(page.getByTestId('tip-card').getByRole('heading')).toHaveText('Checking…');
    });
  }
}

async function expectRecoveryMarkOnFirstLine(row: import('@playwright/test').Locator) {
  const positions=await row.locator('.v5-recovery-label').evaluate(el=>{const mark=el.querySelector('.v5-recovery-mark')!.getBoundingClientRect();const label=el.querySelector('strong')!;const text=label.getBoundingClientRect();return {gap:text.left-mark.right,markTop:mark.top,textTop:text.top,lineHeight:parseFloat(getComputedStyle(label).lineHeight)};});
  expect(positions.gap).toBeCloseTo(8,0);
  expect(positions.markTop).toBeGreaterThanOrEqual(positions.textTop-1);
  expect(positions.markTop).toBeLessThan(positions.textTop+positions.lineHeight);
}
for(const size of [{width:390,height:844,step:0},{width:320,height:568,step:4}]) test(`V5 warning hearing recovery mark stays beside first line ${size.width}`,async({page})=>{
  await page.setViewportSize(size);await seedSettings(page,{textStep:size.step,contrast:'normal'});await routeChecks(page,sampleReply);
  await openScripted(page);await say(page,SAMPLE_LINES[0]);await say(page,SAMPLE_LINES[1]);
  await expect(page.getByTestId('status-careful')).toBeVisible();
  await page.evaluate(()=>window.__myCallHelperScript!.hearing('quiet'));
  const row=page.getByTestId('not-hearing');await expect(row).toBeVisible();await expectRecoveryMarkOnFirstLine(row);
});

test("V5 live Help and Text size sheets fit 320x568 at 200% and their choices remain reachable", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page);
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  expect((await sheet.boundingBox())!.width).toBeCloseTo(320, 0);
  await expect(sheet.getByRole("button", { name: "Back to the call" })).toBeInViewport();
  const more = sheet.getByTestId("more-below").getByRole("button", { includeHidden: true });
  await expect(more).toBeVisible();
  const indent = await sheet.locator("ol li").first().evaluate(el => {
    const frame = el.closest('[data-testid="listening-help-sheet"]')!.getBoundingClientRect();
    const number = el.firstElementChild!.getBoundingClientRect();
    const words = el.lastElementChild!.getBoundingClientRect();
    return { padding: number.left - frame.left, gap: words.left - number.right };
  });
  expect(indent.padding).toBeGreaterThanOrEqual(16);
  expect(indent.gap).toBeCloseTo(8, 0);
  await page.screenshot({ path: info.outputPath("live-help-320x568-200.png") });
  await more.click();
  await expect.poll(() => sheet.getByTestId("help-scroll").evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(sheet.getByTestId("more-below")).toHaveAttribute("data-shown", "false");
  await sheet.getByRole("button", { name: "Back to the call" }).click();
  await page.getByRole("button", { name: "Text size" }).click();
  const text = page.getByRole("dialog");
  await expect(text).toBeVisible();
  expect((await text.boundingBox())!.width).toBeGreaterThan(300);
  await expect(text.getByTestId("display-close")).toBeVisible();
  await text.getByTestId("display-close").click();
  await expect(text).not.toBeVisible();
});

for(const kind of ["c","d","f"] as const) {
  test(`recovered failed check retry announces new ${kind} once`, async ({page})=>{
    await page.setViewportSize({width:390,height:844});
    let failing=false;
    await routeChecks(page,sampleReply);
    await page.route("**/api/check",route=>failing?route.fulfill({status:503,body:'{"ok":false}'}):route.fallback());
    await openScripted(page);
    await say(page,SAMPLE_LINES[0]);
    failing=true;
    await say(page,"Please confirm your name.");
    await expect(page.getByTestId("problem-d")).toBeVisible({timeout:15000});
    await page.getByTestId("listening-try-again").click();
    await expect(page.getByTestId("listening-try-again")).toBeEnabled({timeout:15000});
    failing=false;
    await say(page,"Here is another ordinary sentence.");
    await expect(page.getByTestId("problem-d")).toHaveCount(0,{timeout:15000});
    await page.evaluate(kind=>{
      if(kind==="f")window.__myCallHelperScript!.micStopped();
      else window.__myCallHelperScript!.problem(kind);
    },kind);
    const problem=page.getByTestId(`problem-${kind}`);
    await expect(problem).toBeVisible();
    const title=await problem.getByRole("heading").innerText();
    await expect(page.getByTestId("listening-problem-status")).not.toHaveText(title);
    await expect(problem).not.toContainText("It didn't start again");
  });
}
for(const size of [{width:320,height:568},{width:820,height:600},{width:1366,height:480}]) {
  test(`replacement problem returns to top ${size.width}x${size.height}`,async({page})=>{
    await page.setViewportSize(size);
    await seedSettings(page,{textStep:4,contrast:"normal"});
    await routeChecks(page,sampleReply);
    await openScripted(page);
    await say(page,SAMPLE_LINES[0]);
    await page.evaluate(()=>window.__myCallHelperScript!.problem("c"));
    await expect(page.getByTestId("problem-c")).toBeVisible();
    await waitForWarningScrollHold(page);
    await page.evaluate(()=>{for(const el of document.querySelectorAll<HTMLElement>(".v5-listening-body,.v5-status-scroll"))el.scrollTop=el.scrollHeight;});
    await page.evaluate(()=>window.__myCallHelperScript!.micStopped());
    await expect(page.getByTestId("problem-f").getByRole("heading")).toBeInViewport({ratio:0.99});
    expect(await page.evaluate(()=>Math.max(...[...document.querySelectorAll<HTMLElement>(".v5-listening-body,.v5-status-scroll")].map(el=>el.scrollTop)))).toBe(0);
  });
}

for(const [start,end] of [[680,580],[660,560]]) {
  test(`STOP keeps Hang up whole after small height reduction ${start} to ${end}`,async({page})=>{
    await page.setViewportSize({width:360,height:start});
    await seedSettings(page,{textStep:4,contrast:"normal"});
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH});
    for(const line of SAMPLE_LINES.slice(0,5))await say(page,line);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await page.setViewportSize({width:360,height:end});
    await expect(page.locator(".v5-stop-hangup")).toBeInViewport({ratio:0.99});
    await expect(page.getByTestId("i-hung-up")).toBeInViewport({ratio:0.99});
    await expect(page.getByTestId("status-stop").getByTestId("stop-call")).toHaveCount(1);
  });
}
test("fitted careful card restores selected type on tablet resize",async({page})=>{
  await page.setViewportSize({width:320,height:500});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,sampleReply);await openScripted(page);
  await say(page,SAMPLE_LINES[0]);await say(page,SAMPLE_LINES[1]);
  const card=page.getByTestId("status-careful");
  await expect(card).toBeVisible();
  await expect.poll(()=>card.locator(":scope > p").evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(40);
  await page.setViewportSize({width:820,height:1180});
  await expect(card.locator(":scope > p")).toHaveCSS("font-size","40px");
  expect(await card.evaluate(el=>el.style.getPropertyValue("--t-body"))).toBe("");
});

test("loaded fonts keep careful card scale through small browser height change", async ({page})=>{
  await page.setViewportSize({width:320,height:500});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,sampleReply);await openScripted(page);
  await page.evaluate(()=>document.fonts.ready);
  await say(page,SAMPLE_LINES[0]);await say(page,SAMPLE_LINES[1]);
  const card=page.getByTestId("status-careful");
  await expect(card).toBeVisible();
  const read=()=>card.evaluate(el=>({
    title:getComputedStyle(el.querySelector("h2")!).fontSize,
    body:getComputedStyle(el.querySelector("p")!).fontSize,
    small:getComputedStyle(el).getPropertyValue("--t-small"),
  }));
  await expect.poll(async()=>parseFloat((await read()).body)).toBeLessThan(40);
  const before=await read();
  for(const height of [560,500]){
    await page.setViewportSize({width:320,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    expect(await read()).toEqual(before);
  }
});
