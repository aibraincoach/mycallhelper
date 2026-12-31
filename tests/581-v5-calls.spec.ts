import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import type { CallRecord } from "../lib/db";

const before = process.env.MCH_V5_BEFORE === "1";
test.use({ helperEmailLive: false });
const sizes = [{ width: 390, height: 844, step: 0 }, { width: 1366, height: 768, step: 0 }, { width: 320, height: 568, step: 4 }] as const;

for (const { width, height, step } of sizes) {
  test(`V5 My calls and saved call ${width}x${height} at ${100 + step * 25}%`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}x${height}-${100 + step * 25}.png`), animations: "disabled" });
      if (!before) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await expect(page.getByTestId("call-list-empty")).toBeVisible();
    if (!before && width === 320) {
      const heading = page.getByRole("heading", { name: "No calls yet" });
      const cue = page.getByTestId("more-below");
      await expect(heading).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("start-card")).toHaveCSS("position", "static");
      await expect(page.getByTestId("start-card").getByTestId("try-sample-call")).toHaveCount(1);
      await expect(cue).toHaveAttribute("data-shown", "true");
      const bounds = await heading.boundingBox();
      const cueBox = await cue.boundingBox();
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(cueBox!.y);
      await page.evaluate(() => window.scrollBy(0, 80));
      await expect(cue).toHaveAttribute("data-shown", "false");
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(cue).toHaveAttribute("data-shown", "false");
      await page.reload();
      await expect(cue).toHaveAttribute("data-shown", "true");
    }
    await capture("my-calls-empty");
    const now = new Date(); now.setHours(12, 15, 0, 0);
    const records = [
      { id: "v5-stop", title: "Call from the bank?", verdict: "stop", checked: true, days: 0 },
      { id: "v5-careful", title: "Phone company", verdict: "careful", checked: true, days: 0 },
      { id: "v5-ok", title: "Call from the doctor", verdict: "ok", checked: true, days: 1 },
      { id: "v5-unknown", title: "Unknown number", verdict: "ok", checked: false, days: 2 },
    ] as const;
    const saved: CallRecord[] = records.map((item, i) => ({
      id: item.id, title: item.title, verdict: item.verdict, checked: item.checked,
      startTime: new Date(now.getTime() - item.days * 86400000 - i * 3600000).toISOString(), length: 720 - i * 60,
      about: ["The caller said he was from the bank.", "They asked for the code from a text."],
      notes: ["Asks if you are at home.", "Asks you to read him a code."], fullText: "I am calling from your bank. Read me the code we texted you.",
      segments: [{ at: 5, text: "I am calling from your bank." }, { at: 25, text: "Read me the code we texted you." }],
      reasons: item.verdict === "ok" ? [] : [{ quote: "Read me the code we texted you.", why: "A real bank never asks for a code." }],
      todoStates: { "Call your bank on the number on your card.": false }, falseAlarm: false, hungUp: item.verdict === "stop", summaryFailed: false,
    }));
    await page.evaluate(async calls => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: CallRecord): Promise<void>; setHelper(helper: { name: string; email: string; phone: string }): Promise<void> } }).__myCallHelperDb;
      for (const call of calls) await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    }, saved);
    await page.reload();
    await expect(page.getByTestId("call-row")).toHaveCount(4);
    if (!before && width === 320) await expect(page.getByTestId("more-below").getByRole("button", { includeHidden: true })).toBeVisible();
    if (!before && width === 320) {
      await expect(page.getByTestId("helper-line")).toHaveAttribute("data-stacked", "true");
    }
    await capture("my-calls");
    if (!before && width === 390) {
      await expect(page.getByTestId("helper-line")).toHaveText("Your person · SarahChange");
      await expect(page.getByRole("button", { name: "Search", exact: true })).toHaveCount(0);
      await page.evaluate(async calls => {
        const db = (window as any).__myCallHelperDb;
        await db.putCall({ ...calls[0], id: "extra-one", title: "Extra one" });
        await db.putCall({ ...calls[0], id: "extra-two", title: "Extra two" });
      }, saved);
      await page.reload();
      await expect(page.getByTestId("call-row")).toHaveCount(6);
      await page.getByRole("button", { name: "Search", exact: true }).click();
      const search = page.getByRole("searchbox");
      await expect(search).toBeFocused();
      await search.fill("Extra one");
      await expect(page.getByTestId("call-row")).toHaveCount(1);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await expect(page.getByTestId("call-row")).toHaveCount(6);
    }
    await page.getByTestId("call-row").filter({ hasText: "Call from the bank?" }).click();
    await expect(page.getByTestId("call-title")).toHaveText("Call from the bank?");
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    if (!before && width < 600) {
      const order = await page.evaluate(() => {
        const get = (id: string) => document.querySelector(`[data-testid="${id}"]`)!;
        const nav = get("saved-call-navigation");
        const title = get("call-title");
        const card = get("verdict-card");
        const date = get("call-facts");
        const tabs = document.querySelector('[role="group"][aria-label]')!;
        return {
          moreInNav: nav.contains(get("call-more")),
          backInNav: nav.contains(get("top-bar-back")),
          navToCard: card.getBoundingClientRect().top - nav.getBoundingClientRect().bottom,
          cardToTitle: title.getBoundingClientRect().top - card.getBoundingClientRect().bottom,
          cardBeforeTitle: !!(card.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING),
          titleBeforeDate: !!(title.compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING),
          cardBeforeDate: !!(card.compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING),
          dateBeforeTabs: !!(date.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING),
          headingBottom: card.querySelector("h2")!.getBoundingClientRect().bottom,
        };
      });
      expect(order.moreInNav && order.backInNav && order.cardBeforeTitle && order.titleBeforeDate && order.cardBeforeDate && order.dateBeforeTabs).toBe(true);
      expect(order.navToCard).toBeCloseTo(16, 0);
      expect(order.cardToTitle).toBeCloseTo(16, 0);
      await expect(page.getByTestId("call-more")).toHaveCSS("font-size", `${17 * (1 + step / 4)}px`);
      await expect(page.getByRole("heading", {level:1})).toHaveText("Call from the bank?");
      expect(order.headingBottom).toBeLessThanOrEqual(height);
    }
    if (!before && width === 320) {
      await expect(page.getByTestId("call-title")).toHaveCSS("font-size", "56px");
      await expect(page.getByTestId("more-below").getByRole("button", { includeHidden: true })).toBeVisible();
    }
    if (!before) {
      await expect(page.getByText("“Read me the code we texted you”", { exact: true })).toBeVisible();
      expect(await page.evaluate(async () => (await (window as any).__myCallHelperDb.getCall("v5-stop")).reasons[0].quote)).toBe("Read me the code we texted you.");
    }
    await capture("saved-call");
    if (!before && width === 320) {
      const cue = page.getByTestId("more-below");
      const before = await page.evaluate(() => window.scrollY);
      const crossed = await page.evaluate(() => {
        document.querySelector('[data-testid="call-more"]')!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
        return !document.querySelector('[data-testid="more-below"] button')!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      });
      expect(crossed).toBe(true);
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
      await cue.getByRole("button", { includeHidden: true }).click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await expect(cue).toHaveAttribute("data-shown", "false");
    }
    if (!before) {
      await expect(page.getByTestId("call-summary")).toHaveAttribute("data-v5-screen", "");
      await expect(page.getByTestId("verdict-card")).toHaveCSS("background-color", "rgb(180, 35, 24)");
      if (width >= 1024) {
        await expect(page.getByTestId("saved-full-text")).toBeVisible();
        const card = (await page.getByTestId("verdict-card").boundingBox())!;
        const transcript = (await page.getByTestId("saved-full-text").boundingBox())!;
        const root = (await page.getByTestId("call-summary").boundingBox())!;
        const warningSection = (await page.getByRole("heading", { name: "Warning signs" }).locator("..").boundingBox())!;
        const date = (await page.getByTestId("call-facts").boundingBox())!;
        expect(card.width).toBeCloseTo(root.width, 0);
        expect(card.y + card.height).toBeLessThan(date.y);
        expect(warningSection.width).toBeCloseTo(520, 0);
        expect(transcript.x).toBeGreaterThanOrEqual(warningSection.x + warningSection.width + 39);
        expect(transcript.y).toBeGreaterThan(date.y + date.height);
      }
      const headings = await page.locator('section h2').allTextContents();
      expect(headings).toContain("Warning signs");
      expect(headings.indexOf("Warning signs")).toBeLessThan(headings.indexOf("What to do now"));
      expect(headings.indexOf("What to do now")).toBeLessThan(headings.indexOf("What was said"));
    }
    if (before || width < 1024) {
      await page.getByRole(before ? "tab" : "button", { name: "Everything said", exact: true }).click();
      await expect(page.getByTestId("saved-full-text")).toContainText("Read me the code");
      await capture("saved-transcript");
    }
    if (!before && width === 320) {
      const longTitle = "The phone company called about an unexpected charge on my account";
      for (const verdict of ["stop", "careful"] as const) {
        const id = `v5-${verdict}`;
        const shortTitle = verdict === "stop" ? "Call from the bank?" : "Phone company";
        for (const title of [shortTitle, longTitle]) {
          await page.evaluate(async ({ id, title }) => (window as any).__myCallHelperDb.setCallTitle(id, title), { id, title });
          await page.goto(`/call?id=${id}`);
          await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
          await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", verdict);
          await expect(page.getByTestId("more-below").getByRole("button", { includeHidden: true })).toBeVisible();
          const measure = await page.evaluate(() => {
            const title = document.querySelector('[data-testid="call-title"]')!;
            const heading = document.querySelector('[data-testid="verdict-card"] h2')!;
            const more = document.querySelector('[data-testid="more-below"] button')!;
            const nav = document.querySelector('[data-testid="saved-call-navigation"]')!;
            return { titleHeight: title.getBoundingClientRect().height, headingTop: heading.getBoundingClientRect().top,
              headingBottom: heading.getBoundingClientRect().bottom, moreTop: more.getBoundingClientRect().top,
              navHeight: nav.getBoundingClientRect().height, viewport: innerHeight };
          });
          console.log("V5 phone saved warning", verdict, title === longTitle ? "long" : "short", measure);
          expect(measure.headingTop).toBeGreaterThanOrEqual(72);
          expect(measure.headingBottom).toBeLessThanOrEqual(measure.moreTop - 24);
          expect(measure.headingBottom).toBeLessThanOrEqual(height);
          expect(measure.navHeight).toBeCloseTo(48,0);
          await capture(`saved-${verdict}-${title === longTitle ? "long" : "short"}-title`);
        }
      }
    }
    if (!before && width === 390) {
      await page.getByRole("button", { name: "Summary", exact: true }).click();
      const check = page.getByRole("checkbox").first();
      await check.check();
      await page.reload();
      await expect(page.getByRole("checkbox").first()).toBeChecked();
      await page.getByTestId("call-more").click();
      const items = page.getByRole("menuitem");
      await expect(items.first()).toHaveText("Read aloud");
      await page.getByTestId("change-name").click();
      const input = page.getByTestId("call-title-input");
      await input.fill("");
      await expect(page.getByTestId("call-title-save")).toBeEnabled();
      await page.getByTestId("call-title-save").click();
      await expect(page.getByTestId("call-title-error")).toHaveText("Please enter a name.");
      await expect(input).toBeFocused();
      await input.fill("Bank call");
      await expect(page.getByTestId("call-title-error")).toHaveCount(0);
      await page.getByTestId("call-title-save").click();
      await expect(page.getByTestId("call-title")).toHaveText("Bank call");
    }
  });
}

test.describe("My calls with no persisted onboarding flag", () => {
  test.use({ returningVisitor: false });
  test("saved calls allow direct entry and reload without writing firstVisitDone", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: CallRecord): Promise<void> } }).__myCallHelperDb;
      await db.putCall({ id: "v5-reload", title: "Saved call", startTime: new Date().toISOString(), length: 60,
        about: ["A safe call"], notes: ["A note"], fullText: "Hello", verdict: "ok", checked: true,
        reasons: [], todoStates: {}, falseAlarm: false, hungUp: false, summaryFailed: false });
      localStorage.removeItem("mch.firstVisitDone");
    });
    await page.goto(MY_CALLS);
    await expect(page.getByTestId("call-row")).toHaveText(/Saved call/);
    expect(await page.evaluate(() => localStorage.getItem("mch.firstVisitDone"))).toBeNull();
    await page.reload();
    await expect(page.getByTestId("call-row")).toHaveText(/Saved call/);
    expect(await page.evaluate(() => localStorage.getItem("mch.firstVisitDone"))).toBeNull();
  });
});

for (const width of [390, 1366]) {
  test(`V5 saved practice call at ${width} is a plain card and one main action`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as any).__myCallHelperDb;
      await db.putCall({ id:"v5-demo", title:"Practice call", startTime:new Date().toISOString(), length:60, demo:true, verdict:"stop", checked:true,
        about:["The caller asked for a code."], notes:["Asked for a code."], fullText:"Read me your code.", reasons:[{ quote:"Read me your code.", why:"A real bank doesn't ask for that."}], todoStates:{}, falseAlarm:false, hungUp:true, summaryFailed:false });
    });
    await page.goto(`${APP}call?id=v5-demo`);
    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-v5-card", "plain");
    await expect(card.getByRole("heading")).toHaveText("That was a practice call");
    await expect(card).toContainText("In a real call, you'd have seen STOP.");
    await expect(card.getByText("STOP", { exact:true })).toHaveCSS("color", "rgb(180, 35, 24)");
    const start = page.getByRole("button", { name:"Start a real call" });
    await expect(start).toHaveAttribute("data-v5-button", "main");
    await expect(page.locator('[data-v5-button="main"]:visible')).toHaveCount(1);
    await page.screenshot({ path: info.outputPath(`saved-practice-${width}x844-100.png`), animations:"disabled" });
  });
}

test.describe("V5 independent reads", () => {
  test.use({ returningVisitor: false });
for (const broken of ["helper", "calls", "calls-before-first-visit", "both"] as const) {
  test(`V5 My calls preserves independent read outcomes: ${broken}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => {
      const db = (window as any).__myCallHelperDb;
      return Promise.all([
        db.setHelper({ name: "Sarah", email: "sarah@example.test", phone: "416-555-0123" }),
        db.putCall({ id: "still-saved", title: "Saved call survives", startTime: new Date().toISOString(), length: 60, fullText: "Hello", about: ["Hello"], notes: [], verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false }),
      ]);
    });
    if (broken !== "calls-before-first-visit") await page.evaluate(() => localStorage.setItem("mch.firstVisitDone", "1"));
    await page.addInitScript(broken => {
      if (broken === "helper" || broken === "both") {
        const get = IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get = function (query) {
          if (this.name === "helper" && !(window as any).__restoreCalls) throw new DOMException("Forced helper read failure", "UnknownError");
          return get.call(this, query);
        };
      }
      if (broken !== "helper") {
        const getAll = IDBObjectStore.prototype.getAll;
        IDBObjectStore.prototype.getAll = function (...args) {
          if (this.name === "calls" && !(window as any).__restoreCalls) throw new DOMException("Forced calls read failure", "UnknownError");
          return getAll.apply(this, args);
        };
      }
    }, broken);
    await page.goto(MY_CALLS);
    await expect(page).toHaveURL(/\/my-calls$/);
    await expect(page.getByTestId("my-calls-screen")).toBeVisible();
    if (broken === "helper") {
      await expect(page.getByTestId("call-row")).toContainText("Saved call survives");
      await expect(page.getByTestId("helper-line")).toHaveText("Your person · I couldn't read who you savedChange");
      await expect(page.getByTestId("helper-line")).toHaveAttribute("href", "/?mode=edit");
    } else {
      const card = page.getByTestId("calls-read-failed");
      await expect(card.getByRole("heading")).toHaveText("I couldn't read your calls");
      await expect(card).toContainText("They may still be on this device. Please try again.");
      await expect(card.getByRole("button", { name: "Try again" })).toHaveAttribute("data-v5-button", "plain");
      await expect(page.getByRole("button", { name: "Start listening" })).toHaveAttribute("data-v5-button", "main");
      await expect(page.getByTestId("call-row")).toHaveCount(0);
      await expect(page.getByTestId("helper-line")).toHaveCount(0);
    }
    await expect(page.getByTestId("call-list-empty")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`my-calls-unreadable-${broken}.png`), animations: "disabled" });
    if (broken !== "helper") {
      await page.evaluate(() => { (window as any).__restoreCalls = true; });
      await page.getByTestId("calls-read-failed").getByRole("button", { name: "Try again" }).click();
      await expect(page.getByTestId("call-row")).toContainText("Saved call survives");
      await expect(page.getByTestId("calls-read-failed")).toHaveCount(0);
      if (broken === "both") await expect(page.getByTestId("helper-line")).toHaveText("Your person · SarahChange");
    }
  });
}
});

test("V5 dialogs and inline rename use the available 320px width at 200%", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(MY_CALLS); await waitForHydration(page);
  await page.evaluate(async () => (window as any).__myCallHelperDb.putCall({
    id: "dialog-fit", title: "A saved call", startTime: new Date().toISOString(), length: 60, fullText: "Hello",
    about: ["Hello"], notes: [], verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: true,
  }));
  await page.reload();
  await page.getByTestId("delete-all-calls").click();
  const all = page.getByTestId("delete-all-dialog");
  await expect(all).toBeVisible();
  expect((await all.boundingBox())!.width).toBeCloseTo(288, 0);
  await expect(all).toHaveAttribute("data-pinned", "false");
  const more = all.getByTestId("more-below").getByRole("button", { includeHidden: true });
  await expect(more).toBeVisible();
  await page.screenshot({ path: info.outputPath("delete-all-dialog-320x568-200.png") });
  await more.click();
  await expect.poll(() => all.getByTestId("delete-all-scroll").evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await all.getByTestId("delete-all-scroll").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(all.getByTestId("more-below")).toHaveAttribute("data-shown", "false");
  await all.getByTestId("delete-all-confirm").scrollIntoViewIfNeeded();
  await expect(all.getByTestId("delete-all-confirm")).toBeInViewport({ ratio: 1 });
  await all.getByTestId("delete-all-keep").scrollIntoViewIfNeeded();
  await expect(all.getByTestId("delete-all-keep")).toBeInViewport({ ratio: 1 });
  await all.getByTestId("delete-all-keep").click();
  await page.getByTestId("call-row").click();
  await page.getByTestId("call-more").click();
  await page.getByTestId("change-name").click();
  const input = page.getByTestId("call-title-input");
  await expect(input).toBeFocused();
  expect((await input.boundingBox())!.width).toBeCloseTo(304, 0);
  await page.getByTestId("call-title-cancel").click();
  await expect(page.getByTestId("call-more")).toBeFocused();
  await page.getByTestId("call-more").click();
  await page.getByTestId("delete-call").click();
  const single = page.getByTestId("delete-dialog");
  await expect(single).toBeVisible();
  expect((await single.boundingBox())!.width).toBeCloseTo(288, 0);
  await single.getByTestId("delete-confirm").scrollIntoViewIfNeeded();
  await expect(single.getByTestId("delete-confirm")).toBeInViewport();
  await page.screenshot({ path: info.outputPath("delete-dialog-320x568-200.png") });
  await single.getByTestId("delete-keep").click();
  await expect(page.getByTestId("call-more")).toBeFocused();
});
