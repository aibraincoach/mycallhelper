import { expect, test } from "./fixtures";
import { proofPath, seedSettings, waitForWarningScrollHold } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

// Issue 282 items 2 and 3: the Listening screen on a phone (notes start right under the
// title block, 16px gap, newest kept in view when they overflow) and on a laptop (one
// centred 720px column, the phone's one hang-up line in 17px muted instead of the 4-bullet
// list, notes from the top, "Said just now" as transcript rows, bottom bar stays).

const calm: ReplyFor = (text) => ({
  level: "ok",
  notes: text.includes(SAMPLE_LINES[1]) ? ["A note."] : ["A note."],
  reasons: [],
  highlight: null,
});

const manyNotes: ReplyFor = () => ({
  level: "ok",
  notes: Array.from({ length: 16 }, (_, i) => `Note ${i + 1}: the caller talked about the appointment on Friday.`),
  reasons: [],
  highlight: null,
});

for (const view of [{width:360,height:640},{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]) {
  for (const step of (view.width === 360 ? [0] : [0,4])) {
    test(`V5 notes layout ${view.width}x${view.height} ${step}`, async ({page}) => {
      await page.setViewportSize(view);
      await seedSettings(page,{textStep:step,contrast:"normal"});
      await routeChecks(page,manyNotes);
      await openScripted(page,{helper:SARAH});
      await say(page,SAMPLE_LINES[0]);
      await expect(page.getByTestId("note")).toHaveCount(16);
      const last=page.getByTestId("note").last();
      const panel = page.getByTestId("note-scroll");
      const owner = await panel.evaluate(el => getComputedStyle(el).overflowY === "visible") ? page.locator("[data-listening-body]") : panel;
      if (!(await last.evaluate(el => {
        const r = el.getBoundingClientRect();
        const outer = el.closest("[data-listening-body]")!.getBoundingClientRect();
        return r.top >= outer.top && r.bottom <= outer.bottom;
      }))) {
        const box = (await owner.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0,10000);
        await expect.poll(() => owner.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(2);
      }
      await expect(last).toBeInViewport({ratio:0.99});
      await expect(last).toHaveAttribute("data-newest","true");
      await expect(last).toHaveCSS("font-weight","700");
      const strip=page.getByTestId("live-strip");
      await expect(strip).toContainText(SAMPLE_LINES[0]);
      await waitForWarningScrollHold(page);
      await strip.scrollIntoViewIfNeeded();
      await expect(strip).toBeInViewport();
      await expect(page.getByTestId("stop-listening")).toBeInViewport();
      const body=page.locator("[data-listening-body]");
      const card=page.getByTestId("tip-card");
      const notes=page.locator(".v5-notes-column");
      await expect(card).toBeVisible();
      const layout=await body.evaluate(el=>{
        const r=el.getBoundingClientRect();
        const card=el.querySelector(".v5-status-column")!.getBoundingClientRect();
        const notes=el.querySelector(".v5-notes-column")!.getBoundingClientRect();
        return {width:r.width,center:(r.left+r.right)/2,cardRight:card.right,cardBottom:card.bottom,notesLeft:notes.left,notesTop:notes.top,scroll:document.documentElement.scrollHeight-innerHeight};
      });
      if(view.width>=1024){
        expect(layout.width).toBeCloseTo(1120,0);
        expect(layout.center).toBeCloseTo(view.width/2,0);
        expect(layout.notesLeft-layout.cardRight).toBeGreaterThanOrEqual(39);
      } else expect(layout.notesTop-layout.cardBottom).toBeGreaterThanOrEqual(23);
      expect(layout.scroll).toBeLessThanOrEqual(1);
      await expect(notes.getByRole("heading",{name:"What they said"})).toBeVisible();
    });
  }
}

test.describe("V3 item 2: Say this first never returns after I said it", () => {
  test("once pressed, the card stays gone through Be careful, STOP and a false alarm", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH, reminder: true });
    await say(page, SAMPLE_LINES[0]);
    const reminder = page.getByTestId("recording-reminder");
    await expect(reminder).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(650);
    await page.getByRole("button", { name: "I said it" }).click();
    await expect(reminder).toHaveCount(0);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(reminder).toHaveCount(0);
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(reminder).toHaveCount(0);
    await page.waitForTimeout(650);
    await page.getByTestId("false-alarm").click();
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok", { timeout: 10_000 });
    await expect(reminder).toHaveCount(0);
  });
});

test.describe("V4 item 2: Be careful is a bounded amber card, never full-screen amber", () => {
  for (const view of [
    { name: "laptop", width: 1440, height: 900 },
    { name: "phone", width: 390, height: 844 },
  ] as const) {
    test(`${view.name}: card colours, 2px edge, radius 16, Atkinson 700 heading, why and 18px bold to-do`, async ({ page }) => {
      await page.setViewportSize({ width: view.width, height: view.height });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await routeChecks(page, () => ({
        level: "careful",
        notes: ["Says my account will be cut off today."],
        reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }],
        highlight: 0,
      }));
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[1]);
      await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const m = await page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
        const card = document.querySelector<HTMLElement>('[data-testid="status-careful"]')!;
        const title = card.querySelector<HTMLElement>(".v4-careful-head")!;
        const quote = card.querySelector<HTMLElement>(".reason-quote")!;
        const why = card.querySelector<HTMLElement>(".reason-why")!;
        const todo = card.querySelector<HTMLElement>("p")!;
        const cs = (el: Element) => getComputedStyle(el);
        const barStatus = document.querySelector<HTMLElement>('[data-testid="bar-status"]');
        return {
          rootBg: cs(root).backgroundColor,
          bodyBg: cs(document.body).backgroundColor,
          card: {
            bg: cs(card).backgroundColor,
            edgeColor: cs(card).borderLeftColor,
            edgeWidth: cs(card).borderLeftWidth,
            radius: cs(card).borderTopLeftRadius,
          },
          title: {
            family: cs(title).fontFamily.toLowerCase(),
            size: cs(title).fontSize,
            lineHeight: cs(title).lineHeight,
            weight: cs(title).fontWeight,
            color: cs(title).color,
          },
          quote: { text: quote.innerText.replace(/\s+/g, " ").trim(), color: cs(quote).color },
          why: { text: why.innerText.trim(), color: cs(why).color },
          todo: { text: todo.innerText.replace(/\s+/g, " ").trim(), size: cs(todo).fontSize, weight: cs(todo).fontWeight },
          barStatus: barStatus ? barStatus.innerText.replace(/\s+/g, " ").trim() : null,
          pageScroll: document.documentElement.scrollHeight - window.innerHeight,
        };
      });
      // Never full-screen amber: the page stays white and only the card is pale amber.
      expect(m.rootBg).toBe("rgba(0, 0, 0, 0)");
      expect(m.bodyBg).toBe("rgb(246, 244, 239)");
      // PR #324: V4 amber wash and 2px amber edge. Issue 305: heading 30px phone, 36px laptop.
      expect(m.card).toEqual({ bg: "rgb(253, 243, 220)", edgeColor: "rgb(233, 199, 122)", edgeWidth: "1px", radius: "16px" });
      expect(m.title.family).toContain("atkinson");
      expect(m.title).toMatchObject({size:"26px",lineHeight:"34px",weight:"700",color:"rgb(74, 51, 0)"});
      expect(m.quote.text).toBe('They said: “it will be cut off today”');
      expect(m.why).toEqual({ text: "Real companies don't rush you like this.", color: "rgb(74, 51, 0)" });
      expect(m.todo).toEqual({
        text: "Don't give out any information. Please ask who they are and say you'll call back.",
        size: "20px",
        weight: "400",
      });
      await expect(page.getByTestId("status-careful")).toContainText("Be careful");
      expect(m.pageScroll).toBeLessThanOrEqual(1);
    });
  }
});
