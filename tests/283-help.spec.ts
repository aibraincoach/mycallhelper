import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const HELP = "/help";

test.describe("Help area (issue #283 / #279)", () => {
  test("phone (390x844): V5 accordion, one answer open, #stop anchor and reachable links", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(HELP);
    await waitForHydration(page);

    // Help uses the shared V5 header and Display heading.
    await expect(page.getByTestId("top-bar-brand")).toBeVisible();
    await expect(page.getByTestId("top-bar-help")).toHaveText("Help");
    await expect(page.getByRole("heading", { level: 1, name: "Help", exact: true })).toBeVisible();

    // 7 questions (#307).
    const buttons = page.locator('[data-testid^="help-q-"]');
    await expect(buttons).toHaveCount(7);
    await expect(page.getByTestId("help-screen")).not.toContainText("OWNER TO WRITE");
    await expect(page.getByTestId("help-q-who")).toHaveText("Who made this?");

    // Row height >= 52px; default first question open, fits 390x844 at 100%.
    const first = page.getByTestId("help-q-start");
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-a-start")).toBeVisible();
    await expect(page.getByTestId("help-cta-start")).toHaveAttribute("href", /\/demo$/);
    // V5 keeps both actions as text links with the shared accent and target.
    const cta = page.getByTestId("help-cta-start");
    await expect(cta).toHaveCSS("color", "rgb(31, 92, 70)");
    await expect(cta).toHaveCSS("text-decoration-line", "underline");
    expect((await cta.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(page.getByTestId("help-try-sample")).toHaveAttribute("href", "/demo");
    await expect(page.getByTestId("help-try-person")).toHaveAttribute("href", "/?mode=edit");
    const phone100 = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="help-q-"]'));
      return {
        minRowH: Math.min(...btns.map((b) => b.getBoundingClientRect().height)),
        overflowY: document.documentElement.scrollHeight - window.innerHeight,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(phone100.minRowH).toBeGreaterThanOrEqual(48);
    expect(phone100.overflowX).toBeLessThanOrEqual(0);
    const cue = page.getByTestId("more-below").locator("button");
    if (phone100.overflowY > 1) await expect(cue).toBeVisible();
    else await expect(cue).toBeHidden();
    await page.getByTestId("help-try-person").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("help-try-person")).toBeInViewport();

    // One answer open at a time: opening "person" closes "start".
    await expect(page.getByTestId("help-q-person")).toHaveText("How do I add someone to call?");
    await page.getByTestId("help-q-person").click();
    await expect(page.getByTestId("help-cta-person")).toHaveText("Add someone to call");
    await expect(page).toHaveURL(/#person$/);
    await expect(page.getByTestId("help-q-start")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("help-q-person")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-cta-person")).toHaveAttribute("href", "/?mode=edit");

    // Direct hash navigation /help#stop opens STOP already expanded.
    await page.goto(`${HELP}#stop`);
    await waitForHydration(page);
    await expect(page.getByTestId("help-q-stop")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-a-stop")).toContainText("STOP means the call sounds like a scam. Hang up right away.");

    // At 200% on 360x780: no sideways scroll and no mid-word breaks.
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    console.log("HELP OVERFLOW",await page.evaluate(()=>[...document.querySelectorAll("main *")].filter(el=>el.getBoundingClientRect().right>innerWidth+1).map(el=>({tag:el.tagName,text:el.textContent?.slice(0,100),right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width}))));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await midWordBreaks(page)).toEqual([]);
  });

  test("laptop (1280x800): centered 640px accordion, privacy text and the two Try it links", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${HELP}#recorded`);
    await waitForHydration(page);

    await expect(page.getByTestId("help-q-recorded")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-q-recorded")).toHaveText("Is it recorded?");
    await expect(page.getByTestId("help-a-recorded")).toContainText("I don't keep a recording.");
    await expect(page.getByTestId("help-a-recorded")).toContainText(
      "The sound goes to OpenAI, which turns it into words.",
    );
    await expect(page.getByTestId("help-a-recorded")).toContainText(
      "I also send OpenAI a random code for each time you open the app, so they can help stop misuse. The code doesn't say who you are.",
    );
    await expect(page.getByTestId("help-a-recorded")).toContainText("We need this information in order to protect you.");
    await expect(page.getByTestId("help-a-recorded")).toContainText(
      "What I keep to improve is how long each check took and whether it worked, never your words.",
    );
    const wide = await page.getByTestId("help-screen").evaluate(el => {
      const box = el.getBoundingClientRect();
      return { width: box.width, centre: Math.abs((box.left + box.right) / 2 - innerWidth / 2), overflowX: document.documentElement.scrollWidth - innerWidth };
    });
    expect(wide.width).toBe(640);
    expect(wide.centre).toBeLessThanOrEqual(1);
    expect(wide.overflowX).toBeLessThanOrEqual(0);
    await expect(page.getByRole("heading", { name: "Try it" })).toBeVisible();
    await expect(page.getByTestId("help-try-sample")).toHaveAttribute("href", "/demo");
    await expect(page.getByTestId("help-try-person")).toHaveAttribute("href", "/?mode=edit");
    await page.getByTestId("help-q-start").click();
    await expect(page.getByTestId("help-q-recorded")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("help-q-start")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-cta-start")).toHaveAttribute("href", /\/demo$/);
  });

  test("/help#who answers who made this (#307), on phone and laptop", async ({ page }) => {
    const p1 = "It's made by Hold On, Check First, and it is part of the AI Braintrust Foundation.";
    const p2 = "The foundation is Canadian. You can read about Hold On, Check First at holdoncheckfirst.org.";
    for (const [width, height] of [
      [390, 844],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${HELP}#who`);
      await waitForHydration(page);
      await expect(page.getByTestId("help-q-who")).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByTestId("help-a-who")).toContainText(p1);
      await expect(page.getByTestId("help-a-who")).toContainText(p2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }

    // At 200% on 360x780: no sideways scroll and no mid-word breaks.
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    await expect(page.locator("html")).toHaveAttribute("data-text-step","4");
    console.log("HELP OVERFLOW",await page.evaluate(()=>[...document.querySelectorAll("main *")].filter(el=>el.getBoundingClientRect().right>innerWidth+1).map(el=>({tag:el.tagName,text:el.textContent?.slice(0,100),right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width}))));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await midWordBreaks(page)).toEqual([]);
  });

  test("all entry links work and top-bar '?' hides on Listening and STOP", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Front page: "?" in top bar and "Questions? Read the help" under privacy line.
    await page.goto("/welcome");
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-help")).toHaveAttribute("href", /\/help$/);
    await page.getByTestId("top-bar-help").click();
    await expect(page).toHaveURL(/\/help$/);

    // My calls: "?" in top bar opens Help; the old how-to link is gone (#282 item 6).
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-help")).toBeVisible();
    await expect(page.getByTestId("how-to-use")).toHaveCount(0);

    // Microphone step (Missing-C frame 10): the "?" stays in the top bar; the old "More about
    // privacy" link is gone (the muted privacy line and "I pressed Block by mistake" replace it).
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto("/allow-microphone");
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-help")).toHaveAttribute("href", /\/help$/);
    await expect(page.getByTestId("mic-more-privacy")).toHaveCount(0);
    await expect(page.getByTestId("allow-quiet-note")).toBeVisible();
    await expect(page.getByTestId("allow-notice").getByRole("link")).toHaveAttribute("href", "/help");

    // Listening & STOP: no "?" button in top bar; quiet card shows "More help" -> /help#cant-hear.
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await expect(page.getByTestId("top-bar-help")).toHaveCount(0);
    await page.evaluate(() =>
      (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"),
    );
    await expect(page.getByTestId("quiet-more-help")).toBeVisible();
    // Issue 385: "More help" opens the help sheet over the call; "Read all help" opens /help.
    await page.getByTestId("quiet-more-help").click();
    const helpSheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(helpSheet).toBeVisible();
    await expect(helpSheet.getByRole("link", { name: "Read all help" })).toHaveAttribute("href", /\/help$/);
    await helpSheet.getByRole("button", { name: "Back to the call" }).click();
    await expect(helpSheet).toHaveCount(0);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("top-bar-help")).toHaveCount(0);
  });
});

test("Help who never overflows during slow font loading", async ({context})=>{
  test.setTimeout(240000);
  for(const width of [390,360,1280]) for(let load=0;load<10;load++){
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate",{rate:6});
  await page.route("**/*.woff2",async route=>{await new Promise(r=>setTimeout(r,350));await route.continue();});
  await page.addInitScript(()=>{
    const frames:any[]=[];
    (window as any).__helpWidthFrames=frames;
    const read=()=>{
      const width=document.documentElement.scrollWidth;
      frames.push({width,viewport:innerWidth,overflow:width>innerWidth?[...document.querySelectorAll("body *")].filter(el=>el.getBoundingClientRect().right>innerWidth+1 || (el instanceof HTMLElement && el.scrollWidth>el.clientWidth+1 && el.getBoundingClientRect().left+el.scrollWidth>innerWidth+1)).map(el=>({tag:el.tagName,class:el.className,text:el.textContent?.slice(0,75),right:el.getBoundingClientRect().right,scroll:el.scrollWidth,client:el.clientWidth})):[]});
      requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
    await page.setViewportSize({width,height:844});
    await seedSettings(page,{textStep:width===360?4:0,contrast:"normal"});
      await page.goto(`${HELP}#who`);
      await waitForHydration(page);
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(100);
      const samples=await page.evaluate(()=> (window as any).__helpWidthFrames as {width:number;viewport:number;overflow:unknown[]}[]);
      const max=Math.max(...samples.map(x=>x.width-x.viewport));
      console.log("HELP WIDTH",width,load,max,JSON.stringify(samples.filter(x=>x.width>x.viewport).slice(0,3)));
      expect.soft(max).toBeLessThanOrEqual(0);
      await page.close();
  }
});
