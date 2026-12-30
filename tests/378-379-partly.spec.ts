import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, SAMPLE_LINES, SARAH, say, sayPartial } from "./listening-script";
import { applyReply, callOutcome, INITIAL_LEVEL_STATE, type CheckReply } from "../lib/listening/level";
import { partlyChecked } from "../lib/summary/display";
import type { CallRecord } from "../lib/db";

// A check answered, then later words were not checked, and the summary failed:
// the white card says "I couldn't check all of this call". A warning is never downgraded.
// #380's last check is not built, so that case is not covered here.

const PARTLY_HEADING = "I couldn't check all of this call";
const UNCHECKED_HEADING = "I couldn't check this call";
const PARTLY_LINE =
  "I checked some of this call for warning signs, but I couldn't check all of it. Please read Everything said. If anything worried you, please call the company on a number you trust.";

const FIRST = SAMPLE_LINES[0];
const MORE = SAMPLE_LINES[1];
const FULL = `${FIRST} ${MORE}`;
/** 50 letters. A check on this partial must not count those letters as finished reach. */
const LONG_PARTIAL = "Please stay on the line while I check your account";
/** The same line, finished shorter. */
const SHORT_FINISHED = LONG_PARTIAL.slice(0, 40);
/** 8 letters nobody checked after the finished line. */
const UNCHECKED_TAIL = "Call now";
const SHORT_PARTIAL = "Hi this is Kevin";

const reply = (seq: number, level: CheckReply["level"] = "ok"): CheckReply => ({
  seq,
  level,
  notes: ["Says he is Kevin from the phone company."],
  reasons: [],
  highlight: null,
});

function call(over: Partial<CallRecord> = {}): CallRecord {
  return {
    id: "c",
    startTime: "2026-12-27T01:00:00.000Z",
    length: 60,
    title: "Call from 555-0123",
    about: [],
    notes: ["Says he is Kevin from the phone company."],
    fullText: FULL,
    verdict: "ok",
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
    checked: true,
    checkedUpTo: FIRST.length,
    summaryFailed: true,
    ...over,
  };
}

async function seed(page: import("@playwright/test").Page, record: Record<string, unknown>): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (saved) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(saved);
  }, record);
}

async function mockSpeech(page: import("@playwright/test").Page): Promise<void> {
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
}

const said = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __said: string[] }).__said.join(" "));

/** Answer a check only while the running text is still the first line. Later checks fail. */
async function answerFirstLineOnly(page: import("@playwright/test").Page): Promise<void> {
  await page.route("https://api.openai.com/**", (route) => route.abort());
  await page.route("https://api.fireworks.ai/**", (route) => route.abort());
  await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
  await page.route("**/api/helper-email", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) }),
  );
  await page.route("**/api/summary", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
  );
  await page.route("**/api/check", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
    if (body.text.includes("cut off today")) {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        seq: body.seq,
        level: "ok",
        notes: ["Says he is Kevin from the phone company."],
        reasons: [],
        highlight: null,
      }),
    });
  });
}

async function storedCall(page: import("@playwright/test").Page): Promise<{ checked?: boolean; checkedUpTo?: number; fullText: string } | null> {
  return page.evaluate(async () => {
    const id = new URLSearchParams(location.search).get("id");
    const db = (window as unknown as {
      __myCallHelperDb: { getCall(id: string): Promise<{ checked?: boolean; checkedUpTo?: number; fullText: string } | undefined> };
    }).__myCallHelperDb;
    return id ? ((await db.getCall(id)) ?? null) : null;
  });
}

test.describe("partly checked call", () => {
  test("applyReply records how far the answered check reached; a stale reply and a reload state do not", () => {
    let state = applyReply(INITIAL_LEVEL_STATE, reply(1), FIRST);
    expect(state.judgedLength).toBe(FIRST.length);
    expect(state.notesSeq).toBe(1);
    expect(callOutcome(state)).toMatchObject({ checked: true, checkedUpTo: FIRST.length });

    const stale = applyReply(state, { ...reply(-1), notes: [] }, FULL);
    expect(stale.judgedLength).toBe(FIRST.length);
    expect(callOutcome(stale).checkedUpTo).toBe(FIRST.length);

    const older = applyReply(state, reply(1), FULL);
    expect(older.judgedLength).toBe(FIRST.length);

    state = applyReply(state, reply(2), FULL);
    expect(state.judgedLength).toBe(FULL.length);
    expect(callOutcome(state).checkedUpTo).toBe(FULL.length);

    const running = `${FIRST} ${LONG_PARTIAL}`;
    const partialOnly = applyReply(INITIAL_LEVEL_STATE, reply(1), running, null, FIRST.length);
    expect(partialOnly.judgedLength).toBe(FIRST.length);
    expect(callOutcome(partialOnly).checkedUpTo).toBe(FIRST.length);

    expect(callOutcome(INITIAL_LEVEL_STATE).checked).toBeUndefined();
    expect(callOutcome(INITIAL_LEVEL_STATE).checkedUpTo).toBeUndefined();
  });

  test("partlyChecked is true only for an ok call a check answered short of the saved words", () => {
    expect(partlyChecked(call())).toBe(true);
    expect(partlyChecked(call({ checkedUpTo: FULL.length }))).toBe(false);
    expect(partlyChecked(call({ verdict: "careful" }))).toBe(false);
    expect(partlyChecked(call({ verdict: "stop" }))).toBe(false);
    expect(partlyChecked(call({ summaryFailed: false }))).toBe(false);
    expect(partlyChecked(call({ fullText: "", notes: [] }))).toBe(false);
    expect(partlyChecked(call({ checkedUpTo: undefined }))).toBe(false);
    expect(partlyChecked(call({ checked: undefined }))).toBe(false);
    expect(partlyChecked(call(), true)).toBe(false);
  });
});

test.describe("partly checked call, live", () => {
  test.use({ allowedConsoleErrors: [/503|502|Failed to load resource|net::ERR_FAILED/] });

  test("first check answers, later checks fail: the saved call says it was not checked all the way", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await answerFirstLineOnly(page);
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await say(page, MORE);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });

    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", "unchecked");
    await expect(card.getByRole("heading")).toHaveText(PARTLY_HEADING);
    await expect(card).toContainText(PARTLY_LINE);
    await expect(page.getByText("No warning signs")).toHaveCount(0);
    await expect(card.locator("svg")).toHaveCount(0);

    await mockSpeech(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").click();
    await expect.poll(() => said(page)).toContain(PARTLY_HEADING);
    expect(await said(page)).toContain(PARTLY_LINE);
    expect(await said(page)).not.toContain("No warning signs");
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toHaveCount(0);

    const stored = await storedCall(page);
    expect(stored?.checked).toBe(true);
    expect(stored?.checkedUpTo).toBeLessThan(stored?.fullText.length ?? 0);

    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const label = page.getByTestId("call-row-label").first();
    await expect(label).toHaveText("Not checked");
    await expect(label).toHaveAttribute("data-verdict", "unchecked");
  });

  test("a later check on the full text keeps No warning signs when the summary fails", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("https://api.openai.com/**", (route) => route.abort());
    await page.route("https://api.fireworks.ai/**", (route) => route.abort());
    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: "ok",
          notes: ["Says he is Kevin from the phone company."],
          reasons: [],
          highlight: null,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await say(page, MORE);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "ok", { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card")).toContainText("No warning signs");
    const stored = await storedCall(page);
    expect(stored?.checkedUpTo).toBe(stored?.fullText.length);
  });

  test("reload after later words, with no new answered check, says the call was not checked all the way", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await answerFirstLineOnly(page);
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await say(page, MORE);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await page.getByTestId("listening-pill").waitFor({ timeout: 15_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(PARTLY_HEADING, { timeout: 20_000 });
    const stored = await storedCall(page);
    expect(stored?.checked).toBe(true);
    expect(stored?.checkedUpTo).toBeLessThan(stored?.fullText.length ?? 0);
  });

  test("reconnect: later words with no answered check stay partly checked; a check on the full text does not", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await answerFirstLineOnly(page);
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
    await expect(page.getByTestId("problem-c")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("listening-try-again")).toBeVisible();
    await page.waitForTimeout(650); // V5 new-action guard: the fixed recovery slot accepts presses after 600ms.
    await page.getByTestId("listening-try-again").click();
    await expect(page.getByTestId("problem-c")).toHaveCount(0, { timeout: 10_000 });
    await say(page, MORE);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(PARTLY_HEADING, { timeout: 20_000 });

    await page.unroute("**/api/check");
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: "ok",
          notes: ["Says he is Kevin from the phone company."],
          reasons: [],
          highlight: null,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
    await expect(page.getByTestId("problem-c")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("listening-try-again")).toBeVisible();
    await page.waitForTimeout(650); // V5 new-action guard: the fixed recovery slot accepts presses after 600ms.
    await page.getByTestId("listening-try-again").click();
    await expect(page.getByTestId("problem-c")).toHaveCount(0, { timeout: 10_000 });
    await say(page, MORE);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card")).toContainText("No warning signs", { timeout: 20_000 });
  });

  test("an early ok then a warning stays the warning when later checks fail", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("https://api.openai.com/**", (route) => route.abort());
    await page.route("https://api.fireworks.ai/**", (route) => route.abort());
    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      if (body.text.includes("AnyDesk")) {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
        return;
      }
      const careful = body.text.includes("cut off today");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: careful ? "careful" : "ok",
          notes: ["Says he is Kevin from the phone company."],
          reasons: careful ? [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }] : [],
          highlight: null,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await say(page, MORE);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "careful", { timeout: 15_000 });
    let laterCheckFailed = false;
    await page.unroute("**/api/check");
    await page.route("**/api/check", async (route) => {
      laterCheckFailed = true;
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
    });
    await say(page, SAMPLE_LINES[3]);
    await expect.poll(() => laterCheckFailed, { timeout: 20_000 }).toBe(true);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "careful");
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "careful", { timeout: 20_000 });
    await expect(page.getByText(PARTLY_HEADING)).toHaveCount(0);
    await expect(page.getByText(UNCHECKED_HEADING)).toHaveCount(0);
  });

  test("old records: no checked stays unchecked; checked with no reach stays No warning signs", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, {
      id: "old-unchecked",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Call from 555-0123",
      about: [],
      notes: ["Says he is Kevin from the phone company."],
      fullText: FIRST,
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
      summaryFailed: true,
    });
    await page.goto(`${APP}call?id=old-unchecked`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(UNCHECKED_HEADING);

    await seed(page, {
      id: "old-checked",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Call from 555-0123",
      about: [],
      notes: ["Says he is Kevin from the phone company."],
      fullText: FIRST,
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
      checked: true,
      summaryFailed: true,
    });
    await page.goto(`${APP}call?id=old-checked`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card")).toContainText("No warning signs");
  });

  test("the partly-checked heading fits at 320px and 200%", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await seed(page, {
      id: "fit-partly",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Call from 555-0123",
      about: [],
      notes: ["Says he is Kevin from the phone company."],
      fullText: FULL,
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
      checked: true,
      checkedUpTo: FIRST.length,
      summaryFailed: true,
    });
    await page.goto(`${APP}call?id=fit-partly`);
    await waitForHydration(page);
    const card = page.getByTestId("verdict-card");
    await expect(card.getByRole("heading")).toHaveText(PARTLY_HEADING);
    await page.evaluate(() => document.fonts.ready);
    const fit = await card.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const heading = el.querySelector("h2")!;
      const line = el.querySelector("p")!;
      const words = (node: Element) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()].every((r) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5);
      };
      return {
        sideways: document.documentElement.scrollWidth - innerWidth,
        cardInside: box.left >= -0.5 && box.right <= innerWidth + 0.5,
        headingFits: words(heading),
        lineFits: words(line),
      };
    });
    expect(fit.sideways).toBeLessThanOrEqual(0);
    expect(fit.cardInside).toBe(true);
    expect(fit.headingFits).toBe(true);
    expect(fit.lineFits).toBe(true);
  });

  test("a partial checked long, then finished shorter, then a short unchecked line: not checked all the way", async ({ page }) => {
    test.setTimeout(90_000);
    expect(LONG_PARTIAL.length).toBe(50);
    expect(SHORT_FINISHED.length).toBe(40);
    expect(UNCHECKED_TAIL.length).toBe(8);
    expect(`${SHORT_FINISHED} ${UNCHECKED_TAIL}`.length).toBeLessThan(LONG_PARTIAL.length);

    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.route("https://api.openai.com/**", (route) => route.abort());
    await page.route("https://api.fireworks.ai/**", (route) => route.abort());
    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      if (body.text !== LONG_PARTIAL) {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: "ok",
          notes: ["Says he is Kevin from the phone company."],
          reasons: [],
          highlight: null,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    await sayPartial(page, LONG_PARTIAL);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await say(page, SHORT_FINISHED);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
    await say(page, UNCHECKED_TAIL);
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(PARTLY_HEADING, { timeout: 20_000 });
    await expect(page.getByText("No warning signs")).toHaveCount(0);
    const stored = await storedCall(page);
    expect(stored?.checked).toBe(true);
    expect(stored?.fullText).toBe(`${SHORT_FINISHED} ${UNCHECKED_TAIL}`);
    expect(stored?.checkedUpTo).toBe(0);
    expect(stored?.checkedUpTo).toBeLessThan(stored?.fullText.length ?? 0);
  });

  test("a partial reworded longer, its finished text checked: fully checked", async ({ page }) => {
    test.setTimeout(90_000);
    expect(FIRST.length).toBeGreaterThan(SHORT_PARTIAL.length);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("https://api.openai.com/**", (route) => route.abort());
    await page.route("https://api.fireworks.ai/**", (route) => route.abort());
    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: "ok",
          notes: ["Says he is Kevin from the phone company."],
          reasons: [],
          highlight: null,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    await sayPartial(page, SHORT_PARTIAL);
    await say(page, FIRST);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "ok", { timeout: 20_000 });
    await expect(page.getByTestId("verdict-card")).toContainText("No warning signs");
    const stored = await storedCall(page);
    expect(stored?.fullText).toBe(FIRST);
    expect(stored?.checkedUpTo).toBe(stored?.fullText.length);
  });

  test("pictures: saved partly-checked call and the My calls row", async ({ page }) => {
    await seed(page, {
      id: "partly-proof",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Call from 555-0123",
      about: [],
      notes: ["Says he is Kevin from the phone company."],
      fullText: FULL,
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
      checked: true,
      checkedUpTo: FIRST.length,
      summaryFailed: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}call?id=partly-proof`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(PARTLY_HEADING);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "proof/378-379-partly/saved-390x844-100.png", fullPage: true });

    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(`${APP}call?id=partly-proof`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(PARTLY_HEADING);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "proof/378-379-partly/saved-320x568-200.png", fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("call-row-label").first()).toHaveText("Not checked");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "proof/378-379-partly/my-calls-390.png" });
  });
});

// Designer #500 comment 8111633534 and #501 comment 8111633895: exactly one
// white failure card. Only the unchecked card's own button follows the new fit rule.
for (const [width, height, step] of [[390, 844, 0], [320, 568, 4]] as const) {
  test(`500 unchecked white card and button fit ${width}x${height} ${100 + step * 25}%`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    for (const partly of [false, true]) {
      const id = partly ? "partly-card" : "unchecked-card";
      await seed(page, call({ id, checked: partly ? true : undefined, checkedUpTo: partly ? FIRST.length : undefined }));
      await page.goto(`${APP}call?id=${id}`);
      const card = page.getByTestId("verdict-card");
      await expect(card.getByRole("heading")).toHaveText(partly ? PARTLY_HEADING : UNCHECKED_HEADING);
      await expect(page.getByTestId("summary-failed-card")).toHaveCount(0);
      const button = card.getByTestId("show-everything-said");
      await expect(button).toHaveText("Show everything that was said");
      await page.evaluate(() => document.fonts.ready);
      const fit = await button.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const card = el.closest('[data-testid="verdict-card"]')!;
        const cs = getComputedStyle(el);
        const cardStyle = getComputedStyle(card);
        const text = el.querySelector("span") ?? el;
        const range = document.createRange();
        range.selectNodeContents(text);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        const date = document.querySelector('[data-testid="call-facts"]')!.getBoundingClientRect();
        const textStyle = getComputedStyle(text);
        const nowrap = document.createElement("span");
        nowrap.textContent = text.textContent;
        Object.assign(nowrap.style, { position: "fixed", visibility: "hidden", whiteSpace: "nowrap", width: "max-content", font: textStyle.font, letterSpacing: textStyle.letterSpacing });
        document.body.append(nowrap);
        const naturalWidth = nowrap.getBoundingClientRect().width;
        nowrap.remove();
        return {
          cardWidth: card.getBoundingClientRect().width,
          available: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
          naturalWidth,
          lines: new Set(rects.map((r) => Math.round(r.top))).size,
          outside: rects.some((r) => r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom),
          height: box.height,
          contentWidth: card.clientWidth - parseFloat(cardStyle.paddingLeft) - parseFloat(cardStyle.paddingRight),
          buttonWidth: box.width,
          beforeDate: card.getBoundingClientRect().bottom < date.top,
          gap: box.top - card.querySelector("p")!.getBoundingClientRect().bottom,
          padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft],
          decoration: cs.textDecorationLine,
        };
      });
      // PM 04:21Z: preserve the font and the card if the one-line label cannot fit.
      const fitsOneLine = fit.naturalWidth <= fit.available + 0.5;
      expect(fit.lines === 1).toBe(fitsOneLine);
      if (step === 4) expect(fit.lines).toBeGreaterThan(1);
      await expect(button).toHaveCSS("text-decoration-line", "underline");
      await expect(button).toHaveCSS("font-size", `${20 * (1 + step / 4)}px`);
      console.log(`500 ${id} ${width}x${height} ${100 + step * 25}%: ${JSON.stringify(fit)}`);
      expect(fit.outside).toBe(false);
      expect(fit.height).toBeGreaterThan(0);
      await button.scrollIntoViewIfNeeded();
      const hit=await button.evaluate(el=>{
        const r=el.getBoundingClientRect(), x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;
        return {height:r.height, pseudo:parseFloat(getComputedStyle(el,"::after").height)||0,top:el.contains(document.elementFromPoint(x,y-23.5)),bottom:el.contains(document.elementFromPoint(x,y+23.5))};
      });
      expect(Math.max(hit.height,hit.pseudo)).toBeGreaterThanOrEqual(48);
      expect(hit.top&&hit.bottom).toBe(true);
      expect(fit.buttonWidth).toBeLessThanOrEqual(fit.contentWidth + 1);
      expect(fit.beforeDate).toBe(true);
      expect(fit.gap).toBeCloseTo(16,0);
      expect(fit.decoration).toBe("underline");
      if (partly) await page.screenshot({ path: testInfo.outputPath(`partly-${width}-${100 + step * 25}.png`), fullPage: true });
      await button.click();
      await expect(page.getByRole("button", { name: "Everything said", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("saved-full-text")).toContainText(FIRST);
      await expect(button).toHaveCount(0);
    }
  });
}

test("500 summary-only failure retains its sorry card and valid verdict, including warnings", async ({ page }) => {
  for (const verdict of ["ok", "careful", "stop"] as const) {
    const id = `summary-only-${verdict}`;
    await seed(page, call({ id, verdict, checkedUpTo: verdict === "ok" ? FULL.length : FIRST.length }));
    await page.goto(`${APP}call?id=${id}`);
    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", verdict);
    await expect(page.getByTestId("summary-failed-card")).toBeVisible();
    await expect(card.getByTestId("show-everything-said")).toHaveCount(0);
    await expect(page.getByTestId("summary-failed-card").getByTestId("show-everything-said")).toBeVisible();
  }
});
