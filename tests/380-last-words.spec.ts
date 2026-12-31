import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, type CheckLog, settledCallPress } from "./listening-script";
import { createCheckClient, MAX_IN_FLIGHT, SUPERSEDE_AFTER_MS } from "../lib/listening/check-client";
import { fr } from "../lib/i18n/fr";
import { es } from "../lib/i18n/es";
import { frReviewed } from "../lib/i18n/fr.reviewed";
import { esReviewed } from "../lib/i18n/es.reviewed";

// Issue 380 (designer 2026-12-26, PM 2026-12-27): after hang-up the last words are
// checked once before the call is treated as finished. Fake providers only.

const FIRST = SAMPLE_LINES[0];
const STOP_LINE = SAMPLE_LINES[4];
const CAREFUL_LINE = SAMPLE_LINES[1];
const STOP_QUOTE = "Read me the code we just texted you";
const STOP_WHY = "That code unlocks your account. Keep it private.";
const CAREFUL_WHY = "Real companies don't rush you like this.";
const NO_CALL_BACK = "Don't call them back.";
const UNCHECKED_HEADING = "I couldn't check this call";
const PARTLY_HEADING = "I couldn't check all of this call";

async function savedCall(page: import("@playwright/test").Page, id?: string) {
  return page.evaluate(async (id) => {
    const db = (window as unknown as { __myCallHelperDb: { getAllCalls(): Promise<Array<Record<string, unknown>>> } }).__myCallHelperDb;
    const calls = await db.getAllCalls();
    return (id ? calls.find((call) => call.id === id) : calls[0]) ?? null;
  }, id);
}

async function holdChecks(
  page: import("@playwright/test").Page,
  shouldHold: (text: string) => boolean,
): Promise<{ release: () => void; log: CheckLog }> {
  const log: CheckLog = [];
  let release: (() => void) | null = null;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await routeChecks(page, sampleReply, log);
  await page.route("**/api/check", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
    log.push({ text: body.text, seq: body.seq });
    if (shouldHold(body.text)) await held;
    const r = sampleReply(body.text);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        seq: body.seq,
        level: r.level,
        notes: r.notes,
        reasons: r.reasons ?? [],
        highlight: r.highlight ?? null,
        provider: "test",
        fellBack: false,
      }),
    });
  });
  return { release: () => release?.(), log };
}

/** Stay here ignores a press in the first 600 ms after the after-call card appears. */
async function stayThenSee(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("after-stay")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(700);
  await settledCallPress(page.getByTestId("after-stay"));
  await expect(page.getByTestId("after-see")).toBeEnabled();
  await settledCallPress(page.getByTestId("after-see"));
}

/** Hold readwrite completion callbacks exactly as the after-call fit audit does. */
async function hangSaves(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const desc = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true,
      get() { return desc.get!.call(this); },
      set(fn: ((this: IDBTransaction, event: Event) => unknown) | null) {
        desc.set!.call(this, this.mode === "readwrite" && fn ? () => {} : fn);
      },
    });
  });
}

test.describe("380 last words", () => {
  test("a last STOP line shows the after-call STOP card, with no I hung up", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();

    // While the last check is held, the after-call card waits: no new line, no spinner text.
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Checking…")).toHaveCount(0);
    await expect(page.getByText(/spinner/i)).toHaveCount(0);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);

    release();
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible({ timeout: 10_000 });
    await expect(stop).toContainText("STOP");
    await expect(stop).toContainText(NO_CALL_BACK);
    await expect(stop).toContainText(STOP_WHY);
    await expect(page.getByTestId("stop-quote")).toContainText(STOP_QUOTE);
    await expect(page.getByTestId("stop-call")).toContainText("Call");
    await expect(page.getByTestId("stop-call")).toContainText("Sarah");
    await expect(page.getByTestId("after-see")).toHaveText("See the summary");
    await expect(page.getByTestId("false-alarm")).toHaveText("This is a false alarm");
    await expect(page.getByTestId("i-hung-up")).toHaveCount(0);
    await expect(page.getByText("Hang up now.")).toHaveCount(0);
    await expect(page.getByTestId("after-open")).toHaveCount(0);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
    await expect(page.getByTestId("top-bar-help")).toBeVisible();
    await expect(page.getByTestId("listening-timer")).toHaveCount(0);
    await expect(page).toHaveTitle("Your call · My Call Helper");
    await expect(page.getByText("Listening", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading",{level:1,name:"Call ended"})).toHaveCount(1);
    await expect(page.getByTestId("buzz-indicator")).toHaveCount(0);
    await expect(page.getByTestId("stop-listening")).toHaveCount(0);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
  });

  test("a last Be careful line is saved as Be careful with its reason", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("cut off today"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, CAREFUL_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    expect((await savedCall(page))?.verdict).toBe("ok");
    release();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await stayThenSee(page);
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    const saved = await savedCall(page);
    expect(saved?.verdict).toBe("careful");
    expect(JSON.stringify(saved?.reasons ?? [])).toContain(CAREFUL_WHY);
    expect(saved?.checkedUpTo).toBe(String(saved?.fullText ?? "").length);
  });

  test("a held last check waits with no new line, then the earlier result stands after 10 seconds", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Checking…")).toHaveCount(0);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
    await page.waitForTimeout(10_500);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
    await expect(page.getByTestId("after-card")).toBeVisible();
    await settledCallPress(page.getByTestId("after-stay"));
    await settledCallPress(page.getByTestId("after-see"));
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const saved = await savedCall(page);
    expect(saved?.verdict).toBe("ok");
    expect(saved?.checked).toBe(true);
    expect(typeof saved?.checkedUpTo).toBe("number");
    expect((saved?.checkedUpTo as number) < String(saved?.fullText ?? "").length).toBe(true);
  });

  test.describe("failed last check", () => {
    test.use({ allowedConsoleErrors: [/503|Failed to load resource/] });

    for (const beforePress of [false, true]) {
    test(`a failed check ${beforePress ? "before stopping" : "after stopping"} is not saved as No warning signs`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await routeChecks(page, sampleReply);
      let release!: () => void;
      const hold = new Promise<void>(resolve => { release = resolve; });
      await page.route("**/api/check", async (route) => {
        const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
        if (body.text.includes("Read me the code")) {
          await hold;
          await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
          return;
        }
        const r = sampleReply(body.text);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            seq: body.seq,
            level: r.level,
            notes: r.notes,
            reasons: r.reasons ?? [],
            highlight: r.highlight ?? null,
            provider: "test",
            fellBack: false,
          }),
        });
      });
      await page.route("**/api/summary", (r) =>
        r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
      );
      await openScripted(page, { helper: SARAH });
      await say(page, FIRST);
      await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
      await say(page, STOP_LINE);
      if (beforePress) {
        release();
        await expect(page.getByTestId("problem-d")).toBeVisible();
      }
      await page.getByTestId("stop-listening").click();
      await expect(page.getByTestId("after-card")).toBeVisible();
      if (!beforePress) release();
      await stayThenSee(page);
      await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
      await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText("No warning signs")).toHaveCount(0);
      const heading = page.getByTestId("verdict-card").getByRole("heading");
      await expect(heading).toHaveText(new RegExp(`${UNCHECKED_HEADING}|${PARTLY_HEADING}`));
    });
    }
  });

  test("a STOP found after hang-up sends the helper email once", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    let posts = 0;
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await page.route("**/api/helper-email", async (route) => {
      posts += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => posts, { timeout: 10_000 }).toBe(1);
  });

  test("already at STOP: hang-up sends no extra last check", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(page, sampleReply, log);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    const before = log.length;
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    expect(log.length).toBe(before);
  });

  test("hanging saves: a last STOP is visible, its email goes once, and opening has a save deadline", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    let posts = 0;
    await page.route("**/api/helper-email", async (route) => {
      posts++;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    await hangSaves(page);
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("after-see")).toBeVisible();
    await expect.poll(() => posts).toBe(1);
    await settledCallPress(page.getByTestId("after-see"));
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 6000 });
    expect(posts).toBe(1);
  });

  test("hanging saves: last check ok shows the buttons when it answers", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const last = SAMPLE_LINES[2];
    const { release } = await holdChecks(page, (text) => text.includes(last));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    await hangSaves(page);
    await say(page, last);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page.getByTestId("after-open")).toHaveCount(0);
    release();
    await expect(page.getByTestId("after-open")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("after-stay")).toBeVisible();
    await settledCallPress(page.getByTestId("after-open"));
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 6000 });
  });

  test("hanging saves: already STOP exposes the buttons at once and sends no check", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(page, sampleReply, log);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    const before = log.length;
    await hangSaves(page);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page.getByTestId("after-open")).toBeVisible({ timeout: 2_000 });
    await expect(page.getByTestId("after-stay")).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page).toHaveURL(/\/listening/);
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 8000 });
    expect(log).toHaveLength(before);
  });

  test("a call with no words: hang-up sends no check and does not wait", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(page, sampleReply, log);
    await openScripted(page, { helper: SARAH });
    await page.evaluate(() => {
      (window as unknown as { __myCallHelperScriptFinish?: () => Promise<void> }).__myCallHelperScriptFinish = () =>
        new Promise(() => {});
    });
    const started = Date.now();
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("after-open")).toBeVisible({ timeout: 2_000 });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(log.length).toBe(0);
  });

  test("leaving during the wait still saves the call", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const saved = await savedCall(page);
    expect(saved).not.toBeNull();
    expect(String(saved?.fullText ?? "")).toContain(FIRST);
  });

  test("MAX_IN_FLIGHT older checks: finishLast waits for a slot, then sends the final text once", async () => {
    type Sent = { text: string; seq: number };
    type Pending = { body: Sent; resolve: (r: Response) => void; reject: (e: unknown) => void };
    const pending: Pending[] = [];
    const sent: Sent[] = [];
    const fetchImpl = ((_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Sent;
      sent.push(body);
      return new Promise<Response>((resolve, reject) => {
        pending.push({ body, resolve, reject });
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }) as typeof fetch;
    let clock = 0;
    const client = createCheckClient(
      { onLevel: () => {}, onUnavailable: () => {} },
      { fetchImpl, now: () => clock },
    );
    try {
      client.updateText("Hello.", true);
      clock = SUPERSEDE_AFTER_MS;
      client.updateText("Hello. More.", true);
      expect(sent).toHaveLength(MAX_IN_FLIGHT);
      const done = client.finishLast("Hello. More. Last words.", "Hello. More. Last words.".length, 10_000);
      await new Promise((r) => setTimeout(r, 30));
      expect(sent, "no send while both slots are taken").toHaveLength(MAX_IN_FLIGHT);
      pending[0].resolve(
        new Response(JSON.stringify({ ok: true, seq: pending[0].body.seq, level: "ok", notes: ["n"], reasons: [], highlight: null }), {
          status: 200,
        }),
      );
      await expect.poll(() => sent.length).toBe(MAX_IN_FLIGHT + 1);
      expect(sent[sent.length - 1].text).toContain("Last words.");
      pending[1].resolve(
        new Response(JSON.stringify({ ok: true, seq: pending[1].body.seq, level: "ok", notes: ["n"], reasons: [], highlight: null }), {
          status: 200,
        }),
      );
      pending[2].resolve(
        new Response(JSON.stringify({ ok: true, seq: pending[2].body.seq, level: "ok", notes: ["n"], reasons: [], highlight: null }), {
          status: 200,
        }),
      );
      await done;
      expect(sent.filter((s) => s.text.includes("Last words."))).toHaveLength(1);
    } finally {
      client.stop();
    }
  });

  test("already STOP: the 5 s countdown opens even while the save is still in flight", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => {
      (window as unknown as { __holdFinish?: Promise<void> }).__holdFinish = new Promise<void>((resolve) => {
        (window as unknown as { __releaseFinish?: () => void }).__releaseFinish = resolve;
      });
      (window as unknown as { __myCallHelperScriptFinish?: () => Promise<void> }).__myCallHelperScriptFinish = () =>
        (window as unknown as { __holdFinish: Promise<void> }).__holdFinish;
    });
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("after-open")).toBeVisible({ timeout: 2_000 });
    await expect(page.getByTestId("after-stay")).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page).toHaveURL(/\/listening/);
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 8000 });
    await page.evaluate(() => (window as unknown as { __releaseFinish?: () => void }).__releaseFinish?.());
  });

  test("no helper: the trust line stands once, and See the summary opens the saved call", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: null });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-call-trust")).toHaveCount(1);
    await expect(page.getByTestId("stop-call-trust")).toHaveText("Call someone you trust.");
    await expect(page.getByTestId("after-see")).toHaveText("See the summary");
    await settledCallPress(page.getByTestId("after-see"));
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
  });

  test("See the summary opens the same saved call as the after-call card", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    const bar = page.getByTestId("listen-bar");
    const see = bar.getByTestId("after-see");
    const call = bar.getByTestId("stop-call");
    await expect(call).toHaveAttribute("data-v5-button", "stop-plain");
    await expect(call).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(see).toHaveAttribute("data-v5-button", "plain");
    await expect(see).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(see).toHaveCSS("border-radius", "12px");
    expect((await call.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    expect((await see.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    expect((await see.boundingBox())!.y).toBeGreaterThanOrEqual((await call.boundingBox())!.y + (await call.boundingBox())!.height);
    await settledCallPress(page.getByTestId("after-see"));
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveTitle("Call summary · My Call Helper");
  });

  test("This is a false alarm after hang-up records a false alarm and shows no Well done", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    // A newly displayed warning protects its actions for 600ms.
    await page.waitForTimeout(650);
    await page.getByTestId("false-alarm").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("after-card")).not.toContainText("Well done");
    await stayThenSee(page);
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const saved = await savedCall(page);
    expect(saved?.falseAlarm).toBe(true);
    expect(saved?.hungUp).toBe(false);
  });

  test("Stop pressed twice sends one last check and one helper email", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    let posts = 0;
    const { release, log } = await holdChecks(page, (text) => text.includes("Read me the code"));
    await page.route("**/api/helper-email", async (route) => {
      posts += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await page.getByTestId("stop-listening").click({ timeout: 500 }).catch(() => {});
    release();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => posts, { timeout: 10_000 }).toBe(1);
    expect(log.filter((c) => c.text.includes("Read me the code")).length).toBe(1);
  });

  test("reload during the wait keeps the call and its result", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await holdChecks(page, (text) => text.includes("Read me the code"));
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    expect(id).toBeTruthy();
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBeNull();
    await page.reload();
    await waitForHydration(page);
    // Reloading the explicit scripted source can open a fresh scripted call.
    // Check the ended record by its original ID.
    const saved = await savedCall(page, id!);
    expect(saved).not.toBeNull();
    expect(String(saved?.fullText ?? "")).toContain(FIRST);
    expect(saved?.verdict).toBe("ok");
  });

  test.describe("late last check", () => {
    test.use({ allowedConsoleErrors: [/503|Failed to load resource/] });

    test("a late last check leaves the call partly checked", async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await holdChecks(page, (text) => text.includes("Read me the code"));
      await page.route("**/api/summary", (r) =>
        r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
      );
      await openScripted(page, { helper: SARAH });
      await say(page, FIRST);
      await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
      await say(page, STOP_LINE);
      await page.getByTestId("stop-listening").click();
      await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(10_500);
      await settledCallPress(page.getByTestId("after-stay"));
      await settledCallPress(page.getByTestId("after-see"));
      await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
      await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText(PARTLY_HEADING);
    });
  });

  test("stop() while waitSlot waits with two checks in flight returns", async () => {
    const fetchImpl: typeof fetch = (_input, init) => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    });
    let clock = 1_000;
    let n = 0;
    const countingFetch = ((...args: Parameters<typeof fetch>) => {
      n += 1;
      return fetchImpl(...args);
    }) as typeof fetch;
    const client = createCheckClient(
      { onLevel: () => {}, onUnavailable: () => {} },
      { fetchImpl: countingFetch, now: () => clock },
    );
    try {
      client.updateText("Hello there my friend", true, 21);
      for (let i = 0; i < 12 && n < 2; i++) {
        clock += 5_000;
        client.updateText("Hello there my friend number " + i, true, 30);
        await new Promise((r) => setTimeout(r, 300));
      }
      expect(n).toBe(MAX_IN_FLIGHT);
      const done = client.finishLast("Hello there my friend the very last words", 40, 10_000);
      await new Promise((r) => setTimeout(r, 50));
      const started = Date.now();
      client.stop();
      expect(Date.now() - started).toBeLessThan(1_000);
      await Promise.race([
        done,
        new Promise((_, reject) => setTimeout(() => reject(new Error("finishLast did not return after stop")), 2_000)),
      ]);
      expect(n, "stop must not send the final text on a freed slot").toBe(MAX_IN_FLIGHT);
    } finally {
      client.stop();
    }
  });

  test("leave /listening during the wait with two hanging checks: My calls opens and can be used", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(page, sampleReply, log);
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      log.push({ text: body.text, seq: body.seq });
      await new Promise(() => {});
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect.poll(() => log.length, { timeout: 10_000 }).toBe(1);
    await page.waitForTimeout(SUPERSEDE_AFTER_MS + 200);
    await say(page, CAREFUL_LINE);
    await expect.poll(() => log.length, { timeout: 10_000 }).toBe(2);
    await say(page, STOP_LINE);
    await expect(page.getByTestId("live-finished")).toContainText(STOP_LINE);
    expect(log).toHaveLength(2);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("my-calls-screen")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("start-card").getByRole("button")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("start-card").getByRole("button").click();
    await expect(page).not.toHaveURL(/\/my-calls\/?$/, { timeout: 10_000 });
    expect(log, "leaving while the final text waits must send no further check").toHaveLength(2);
  });

  test("last check STOP without a quote: no extra check after hang-up", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    let releaseStop!: () => void;
    const heldStop = new Promise<void>((resolve) => { releaseStop = resolve; });
    await routeChecks(page, sampleReply, log);
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      log.push({ text: body.text, seq: body.seq });
      const stopNoQuote = body.text.includes("Read me the code");
      if (stopNoQuote) await heldStop;
      const r = stopNoQuote
        ? {
            level: "stop" as const,
            notes: ["Asks me to read him the code he texted."],
            reasons: [{ quote: "", why: STOP_WHY }],
            highlight: 0,
          }
        : sampleReply(body.text);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: r.level,
          notes: r.notes,
          reasons: r.reasons ?? [],
          highlight: r.highlight ?? null,
          provider: "test",
          fellBack: false,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    releaseStop();
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-quote")).toHaveCount(0);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
    await expect(page.getByTestId("top-bar-help")).toBeVisible();
    await expect(page.getByTestId("listening-timer")).toHaveCount(0);
    await page.waitForTimeout(3_000);
    expect(log.map(({ text }) => text)).toEqual([FIRST, `${FIRST} ${STOP_LINE}`]);
  });

  for (const helper of [SARAH, null] as const) {
    for (const step of [0, 3, 4] as const) {
      test(`after-call STOP fit: 320x568 ${100 + step * 25}% ${helper ? "with helper" : "no helper"}`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
        await openScripted(page, { helper });
        const firstCheck = page.waitForResponse((r) => r.url().includes("/api/check") && r.ok());
        await say(page, FIRST);
        await firstCheck;
        await say(page, STOP_LINE);
        await page.getByTestId("stop-listening").click();
        release();
        await expect(page.getByTestId("status-stop")).toBeVisible();
        await expect(page.getByTestId("after-see")).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
        const measure = await page.evaluate(() => {
          const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
          const textRects = (el: HTMLElement) => {
            const range = document.createRange();
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            const rects: DOMRect[] = [];
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!node.textContent?.trim()) continue;
              range.selectNodeContents(node);
              rects.push(...[...range.getClientRects()].filter((r) => r.width > 0));
            }
            return rects;
          };
          const measureText = (el: HTMLElement) => {
            const bounds = el.getBoundingClientRect();
            const lines = textRects(el);
            return {
              x: bounds.x, y: bounds.y, right: bounds.right, bottom: bounds.bottom,
              width: bounds.width, height: bounds.height,
              radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
              lines: new Set(lines.map((r) => Math.round(r.top))).size,
              clipped: lines.some((r) => r.left < bounds.left - 1 || r.right > bounds.right + 1 ||
                r.top < bounds.top - 1 || r.bottom > bounds.bottom + 1),
            };
          };
          const see = measureText(document.querySelector<HTMLElement>('[data-testid="after-see"]')!);
          const other = measureText(document.querySelector<HTMLElement>('[data-testid="stop-call"], [data-testid="stop-call-trust"]')!);
          const css = bar ? getComputedStyle(bar) : null;
          const body = document.querySelector<HTMLElement>("[data-listening-body]")!;
          const card = body.querySelector<HTMLElement>('[data-testid="status-stop"]')!;
          const viewport = body.getBoundingClientRect();
          return {
            see, other,
            barWidth: bar && css ? bar.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) : null,
            stopVisible: card.querySelector(".stop-word")!.getBoundingClientRect().bottom <= viewport.bottom,
            instructionVisible: card.querySelector(".stop-line")!.getBoundingClientRect().bottom <= viewport.bottom,
            instructionBottom: card.querySelector(".stop-line")!.getBoundingClientRect().bottom,
            viewportBottom: viewport.bottom,
            headerHeight: document.querySelector("header")!.getBoundingClientRect().height,
            scrollTop: body.scrollTop,
            scrollWidth: document.documentElement.scrollWidth,
          };
        });
        console.log("380 V5 fit", JSON.stringify(measure));
        expect(measure.scrollWidth).toBeLessThanOrEqual(320);
        expect(measure.see.clipped).toBe(false);
        expect(measure.other.clipped).toBe(false);
        expect(measure.see.height).toBeGreaterThanOrEqual(48);
        if (step < 3) expect(measure.other.bottom).toBeLessThanOrEqual(measure.see.y);
        else {
          const bar = page.getByTestId("listen-bar");
          const card = page.getByTestId("status-stop");
          if (!helper && step === 4) {
            await expect(bar).toHaveCount(0);
            await expect(card.getByTestId("after-see")).toBeVisible();
            await expect(card.getByTestId("stop-call-trust")).toBeVisible();
          } else {
            await expect(bar.getByTestId(helper ? "stop-call" : "after-see")).toBeVisible();
            await expect(card.getByTestId(helper ? "after-see" : "stop-call-trust")).toBeVisible();
          }
          expect(measure.scrollTop).toBe(0);
          await page.screenshot({ path: testInfo.outputPath(`late-stop-${helper ? "helper" : "no-helper"}-320x568-${100 + step * 25}.png`), animations: "disabled" });
          expect(measure.instructionVisible).toBe(true);
        }
        if (helper) {
          expect(measure.other.height).toBeGreaterThanOrEqual(56);
          expect(measure.other.width).toBeCloseTo(measure.barWidth!, 0);
          expect(measure.other.radius).toBe(12);
        } else {
          await expect(page.getByTestId("stop-call-trust")).toHaveCount(1);
        }
        expect(measure.stopVisible).toBe(true);
        const summary = page.getByTestId("after-see");
        await expect(summary).toBeEnabled();
        if (step < 3 || (!helper && step === 3)) {
          await expect(summary).toHaveAttribute("data-v5-button", "plain");
          expect(measure.see.width).toBeCloseTo(measure.barWidth!, 0);
        } else {
          await expect(summary).not.toHaveAttribute("data-v5-button", "plain");
          await expect(summary).toHaveCSS("text-decoration-line", "underline");
          await expect(summary).toHaveCSS("color", "rgb(255, 255, 255)");
        }
        await settledCallPress(summary);
        await expect(page).toHaveURL(/\/call\?id=/);
      });
    }
  }

  test("French and Spanish Don't call them back lines match the reviewed wording", () => {
    expect(fr.listening.advice.stop.noCallBack).toBe("Ne les rappelez pas.");
    expect(es.listening.advice.stop.noCallBack).toBe("No les devuelva la llamada.");
    expect(frReviewed["listening.advice.stop.noCallBack"]).toBe(true);
    expect(esReviewed["listening.advice.stop.noCallBack"]).toBe(true);
  });

  for (const [width, height, step] of [[390, 844, 0], [320, 568, 4]] as const) {
    test(`the waiting after-call card hugs its words with no count or buttons, ${width}x${height} ${100 + step * 25}%`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      const last = SAMPLE_LINES[2];
      const { release } = await holdChecks(page, (text) => text.includes(last));
      await openScripted(page, { helper: SARAH });
      const firstCheck = page.waitForResponse((r) => r.url().includes("/api/check") && r.ok());
      await say(page, FIRST);
      await firstCheck;
      await say(page, last);
      await page.getByTestId("stop-listening").click();
      const card = page.getByTestId("after-card");
      await expect(card).toBeVisible();
      await expect(card).toHaveCSS("opacity", "1");
      await expect(card.getByTestId("after-count")).toHaveCount(0);
      await expect(page.getByTestId("after-open")).toHaveCount(0);
      await expect(page.getByTestId("after-stay")).toHaveCount(0);
      const before = await card.boundingBox();
      const heading = await card.getByTestId("after-title").boundingBox();
      release();
      await expect(page.getByTestId("after-open")).toBeVisible();
      await expect(page.getByTestId("after-stay")).toBeVisible();
      await expect(card.getByTestId("after-count")).toBeVisible();
      const after = await card.boundingBox();
      expect(after!.height).toBeGreaterThan(before!.height);
      expect((await card.getByTestId("after-title").boundingBox())!.y).toBeCloseTo(heading!.y, 0);
    });
  }

  test("proof pictures of after-call STOP and the waiting card", async ({ page }) => {
    test.setTimeout(180_000);
    const pics = process.env.MCH_380_PICS;
    test.skip(!pics, "pictures only when MCH_380_PICS is set");
    fs.mkdirSync(pics!, { recursive: true });
    const cells = [
      { w: 390, h: 844, step: 0, name: "390x844-100" },
      { w: 320, h: 568, step: 0, name: "320x568-100" },
      { w: 320, h: 568, step: 4, name: "320x568-200" },
    ] as const;

    const waitingHold = await holdChecks(page, (text) => text.includes("Read me the code"));
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await openScripted(page, { helper: SARAH });
    await say(page, FIRST);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
    await say(page, STOP_LINE);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("after-card")).toHaveCSS("opacity", "1");
    await page.screenshot({ path: path.join(pics!, "380-waiting-after-card-390x844-100.png") });
    waitingHold.release();
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await settledCallPress(page.getByTestId("after-see"));
    await page.waitForURL(/\/call\?id=/);

    for (const helper of [SARAH, null] as const) {
      for (const cell of cells) {
        const { release } = await holdChecks(page, (text) => text.includes("Read me the code"));
        await page.setViewportSize({ width: cell.w, height: cell.h });
        await seedSettings(page, { textStep: cell.step, contrast: "normal" });
        await openScripted(page, { helper });
        // Short screens keep Stop in the top bar, so the bottom status chip is absent.
        const firstCheck = cell.h >= 701
          ? null
          : page.waitForResponse((r) => r.url().includes("/api/check") && r.ok(), { timeout: 15_000 });
        await say(page, FIRST);
        if (cell.h >= 701) {
          await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet", { timeout: 15_000 });
        } else {
          await expect(page.getByTestId("transcript-text")).toContainText(FIRST, { timeout: 15_000 });
          await firstCheck;
        }
        await say(page, STOP_LINE);
        await page.getByTestId("stop-listening").click();
        release();
        await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
        const who = helper ? "helper" : "no-helper";
        if (helper) await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah");
        await page.screenshot({ path: path.join(pics!, `380-after-stop-${who}-${cell.name}.png`), fullPage: true });
        await settledCallPress(page.getByTestId("after-see"));
        await page.waitForURL(/\/call\?id=/);
      }
    }
  });
});
