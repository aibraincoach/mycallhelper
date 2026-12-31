import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForWarningScrollHold } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, sayPartial, type ReplyFor } from "./listening-script";

// Issues 250 and 465: the words as they are heard land on the listening screen
// itself ("Said just now"), newest on the last line. Scripted source on the demo
// entry (the demo call with scripted words, so no paid calls): partial words
// appear while the turn is still being spoken, then stay as finished lines.

test.describe("live transcript strip", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
    await page.getByTestId("listening-pill").waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
  });

  test("partial words appear while spoken, within two seconds, then stay in order", async ({ page }) => {
    const strip = page.getByTestId("live-strip");
    // Before the first word: the label and one quiet line.
    await expect(strip).toContainText("Said just now");
    await expect(strip).toContainText("Words will show here.");
    const t0 = Date.now();
    await sayPartial(page, "Hi, this is Kevin");
    await expect(strip.getByTestId("live-partial")).toHaveText("Hi, this is Kevin");
    // Words land within about a second or two of speech (issue #250).
    expect(Date.now() - t0).toBeLessThan(2000);
    await expect(strip).not.toContainText("Words will show here");
    await say(page, "Hi, this is Kevin from the phone company.");
    await expect(strip.getByTestId("live-partial")).toHaveCount(0);
    await sayPartial(page, "There is a problem");
    await expect(strip.getByTestId("live-words")).toHaveText("Hi, this is Kevin from the phone company. There is a problem");
    await expect(strip.getByTestId("live-finished")).toHaveText("Hi, this is Kevin from the phone company.");
  });

  test("a finished phrase retains its V5 colour and position", async ({ page }) => {
    const line = "There is a problem with your account and it will be cut off today unless you pay.";
    await say(page, SAMPLE_LINES[0]);
    await sayPartial(page, line);
    const strip = page.getByTestId("live-strip");
    const at = (id: string) =>
      strip.evaluate((el, id) => {
        const words = el.querySelector<HTMLElement>('[data-testid="live-words"]')!;
        const last = el.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
        const r = words.getBoundingClientRect();
        return { box: [r.top, r.height, r.width], text: words.textContent, color: getComputedStyle(last).color };
      }, id);
    const before = await at("live-partial");
    await say(page, line);
    await expect(strip.getByTestId("live-partial")).toHaveCount(0);
    const after = await at("live-finished");
    expect(after.box).toEqual(before.box);
    expect(after.text).toBe(before.text);
    expect([before.color, after.color]).toEqual(["rgb(90, 87, 80)", "rgb(90, 87, 80)"]);
  });

  test("the strip grows with words immediately under the label", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const strip = page.getByTestId("live-strip");
    const at = () =>
      strip.evaluate((el) => {
        const [w, v] = [el.querySelector('[data-testid="live-words"]')!, el.querySelector(".said-now-view")!].map((e) => e.getBoundingClientRect());
        const label = el.querySelector(".said-now-label")!.getBoundingClientRect();
        return { top: Math.round(w.top - v.top), under: Math.round(w.top - label.bottom), end: Math.round(v.bottom - w.bottom), strip: el.getBoundingClientRect().height, width: v.width, labelHeight: label.height, gap: v.top - label.bottom, scroll: el.closest("[data-listening-body]")!.scrollTop };
      });
    await sayPartial(page, "Hi, this is Kevin");
    await expect(strip.getByTestId("live-partial")).toHaveText("Hi, this is Kevin");
    const one = await at();
    expect([one.top, one.under]).toEqual([0, 8]);
    expect(one.end).toBe(0);
    await sayPartial(page, "Hi, this is Kevin from the phone company, how are you");
    await expect(strip.getByTestId("live-partial")).toContainText("how are you");
    const two = await at();
    expect(two.top).toBeLessThanOrEqual(0);
    expect(two.end).toBe(0);
    expect(two.strip).toBeGreaterThan(one.strip);
    expect([two.width, two.labelHeight, two.gap, two.scroll]).toEqual([one.width, one.labelHeight, one.gap, one.scroll]);
  });

  test("the newest words are always on the last line, and the strip never talks", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const strip = page.getByTestId("live-strip");
    const height = (await strip.boundingBox())!.height;
    let said = "";
    for (const word of "As a loyal customer you get a fifty dollar credit and I need you to confirm your full name and home address so I can update the account right now today before five".split(" ")) {
      said = `${said} ${word}`.trim();
      await sayPartial(page, said);
    }
    await expect(strip.getByTestId("live-partial")).toHaveText(said);
    const m = await strip.evaluate((el) => {
      const view = el.querySelector<HTMLElement>(".said-now-view")!;
      const words = view.querySelector<HTMLElement>("p")!;
      return {
        end: Math.abs(words.getBoundingClientRect().bottom - view.getBoundingClientRect().bottom),
        lines: Math.round(view.clientHeight / parseFloat(getComputedStyle(words).lineHeight)),
        over: words.offsetHeight > view.clientHeight,
        fade: getComputedStyle(view, "::before").content,
        hidden: el.getAttribute("aria-hidden"),
        live: !!el.closest('[role="log"]') || !!el.querySelector("[aria-live], [role]"),
        moves: words.getAnimations({ subtree: true }).length,
      };
    });
    expect(m).toEqual({ end: 0, lines: 2, over: true, fade: "none", hidden: "true", live: false, moves: 0 });
    expect((await strip.boundingBox())!.height).toBeGreaterThanOrEqual(height);
    // The word-for-word rows are still there for the saved call, but hidden on the live screen.
    await expect(page.getByTestId("full-text")).toBeHidden();
  });

  test("sizes and colours, normal and high contrast", async ({ page }) => {
    await say(page, SAMPLE_LINES[0]);
    await sayPartial(page, "There is a problem");
    const read = () =>
      page.getByTestId("live-strip").evaluate((el) => {
        const css = (sel: string) => getComputedStyle(el.querySelector(sel)!);
        const c = getComputedStyle(el);
        return {
          rule: [c.borderTopWidth, c.borderTopColor], pad: [c.paddingTop, c.paddingBottom],
          label: [css(".said-now-label").fontSize, css(".said-now-label").color],
          words: [css(".said-now-words").fontSize, css(".said-now-words").color],
          live: [css(".said-now-live").color, css(".said-now-live").textDecorationLine, css(".said-now-live").textDecorationStyle],
        };
      });
    expect(await read()).toEqual({
      rule: ["1px", "rgb(226, 221, 211)"], pad: ["16px", "0px"], label: ["17px", "rgb(90, 87, 80)"], words: ["20px", "rgb(90, 87, 80)"],
      live: ["rgb(90, 87, 80)", "none", "solid"],
    });
    await page.evaluate(() => (document.documentElement.dataset.textStep = "4"));
    const big = await read();
    expect([big.label[0], big.words[0]]).toEqual(["34px", "40px"]);
    await page.evaluate(() => (document.documentElement.dataset.contrast = "high"));
    const high = await read();
    expect(high.rule).toEqual(["1px", "rgb(0, 0, 0)"]);
    expect(new Set([high.label[1], high.words[1], high.live[0]])).toEqual(new Set(["rgb(28, 27, 24)"]));
    expect(high.live.slice(1)).toEqual(["none", "solid"]);
  });

  test("hidden on phone STOP, back when STOP ends", async ({ page }) => {
    await page.setViewportSize({width:390,height:844});
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("live-strip")).toHaveCount(0);
    await page.waitForTimeout(650);
    await page.getByTestId("false-alarm").click();
    await expect(page.getByTestId("live-strip")).toContainText("the code we just texted you.");
  });

  for (const cell of [
    { id: "phone 100%", width: 360, height: 780, step: 0 },
    { id: "phone 200%", width: 360, height: 780, step: 4 },
    { id: "laptop 100%", width: 1280, height: 800, step: 0 },
  ] as const) {
    test(`long transcript: the page stays one viewport high, the words scroll above the strip, Stop and the strip stay on screen (${cell.id})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await seedSettings(page, { textStep: cell.step, contrast: "normal" });
      const longReply: ReplyFor = (text) => {
        const n = Math.min(10, Math.max(1, Number((text.match(/(\d+)\.$/) ?? ["", "1"])[1])));
        return {
          level: "ok",
          notes: Array.from({ length: n }, (_, i) => `Note ${i + 1}: the caller talked about the appointment on Friday morning at the clinic.`),
        };
      };
      await routeChecks(page, longReply);
      await openScripted(page, { helper: SARAH });
      const neutral = "We are calling about your appointment on Friday morning at the clinic on Main Street.";
      for (let i = 0; i < 10; i += 1) await say(page, `${neutral} ${i + 1}.`);
      await expect(page.getByTestId("note")).toHaveCount(10, { timeout: 15_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const m = await page.evaluate(() => {
        const visible = (el: Element | null) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5;
        };
        const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
        const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
        const body = document.querySelector<HTMLElement>("[data-listening-body]")!;
        return {
          page: document.documentElement.scrollHeight,
          vh: window.innerHeight,
          rootClipped: root.scrollHeight > root.clientHeight + 1,
          innerScrolls: [scroll, body].some((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== "visible"),
          stopOnScreen: visible(document.querySelector('[data-testid="stop-listening"]')),
          stripOnScreen: visible(document.querySelector('[data-testid="live-strip"]')),
          stopCount: [...document.querySelectorAll<HTMLElement>('[data-testid="stop-listening"]')].filter(visible).length,
        };
      });
      expect(m.page, "page height equals the viewport").toBeLessThanOrEqual(m.vh + 1);
      expect(m.rootClipped, "the listening root never grows").toBe(false);
      expect(m.innerScrolls, "the words scroll above the strip").toBe(true);
      expect(m.stopOnScreen, "Stop is always on screen").toBe(true);
      expect(m.stopCount).toBe(1);
      if (await page.evaluate(()=>innerWidth>=1024 || (innerHeight>=780 && document.documentElement.dataset.textStep==="0"))) expect(m.stripOnScreen).toBe(true);
      await waitForWarningScrollHold(page);
      await page.getByTestId("live-strip").scrollIntoViewIfNeeded();
      await expect(page.getByTestId("live-strip")).toBeInViewport();
    });
  }

  test("phone 200%: the newest note can be read above the strip", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, "Hello?");
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await sayPartial(
      page,
      "Hi, this is Kevin from Public Mobile billing calling about your account being cut off today unless you pay right now",
    );
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const strip = page.getByTestId("live-strip");
    await waitForWarningScrollHold(page);
    const lines = await page.getByTestId("note").evaluate((note) => {
      note.scrollIntoView({ block: "center" });
      const edge = document.querySelector('[data-testid="live-strip"]')!.getBoundingClientRect().top;
      const top = document.querySelector("[data-listening-body]")!.getBoundingClientRect().top;
      const r = note.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(note).lineHeight);
      return { seen: (Math.min(r.bottom, edge) - Math.max(r.top, top)) / line, all: r.height / line };
    });
    expect(lines.seen).toBeGreaterThanOrEqual(Math.min(2, lines.all) - 0.05);
    await waitForWarningScrollHold(page);
    await strip.scrollIntoViewIfNeeded();
    await expect(strip).toBeInViewport();
  });
});
