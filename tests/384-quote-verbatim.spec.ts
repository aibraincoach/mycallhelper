import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { installFakeCall, openRealListening, routeFakeCall } from "./73-real-path";
import { applyReply, callOutcome, falseAlarm, INITIAL_LEVEL_STATE } from "../lib/listening/level";
import { isQuoteInText } from "../lib/server/scam-check/rules";
import { handleCheckRequest } from "../lib/server/scam-check/check-route";
import { composeHelperEmail } from "../lib/server/helper-email/compose";
import { keptReasons, type CallRecord } from "../lib/db";
import { createCheckClient, SUPERSEDE_AFTER_MS } from "../lib/listening/check-client";
import type { LevelState } from "../lib/listening/level";

// Issue 384 (designer, 2026-12-26): a quote that is not in the words of this call is never shown,
// saved, read aloud or emailed. The warning, its level and its reason stay; only the "They said"
// block is left out. No new line.

const INVENTED = "Send me your bank password right now";
const SAID = "Hi, this is Kevin from the phone company.";
const WHY = "Never share a password.";

// The half-spoken tests drive the real path. The fake microphone's tone must reach the commit policy.
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

test.describe("384 a warning never quotes words that were not said", () => {
  test("applyReply: an invented quote is dropped; the level and the reason stay; a verbatim quote stays", () => {
    const next = applyReply(
      INITIAL_LEVEL_STATE,
      { seq: 1, level: "stop", notes: ["Asks for a password."], reasons: [{ quote: INVENTED, why: WHY }], highlight: 0 },
      SAID,
      1,
    );
    expect(next.level).toBe("stop");
    expect(next.reasons).toEqual([{ quote: "", why: WHY }]);
    const kept = applyReply(
      INITIAL_LEVEL_STATE,
      { seq: 1, level: "careful", notes: ["Says he is Kevin."], reasons: [{ quote: "Kevin from the phone company", why: WHY }], highlight: 0 },
      SAID,
      1,
    );
    expect(kept.reasons[0].quote).toBe("Kevin from the phone company");
  });

  test("applyReply: a missing judged text keeps the quote rather than blanking every one", () => {
    const kept = applyReply(
      INITIAL_LEVEL_STATE,
      { seq: 1, level: "careful", notes: ["Says he is Kevin."], reasons: [{ quote: "Kevin from the phone company", why: WHY }], highlight: 0 },
    );
    expect(kept.reasons[0].quote).toBe("Kevin from the phone company");
  });

  test("false alarm: a fresh quote whose punctuation differs still raises the warning again", () => {
    let s = applyReply(
      INITIAL_LEVEL_STATE,
      { seq: 1, level: "stop", notes: ["Asks for a code."], reasons: [{ quote: "Read me the code we just texted you", why: WHY }], highlight: 0 },
      "Read me the code we just texted you.",
    );
    s = falseAlarm(s, "Read me the code we just texted you.".length);
    const text = "Read me the code we just texted you. Hi, this is Kevin from the phone company.";
    s = applyReply(
      s,
      { seq: 2, level: "stop", notes: ["Says he is Kevin."], reasons: [{ quote: "Hi this is Kevin from the phone company", why: WHY }], highlight: 0 },
      text,
    );
    expect(s.level).toBe("stop");
  });

  test("keptReasons: a summary quote whose punctuation differs from the call is kept", () => {
    const call: CallRecord = {
      id: "c",
      startTime: "2026-12-16T18:30:00.000Z",
      length: 60,
      title: "t",
      about: [],
      notes: [],
      fullText: SAID,
      verdict: "careful",
      reasons: [{ quote: "Kevin from the phone company", why: WHY }],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    };
    const summary = [{ quote: "Hi this is Kevin from the phone company", why: "A real company wouldn't say that." }];
    // #485 designer ruling (PR #487, comment 8092734947): the call's own reasons always stay.
    expect(keptReasons(call, summary, "careful", "careful")).toEqual([...call.reasons, ...summary]);
  });

  test("display check: punctuation, case and guillemets are ignored; a changed, added or partial word fails", () => {
    const text = "Hi, this is Kevin from the phone company. There is a problem with your account and it will be cut off today.";
    // Punctuation, case and guillemets differ: passes.
    expect(isQuoteInText("Hi this is Kevin from the phone company", text)).toBe(true);
    expect(isQuoteInText("“Hi, this is Kevin from the phone company.”", text)).toBe(true);
    expect(isQuoteInText("« Hi, this is Kevin from the phone company »", text)).toBe(true);
    expect(isQuoteInText("HI, THIS IS KEVIN FROM THE PHONE COMPANY!", text)).toBe(true);
    expect(isQuoteInText("it will be cut off today", "it will be cut off, today")).toBe(true);
    // One changed word fails.
    expect(isQuoteInText("Hi, this is Kevin from the cable company", text)).toBe(false);
    // One added word fails.
    expect(isQuoteInText("Hi, this is Kevin from the phone company today", text)).toBe(false);
    // Part of a word fails.
    expect(isQuoteInText("Hi, this is Kevin from the phon company", text)).toBe(false);
    expect(isQuoteInText("phon", text)).toBe(false);
    // Words in a different order fail.
    expect(isQuoteInText("cut off will it", text)).toBe(false);
  });

  test("quoteless reasons: two different ones in one reply both stay; the same one reworded stays one", () => {
    const WHY_A = "Never share your password with anyone who calls you.";
    const WHY_B = "Real companies never ask you to install an app on your phone.";
    const s = applyReply(
      INITIAL_LEVEL_STATE,
      { seq: 1, level: "careful", notes: ["a", "b"], reasons: [{ quote: INVENTED, why: WHY_A }, { quote: "Another made-up line entirely", why: WHY_B }], highlight: 0 },
      SAID,
      1,
    );
    expect(s.reasons.map((r) => r.why)).toEqual([WHY_A, WHY_B]);
    expect(s.reasons.every((r) => r.quote === "")).toBe(true);
    expect(s.signs.length).toBe(2);
    // A reworded version of the first is the same reason: no second line, no duplicate.
    const reworded = "Never share your password with anyone on the phone.";
    const s2 = applyReply(s, { seq: 2, level: "careful", notes: ["a", "b"], reasons: [{ quote: "Yet another made-up line", why: reworded }], highlight: 0 }, SAID, 2);
    expect(s2.signs.length).toBe(2);
    expect(callOutcome(s2).reasons.map((r) => r.why)).toEqual([reworded, WHY_B]);
  });

  test("quoteless reasons in two replies both stay; STOP's reason first in the saved call", () => {
    const WHY_A = "Never share your password with anyone who calls you.";
    const WHY_B = "Real companies never ask you to install an app on your phone.";
    let s = applyReply(INITIAL_LEVEL_STATE, { seq: 1, level: "careful", notes: ["a"], reasons: [{ quote: INVENTED, why: WHY_A }], highlight: 0 }, SAID, 1);
    s = applyReply(s, { seq: 2, level: "stop", notes: ["a", "b"], reasons: [{ quote: "Another made-up line entirely", why: WHY_B }], highlight: 1 }, SAID, 2);
    expect(s.signs.length).toBe(2);
    const out = callOutcome(s);
    expect(out.verdict).toBe("stop");
    expect(out.reasons.map((r) => r.why)).toEqual([WHY_B, WHY_A]);
    expect(out.reasons.every((r) => r.quote === "")).toBe(true);
  });

  test("a quoteless reason next to a quoted one: both stay, the quote only on the said one", () => {
    const WHY_A = "Never share your password with anyone who calls you.";
    const s = applyReply(
      INITIAL_LEVEL_STATE,
      { seq: 1, level: "stop", notes: ["a"], reasons: [{ quote: "Kevin from the phone company", why: "A real company wouldn't say that." }, { quote: INVENTED, why: WHY_A }], highlight: 0 },
      SAID,
      1,
    );
    expect(s.reasons.map((r) => r.quote)).toEqual(["Kevin from the phone company", ""]);
    const out = callOutcome(s);
    expect(out.reasons.map((r) => r.quote)).toEqual(["Kevin from the phone company", ""]);
    expect(out.reasons.map((r) => r.why)).toEqual(["A real company wouldn't say that.", WHY_A]);
  });

  test("live STOP with a real quote whose punctuation differs: THEY SAID stays", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, () => ({
      level: "stop",
      notes: ["Says he is Kevin from the phone company."],
      reasons: [{ quote: "Hi this is Kevin from the phone company", why: "A real company wouldn't say that." }],
      highlight: 0,
    }));
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);
    const quote = page.getByTestId("stop-quote");
    await expect(quote).toBeVisible();
    await expect(quote).toContainText("Hi this is Kevin from the phone company");
    // A STOP that still shows its quote keeps the shared warning height, as on main.
    expect(await stop.evaluate((el) => getComputedStyle(el).minHeight)).not.toBe("0px");
  });

  test("live STOP with a real quote at 200%: the shared warning height stays", async ({ page }) => {
    test.setTimeout(60_000);
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.setViewportSize({ width: 320, height: 568 });
    await routeChecks(page, () => ({
      level: "stop",
      notes: ["Says he is Kevin from the phone company."],
      reasons: [{ quote: "Hi this is Kevin from the phone company", why: "A real company wouldn't say that." }],
      highlight: 0,
    }));
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await expect(page.getByTestId("stop-quote")).toBeVisible();
    // 200% uses the 272px floor. A STOP that still shows its quote keeps that height, as on main.
    expect(await stop.evaluate((el) => getComputedStyle(el).minHeight)).not.toBe("0px");
    expect(await page.getByTestId("warning-space").evaluate((el) => getComputedStyle(el).minHeight)).not.toBe("0px");
  });

  test("check route: a quote not in the text sent is blanked before the reply is returned", async () => {
    const res = await handleCheckRequest(
      new Request("http://localhost:3100/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json", host: "localhost:3100", origin: "http://localhost:3100" },
        body: JSON.stringify({ text: SAID, lastLevel: "ok", seq: 1 }),
      }),
      {
        check: async () => ({
          ok: true,
          seq: 1,
          level: "stop" as const,
          notes: ["Asks for a password."],
          reasons: [
            { quote: INVENTED, why: WHY },
            { quote: "Kevin from the phone company", why: "A real company wouldn't say that." },
          ],
          highlight: 0,
          provider: "astra" as const,
          latencyMs: 5,
          fellBack: false,
        }),
        log: () => {},
      },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.level).toBe("stop");
    expect(body.reasons[0].quote).toBe("");
    expect(body.reasons[0].why).toBe(WHY);
    expect(body.reasons[1].quote).toBe("Kevin from the phone company");
  });

  test("compose: a reason with no quote sends only the advice line", () => {
    const { text } = composeHelperEmail({
      trigger: "stop",
      startTime: "2026-12-16T16:30:00.000Z",
      verdict: "stop",
      reasons: [{ quote: "", why: WHY }],
      timeZone: "America/Toronto",
      now: new Date("2026-12-17T00:00:00.000Z"),
    });
    expect(text).toContain(`My Call Helper told them: "${WHY}"`);
    expect(text).not.toContain("The caller said");
  });

  test("live STOP with an invented quote: STOP and the reason stay, no THEY SAID, the email carries no quote", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    let posted: { call?: { reasons?: Array<{ quote: string; why: string }> } } | null = null;
    await routeChecks(page, () => ({
      level: "stop",
      notes: ["Asks for a password."],
      reasons: [{ quote: INVENTED, why: WHY }],
      highlight: 0,
    }));
    await page.route("**/api/helper-email", async (route) => {
      posted = JSON.parse(route.request().postData() ?? "{}");
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);
    await expect(stop).toContainText("STOP");
    await expect(stop).toContainText(WHY);
    await expect(page.getByTestId("stop-quote")).toHaveCount(0);
    await expect(stop.getByText("THEY SAID")).toHaveCount(0);
    await expect(page.getByText(INVENTED)).toHaveCount(0);
    await expect.poll(() => posted?.call?.reasons?.[0]?.quote).toBe("");
    const sent = posted as { call?: { reasons?: Array<{ quote: string; why: string }> } } | null;
    expect(sent?.call?.reasons?.[0]?.why).toBe(WHY);

    // Designer: with the quote left out, STOP hugs its words. The space under the false-alarm
    // link is the card's own bottom padding, at 390x844, 1280x800, and a phone on its side.
    const spaceUnderLink = () =>
      page.evaluate(() => {
        const card = document.querySelector<HTMLElement>('[data-testid="status-stop"]')!;
        const wrap = document.querySelector<HTMLElement>('[data-testid="warning-space"]')!;
        const link = document.querySelector<HTMLElement>('[data-testid="false-alarm"]')!;
        const said = document.querySelector<HTMLElement>(".v4-said-label")!;
        const pad = parseFloat(getComputedStyle(card).paddingBottom);
        const cardBox = card.getBoundingClientRect();
        const wrapBox = wrap.getBoundingClientRect();
        return {
          gap: Math.round((cardBox.bottom - link.getBoundingClientRect().bottom) * 10) / 10,
          pad: Math.round(pad * 10) / 10,
          minHeight: getComputedStyle(card).minHeight,
          wrapMinHeight: getComputedStyle(wrap).minHeight,
          wrapExtra: Math.round((wrapBox.height - cardBox.height) * 10) / 10,
          saidGap: Math.round((said.getBoundingClientRect().top - cardBox.bottom) * 10) / 10,
        };
      });
    for (const [width, height] of [[390, 844], [1280, 800], [844, 390]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const space = await spaceUnderLink();
      expect(space.minHeight, `${width}x${height}: STOP with no quote does not keep the shared height`).toBe("0px");
      expect(space.wrapMinHeight, `${width}x${height}: the warning space hugs with the card`).toBe("0px");
      expect(Math.abs(space.wrapExtra), `${width}x${height}: warning space is ${space.wrapExtra}px taller than the card`).toBeLessThanOrEqual(1);
      expect(Math.abs(space.gap - space.pad), `${width}x${height}: ${space.gap}px under the link, padding ${space.pad}px`).toBeLessThanOrEqual(1);
      // "WHAT THEY SAID" has 16px of its own padding above the words. Anything past that is empty red.
      expect(space.saidGap, `${width}x${height}: WHAT THEY SAID starts ${space.saidGap}px under the card`).toBeGreaterThanOrEqual(0);
      expect(space.saidGap, `${width}x${height}: WHAT THEY SAID starts ${space.saidGap}px under the card`).toBeLessThanOrEqual(24);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: "proof/384/384-stop-invented-390.png" });
  });

  test("live STOP with an invented quote at 200%: the card hugs its words", async ({ page }) => {
    test.setTimeout(60_000);
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.setViewportSize({ width: 320, height: 568 });
    await routeChecks(page, () => ({
      level: "stop",
      notes: ["Asks for a password."],
      reasons: [{ quote: INVENTED, why: WHY }],
      highlight: 0,
    }));
    await page.route("**/api/helper-email", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);
    await expect(page.getByTestId("stop-quote")).toHaveCount(0);
    // Text step 4 sets a 272px floor on the warning space. With the quote left out, that floor must lift too.
    const space = await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('[data-testid="status-stop"]')!;
      const wrap = document.querySelector<HTMLElement>('[data-testid="warning-space"]')!;
      const link = document.querySelector<HTMLElement>('[data-testid="false-alarm"]')!;
      const said = document.querySelector<HTMLElement>(".v4-said-label")!;
      const pad = parseFloat(getComputedStyle(card).paddingBottom);
      const cardBox = card.getBoundingClientRect();
      const wrapBox = wrap.getBoundingClientRect();
      return {
        step: document.documentElement.getAttribute("data-text-step"),
        gap: Math.round((cardBox.bottom - link.getBoundingClientRect().bottom) * 10) / 10,
        pad: Math.round(pad * 10) / 10,
        minHeight: getComputedStyle(card).minHeight,
        wrapMinHeight: getComputedStyle(wrap).minHeight,
        wrapExtra: Math.round((wrapBox.height - cardBox.height) * 10) / 10,
        saidGap: Math.round((said.getBoundingClientRect().top - cardBox.bottom) * 10) / 10,
      };
    });
    expect(space.step).toBe("4");
    expect(space.minHeight, "320x568 200%: STOP with no quote does not keep the 272px floor").toBe("0px");
    expect(space.wrapMinHeight, "320x568 200%: the warning space does not keep the 272px floor").toBe("0px");
    expect(Math.abs(space.wrapExtra), `320x568 200%: warning space is ${space.wrapExtra}px taller than the card`).toBeLessThanOrEqual(1);
    expect(Math.abs(space.gap - space.pad), `320x568 200%: ${space.gap}px under the link, padding ${space.pad}px`).toBeLessThanOrEqual(1);
    expect(space.saidGap, `320x568 200%: WHAT THEY SAID starts ${space.saidGap}px under the card`).toBeGreaterThanOrEqual(0);
    expect(space.saidGap, `320x568 200%: WHAT THEY SAID starts ${space.saidGap}px under the card`).toBeLessThanOrEqual(24);
    await page.screenshot({ path: "proof/384/384-stop-invented-320-200.png" });
  });

  test("live Be careful with an invented quote: the card keeps Be careful and the reason, no quote line", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, () => ({
      level: "careful",
      notes: ["Says my account will be cut off today."],
      reasons: [{ quote: INVENTED, why: WHY }],
      highlight: 0,
    }));
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const card = page.getByTestId("status-careful");
    await expect(card).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);
    await expect(card).toContainText("Be careful");
    await expect(card).toContainText(WHY);
    await expect(page.getByTestId("reason")).toBeVisible();
    await expect(page.locator(".reason-quote")).toHaveCount(0);
    await expect(page.getByText(INVENTED)).toHaveCount(0);
    // Be careful keeps the shared warning height when its quote is left out.
    expect(await card.evaluate((el) => getComputedStyle(el).minHeight)).not.toBe("0px");
  });

  test("saved call with an invented quote (old record): the quote is not shown or read aloud; the reason is", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall(call);
    }, {
      id: "invented-1",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Call from 555-0123",
      about: [],
      notes: ["Asks for a password."],
      fullText: SAID,
      verdict: "stop",
      reasons: [{ quote: INVENTED, why: WHY }],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
    await page.goto(`${APP}call?id=invented-1`);
    await waitForHydration(page);
    const summary = page.getByTestId("call-summary");
    await expect(summary).toContainText(WHY);
    await expect(summary).toContainText("Scam warning");
    await expect(summary).not.toContainText(INVENTED);
    await page.getByRole("tab", { name: "Everything said" }).click();
    await expect(page.getByTestId("saved-full-text")).toContainText(SAID);
    await expect(page.getByTestId("saved-full-text")).not.toContainText(INVENTED);
    await page.getByRole("tab", { name: "Summary" }).click();
    // Read aloud: the reason without the invented quote.
    await page.evaluate(() => {
      const utterances: string[] = [];
      const synth = {
        cancel() {},
        speak(u: SpeechSynthesisUtterance) {
          utterances.push(u.text);
        },
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: false,
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
      (window as unknown as { __said: string[] }).__said = utterances;
    });
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __said: string[] }).__said.join(" ")))
      .toContain(WHY);
    const speech = await page.evaluate(() => (window as unknown as { __said: string[] }).__said.join(" "));
    expect(speech).not.toContain(INVENTED);
  });

  test("live STOP with an invented quote is saved with the quote blanked", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, () => ({
      level: "stop",
      notes: ["Asks for a password."],
      reasons: [{ quote: INVENTED, why: WHY }],
      highlight: 0,
    }));
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("i-hung-up").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const id = new URL(page.url()).searchParams.get("id");
    expect(id).toBeTruthy();
    const stored = await page.evaluate(async (callId) => {
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ reasons: Array<{ quote: string; why: string }> }> } }).__myCallHelperDb;
      return db.getCall(callId);
    }, id!);
    expect(stored.reasons[0]?.why).toBe(WHY);
    expect(stored.reasons[0]?.quote).toBe("");
  });

  test("a hung check that later raises STOP blanks an invented quote", async () => {
    let clock = 0;
    const pending: Array<{ resolve: (r: Response) => void; body: { text: string; seq: number } }> = [];
    const fetchImpl = ((_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { text: string; seq: number };
      return new Promise<Response>((resolve) => pending.push({ resolve, body }));
    }) as typeof fetch;
    const states: LevelState[] = [];
    const client = createCheckClient({ onLevel: (s) => states.push(s), onUnavailable: () => {} }, { fetchImpl, now: () => clock });
    try {
      client.updateText(SAID, true);
      clock += SUPERSEDE_AFTER_MS;
      client.updateText(`${SAID} There is a problem with your account.`, true);
      await new Promise((r) => setTimeout(r, 300));
      expect(pending.length).toBe(2);
      pending[1].resolve(
        new Response(JSON.stringify({ ok: true, seq: pending[1].body.seq, level: "ok", notes: ["Says he is Kevin."], reasons: [], highlight: null }), {
          status: 200,
        }),
      );
      await new Promise((r) => setTimeout(r, 50));
      pending[0].resolve(
        new Response(
          JSON.stringify({
            ok: true,
            seq: pending[0].body.seq,
            level: "stop",
            notes: ["Asks for a password."],
            reasons: [{ quote: INVENTED, why: WHY }],
            highlight: 0,
          }),
          { status: 200 },
        ),
      );
      await new Promise((r) => setTimeout(r, 50));
      expect(client.state.level).toBe("stop");
      expect(client.state.reasons[0]?.why).toBe(WHY);
      expect(client.state.reasons[0]?.quote).toBe("");
    } finally {
      client.stop();
    }
  });

  test.describe("half-spoken line", () => {
    // Hang-up asks for a summary; these tests stub that request as unavailable so the saved quote is the one from the call.
    test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/] });

    const commitCount = (page: import("@playwright/test").Page) =>
      page.evaluate(() => {
        const pc = (window as unknown as { __fake?: { pcs: Array<{ dc: { sent: string[] } }> } }).__fake?.pcs.at(-1);
        return pc ? pc.dc.sent.filter((m) => m.includes("input_audio_buffer.commit")).length : -1;
      });

    /** Let the tone commit once, and finish that turn with words that are not the STOP line. */
    async function hearEarlierTurn(page: import("@playwright/test").Page) {
      await expect.poll(() => commitCount(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
      await page.evaluate(() => {
        const pc = (window as unknown as { __fake: { pcs: Array<{ emit(e: unknown): void }> } }).__fake.pcs.at(-1)!;
        pc.emit({ type: "input_audio_buffer.committed", item_id: "earlier-1" });
        pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "earlier-1", transcript: "Hello there." });
      });
      await page.waitForTimeout(300);
    }

  test("STOP on a half-spoken line keeps the real quote in the saved call, Everything said, and the email", async ({ page }) => {
    test.setTimeout(90_000);
    const line = "Read me the code we just texted you";
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    let posted: { call?: { reasons?: Array<{ quote: string; why: string }> } } | null = null;
    await installFakeCall(page);
    await routeFakeCall(page, (text) =>
      text.includes(line)
        ? { level: "stop", notes: ["Asks me to read him the code."], reasons: [{ quote: line, why: WHY }], highlight: 0 }
        : { level: "ok", notes: ["Says he is Kevin."] },
    );
    await page.route("**/api/helper-email", async (route) => {
      posted = JSON.parse(route.request().postData() ?? "{}");
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (helper) => {
      const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
      await db.setHelper(helper);
    }, SARAH);
    await openRealListening(page);
    await hearEarlierTurn(page);
    await page.evaluate((words) => {
      const pc = (window as unknown as { __fake: { pcs: Array<{ emit(e: unknown): void }>; item: number } }).__fake;
      const item_id = `partial_${(pc.item += 1)}`;
      pc.pcs.at(-1)!.emit({ type: "conversation.item.input_audio_transcription.delta", item_id, delta: words });
    }, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("stop-quote")).toContainText(line);
    await expect.poll(() => posted?.call?.reasons?.[0]?.quote).toBe(line);

    const before = await commitCount(page);
    await page.getByTestId("i-hung-up").click();
    await expect.poll(() => commitCount(page), { timeout: 5_000 }).toBeGreaterThan(before);
    await page.evaluate((words) => {
      const pc = (window as unknown as { __fake: { pcs: Array<{ emit(e: unknown): void }> } }).__fake.pcs.at(-1)!;
      pc.emit({ type: "input_audio_buffer.committed", item_id: "hang-1" });
      pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "hang-1", transcript: words });
    }, line);
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const id = new URL(page.url()).searchParams.get("id");
    const stored = await page.evaluate(async (callId) => {
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ reasons: Array<{ quote: string }>; fullText: string }> } }).__myCallHelperDb;
      return db.getCall(callId);
    }, id!);
    expect(stored.reasons[0]?.quote).toBe(line);
    expect(stored.fullText).toContain(line);
    await page.getByRole("tab", { name: "Everything said" }).click();
    await expect(page.locator('[data-testid="transcript-row"][data-quoted="true"]')).toContainText(line);
  });

  test("STOP on a half-spoken line drops an invented quote from the saved call, Everything said, and the email", async ({ page }) => {
    test.setTimeout(90_000);
    const line = "Read me the code we just texted you";
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    let posted: { call?: { reasons?: Array<{ quote: string; why: string }> } } | null = null;
    await installFakeCall(page);
    await routeFakeCall(page, (text) =>
      text.includes(line)
        ? { level: "stop", notes: ["Asks for a password."], reasons: [{ quote: INVENTED, why: WHY }], highlight: 0 }
        : { level: "ok", notes: ["Says he is Kevin."] },
    );
    await page.route("**/api/helper-email", async (route) => {
      posted = JSON.parse(route.request().postData() ?? "{}");
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (helper) => {
      const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
      await db.setHelper(helper);
    }, SARAH);
    await openRealListening(page);
    await hearEarlierTurn(page);
    await page.evaluate((words) => {
      const pc = (window as unknown as { __fake: { pcs: Array<{ emit(e: unknown): void }>; item: number } }).__fake;
      const item_id = `partial_${(pc.item += 1)}`;
      pc.pcs.at(-1)!.emit({ type: "conversation.item.input_audio_transcription.delta", item_id, delta: words });
    }, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("stop-quote")).toHaveCount(0);
    await expect.poll(() => posted?.call?.reasons?.[0]?.quote ?? null).toBe("");

    const before = await commitCount(page);
    await page.getByTestId("i-hung-up").click();
    await expect.poll(() => commitCount(page), { timeout: 5_000 }).toBeGreaterThan(before);
    await page.evaluate((words) => {
      const pc = (window as unknown as { __fake: { pcs: Array<{ emit(e: unknown): void }> } }).__fake.pcs.at(-1)!;
      pc.emit({ type: "input_audio_buffer.committed", item_id: "hang-1" });
      pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "hang-1", transcript: words });
    }, line);
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const id = new URL(page.url()).searchParams.get("id");
    const stored = await page.evaluate(async (callId) => {
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ reasons: Array<{ quote: string; why: string }> }> } }).__myCallHelperDb;
      return db.getCall(callId);
    }, id!);
    expect(stored.reasons[0]?.why).toBe(WHY);
    expect(stored.reasons[0]?.quote).toBe("");
    await page.getByRole("tab", { name: "Everything said" }).click();
    await expect(page.locator('[data-testid="transcript-row"][data-quoted="true"]')).toHaveCount(0);
    await expect(page.getByTestId("saved-full-text")).not.toContainText(INVENTED);
  });
  });
});
