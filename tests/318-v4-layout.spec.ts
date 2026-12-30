import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

for(const {width,height} of [{width:390,height:844},{width:1440,height:900}]){
  test(`V5 warning progression keeps spoken proof and vibrates once at ${width}x${height}`,async({page})=>{
    await page.setViewportSize({width,height});
    await page.addInitScript(()=>{
      (window as any).__vibrates=[];
      Object.defineProperty(navigator,"vibrate",{value:(ms:number)=>{(window as any).__vibrates.push(ms);return true;},configurable:true});
    });
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH});
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await expect(page.getByTestId("tip-card")).toContainText("No warning signs yet");
    await say(page,SAMPLE_LINES[1]);
    const careful=page.getByTestId("status-careful");
    await expect(careful).toContainText("Be careful");
    await expect(careful).toContainText("it will be cut off today");
    await expect(careful).toContainText("Real companies don't rush you like this.");
    await expect(careful).toContainText("Don't give out any information. Please ask who they are and say you'll call back.");
    const tag=page.getByTestId("note-tag-careful");
    await expect(tag).toHaveText("Be careful");
    await expect(tag.locator("xpath=ancestor::li")).toContainText("Says my account will be cut off today.");
    await say(page,SAMPLE_LINES[4]);
    const stop=page.getByTestId("status-stop");
    await expect(stop).toContainText("Hang up now.");
    await expect(stop.getByTestId("stop-quote")).toContainText("Read me the code we just texted you");
    await expect(page.getByTestId("note")).toHaveCount(5);
    const stopTag=page.getByTestId("note-tag-stop");
    await expect(stopTag).toHaveText("STOP");
    await expect(stopTag.locator("xpath=ancestor::li")).toContainText("Asks me to read him the code he texted.");
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("stop-call")).toHaveText("Call Sarah");
    expect(await page.evaluate(()=>(window as any).__vibrates)).toEqual([200]);
  });
}

// Issue 282 (restored): the top fade on the notes list is at most 64px and stops where the
// newest note starts (--note-fade from NotesPanel); it never fades the newest note.
test("V5 note top fade: only older notes fade, never the newest (issue 282)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  // The newest note is long (several lines), so at the bottom of the list its top sits less
  // than the 64px cap below the scroll top: the fade must come from --note-fade, not a fallback.
  await routeChecks(page, () => ({
    level: "ok",
    notes: Array.from({ length: 16 }, (_, i) =>
      i === 15
        ? "Note 16: the caller talked about the appointment on Friday, asked for the code we texted, and said the account would be cut off today unless I read the numbers back. They repeated the request and said they would call back again."
        : `Note ${i + 1}: the caller talked about the appointment on Friday.`,
    ),
  }));
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(16);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const m = await page.evaluate(() => {
    const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
    const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')];
    const last = notes[notes.length - 1];
    const cs = getComputedStyle(scroll);
    return {
      scrolled: scroll.dataset.scrolled,
      scrollTop: scroll.scrollTop,
      mask: cs.maskImage || (cs as unknown as { webkitMaskImage: string }).webkitMaskImage,
      fadeVar: scroll.style.getPropertyValue("--note-fade"),
      lastTop: last.getBoundingClientRect().top - scroll.getBoundingClientRect().top,
    };
  });
  expect(m.scrolled).toBe("true");
  expect(m.scrollTop).toBeGreaterThan(0);
  const expected = Math.max(0, Math.min(64, Math.round(m.lastTop)));
  expect(expected, "the newest note's top is below the 64px cap").toBeLessThan(64);
  expect(expected).toBeGreaterThan(0);
  expect(m.fadeVar).toBe(`${expected}px`);
  expect(m.mask).toContain(`${expected}px`);
  // NotesPanel rounds --note-fade to whole pixels, so allow half a pixel of rounding.
  expect(m.lastTop).toBeGreaterThanOrEqual(expected - 0.5);
});

// Issue 444 (designer, Dec 26, in place of #347): the whole calm card shows at every text size.
test("V5 calm at text step 4: its title and safety rule remain", async ({ page }) => {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 1366, height: 768 },
  ] as const) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await page.getByTestId("tip-card").waitFor();
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await expect(page.getByTestId("tip-card")).toContainText("No warning signs yet");
    await expect(page.getByTestId("tip-card")).toContainText("If they ask for a code");
  }
});
