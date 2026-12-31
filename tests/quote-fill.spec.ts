import { settledCallPress } from "./listening-script";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type CheckLog } from "./listening-script";
import { applyReply, INITIAL_LEVEL_STATE } from "../lib/listening/level";
import { decideCheck } from "../lib/listening/check-trigger";

// Follow-up to #384: STOP can land before the quoted line is said, so the quote is blanked.
// When that line is said, up to 3 silent checks may fill the quote. An invented quote never fills.

const WHY = "That code unlocks your account. Keep it private.";
const QUOTE = "Read me the code we just texted you";
const INVENTED = "Send me your bank password right now";
const LINE4 = SAMPLE_LINES[3];
const LINE5 = SAMPLE_LINES[4];

const stopBlank = {
  level: "stop" as const,
  notes: ["Wants me to install AnyDesk so he can fix it."],
  reasons: [{ quote: QUOTE, why: WHY }],
  highlight: 0,
};

async function upToStop(page: import("@playwright/test").Page) {
  for (const line of SAMPLE_LINES.slice(0, 4)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("stop-quote")).toHaveCount(0);
}

test.describe("quote-fill after STOP", () => {
  test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/] });

  test("decideCheck: after STOP a finished line may send only while the quote is still needed", () => {
    const base = { text: "new words", lastSentText: "old", lastSentAt: 1, inFlight: false, level: "stop" as const, completedLine: true, now: 10_000 };
    expect(decideCheck(base)).toBe("skip");
    expect(decideCheck({ ...base, needsQuote: true })).toBe("send");
    expect(decideCheck({ ...base, needsQuote: true, completedLine: false })).toBe("skip");
  });

  test("applyReply: a later matching quote fills only the quote; an invented quote does not", () => {
    const stopped = applyReply(
      INITIAL_LEVEL_STATE,
      { seq: 1, level: "stop", notes: ["Asks for a code."], reasons: [{ quote: "", why: WHY }], highlight: 0 },
      LINE4,
    );
    const filled = applyReply(
      stopped,
      { seq: 2, level: "stop", notes: ["A different note."], reasons: [{ quote: QUOTE, why: WHY }], highlight: 0 },
      `${LINE4} ${LINE5}`,
    );
    expect(filled.level).toBe("stop");
    expect(filled.notes).toEqual(["Asks for a code."]);
    expect(filled.reasons).toEqual([{ quote: QUOTE, why: WHY }]);
    const invented = applyReply(
      stopped,
      { seq: 2, level: "stop", notes: ["A different note."], reasons: [{ quote: INVENTED, why: WHY }], highlight: 0 },
      `${LINE4} ${LINE5}`,
    );
    expect(invented.reasons[0]?.quote).toBe("");
    expect(invented.notes).toEqual(["Asks for a code."]);
  });

  test("the quote arrives after STOP, is saved, and the summary email retry carries it", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(
      page,
      (text) => (text.includes("AnyDesk") || text.includes("Read me the code") ? stopBlank : { level: "ok", notes: ["Says he is Kevin."] }),
      log,
    );
    const posts: Array<{ trigger?: string; call?: { reasons?: Array<{ quote: string }> } }> = [];
    await page.route("**/api/helper-email", async (route) => {
      posts.push(JSON.parse(route.request().postData() ?? "{}"));
      const trigger = posts.at(-1)?.trigger;
      await route.fulfill({
        status: trigger === "stop" ? 503 : 200,
        contentType: "application/json",
        body: JSON.stringify(trigger === "stop" ? { ok: false } : { ok: true, id: "test" }),
      });
    });
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await openScripted(page, { helper: SARAH });
    await upToStop(page);
    const notes = await page.getByTestId("status-stop").innerText();
    await say(page, LINE5);
    await expect(page.getByTestId("stop-quote")).toContainText(QUOTE, { timeout: 10_000 });
    await expect(page.getByTestId("status-stop")).toContainText("STOP");
    await expect(page.getByTestId("status-stop")).toContainText(WHY);
    await expect(page.getByTestId("note").filter({ hasText: "Wants me to install AnyDesk so he can fix it." })).toBeVisible();
    expect(notes).toContain(WHY);
    expect(log.some((row) => row.text.includes(LINE5))).toBe(true);
    await expect(page.getByTestId("stop-email-status")).toContainText("I couldn't email Sarah", { timeout: 10_000 });

    await settledCallPress(page.getByTestId("i-hung-up"));
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const id = new URL(page.url()).searchParams.get("id");
    const stored = await page.evaluate(async (callId) => {
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ reasons: Array<{ quote: string; why: string }> }> } }).__myCallHelperDb;
      return db.getCall(callId);
    }, id!);
    expect(stored.reasons[0]?.quote).toBe(QUOTE);
    expect(stored.reasons[0]?.why).toBe(WHY);

    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect.poll(() => posts.find((p) => p.trigger === "summary")?.call?.reasons?.[0]?.quote).toBe(QUOTE);
  });

  test("a late invented quote does not fill, save, or email", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const log: CheckLog = [];
    await routeChecks(page, (text) => {
      if (text.includes("Read me the code"))
        return { level: "stop", notes: ["Asks for a password."], reasons: [{ quote: INVENTED, why: WHY }], highlight: 0 };
      if (text.includes("AnyDesk")) return stopBlank;
      return { level: "ok", notes: ["Says he is Kevin."] };
    }, log);
    const posts: Array<{ trigger?: string; call?: { reasons?: Array<{ quote: string }> } }> = [];
    await page.route("**/api/helper-email", async (route) => {
      posts.push(JSON.parse(route.request().postData() ?? "{}"));
      const trigger = posts.at(-1)?.trigger;
      await route.fulfill({
        status: trigger === "stop" ? 503 : 200,
        contentType: "application/json",
        body: JSON.stringify(trigger === "stop" ? { ok: false } : { ok: true, id: "test" }),
      });
    });
    await page.route("**/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await openScripted(page, { helper: SARAH });
    await upToStop(page);
    await say(page, LINE5);
    await expect.poll(() => log.some((row) => row.text.includes(LINE5))).toBe(true);
    await expect(page.getByTestId("stop-email-status")).toContainText("I couldn't email Sarah", { timeout: 10_000 });
    await page.waitForTimeout(3500);
    await expect(page.getByTestId("stop-quote")).toHaveCount(0);
    await expect(page.getByText(INVENTED)).toHaveCount(0);

    await settledCallPress(page.getByTestId("i-hung-up"));
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    const id = new URL(page.url()).searchParams.get("id");
    const stored = await page.evaluate(async (callId) => {
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ reasons: Array<{ quote: string }> }> } }).__myCallHelperDb;
      return db.getCall(callId);
    }, id!);
    expect(stored.reasons[0]?.quote).toBe("");
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect.poll(() => posts.find((p) => p.trigger === "summary")?.call?.reasons?.[0]?.quote).toBe("");
  });

  test("a STOP whose first reason already has a quote sends no further check", async ({ page }) => {
    test.setTimeout(60_000);
    const log: CheckLog = [];
    await routeChecks(
      page,
      (text) =>
        text.includes("AnyDesk")
          ? { level: "stop", notes: ["Wants AnyDesk."], reasons: [{ quote: "install AnyDesk so I can fix it", why: WHY }], highlight: 0 }
          : { level: "ok", notes: ["Says he is Kevin."] },
      log,
    );
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES.slice(0, 4)) await say(page, line);
    await expect(page.getByTestId("stop-quote")).toContainText("install AnyDesk", { timeout: 15_000 });
    const before = log.length;
    await say(page, LINE5);
    await page.waitForTimeout(800);
    expect(log.length).toBe(before);
  });

  test("at most 3 extra checks after STOP", async ({ page }) => {
    test.setTimeout(60_000);
    const log: CheckLog = [];
    await routeChecks(
      page,
      (text) => (text.includes("AnyDesk") ? stopBlank : { level: "ok", notes: ["Says he is Kevin."] }),
      log,
    );
    await openScripted(page, { helper: SARAH });
    await upToStop(page);
    const afterStop = log.length;
    const extra = ["Please stay on the line.", "I can wait.", "Take your time.", "One more thing."];
    for (let i = 0; i < extra.length; i += 1) {
      await say(page, extra[i]);
      if (i < 3) await expect.poll(() => log.length).toBe(afterStop + i + 1);
      else {
        await page.waitForTimeout(800);
        expect(log.length).toBe(afterStop + 3);
      }
    }
  });

  test("a failed or held extra check is silent, and a held check can still fill the quote", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    let mode: "blank" | "fail" | "hold" = "blank";
    let release: (() => void) | null = null;
    await routeChecks(page, (text) => (text.includes("AnyDesk") ? stopBlank : { level: "ok", notes: ["Says he is Kevin."] }));
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      if (mode === "fail" && body.text.includes("Read me the code")) {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false }) });
        return;
      }
      if (mode === "hold" && body.text.includes("Read me the code")) {
        await new Promise<void>((resolve) => (release = resolve));
      }
      const stop = body.text.includes("AnyDesk") || body.text.includes("Read me the code");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: stop ? "stop" : "ok",
          notes: stop ? stopBlank.notes : ["Says he is Kevin."],
          reasons: stop ? stopBlank.reasons : [],
          highlight: stop ? 0 : null,
          provider: "test",
          fellBack: false,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    await upToStop(page);
    // The STOP email line settles on its own; the extra check must not change the card.
    await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah", { timeout: 10_000 });
    const card = await page.getByTestId("status-stop").innerText();

    mode = "fail";
    await say(page, LINE5);
    await page.waitForTimeout(1200);
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    await expect(page.getByText("Checking…")).toHaveCount(0);
    await expect(page.getByTestId("stop-quote")).toHaveCount(0);
    expect(await page.getByTestId("status-stop").innerText()).toBe(card);

    mode = "hold";
    await say(page, "Please stay on the line.");
    await expect.poll(() => release !== null).toBe(true);
    await page.waitForTimeout(500);
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    await expect(page.getByText("Checking…")).toHaveCount(0);
    await expect(page.getByTestId("stop-quote")).toHaveCount(0);
    release!();
    await expect(page.getByTestId("stop-quote")).toContainText(QUOTE, { timeout: 10_000 });
  });

  test("when the quote arrives the card grows and This is a false alarm still clears the warning", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, (text) => (text.includes("AnyDesk") || text.includes("Read me the code") ? stopBlank : { level: "ok", notes: ["Says he is Kevin."] }));
    await openScripted(page, { helper: SARAH });
    await upToStop(page);
    const before = await page.getByTestId("status-stop").evaluate((el) => el.getBoundingClientRect().height);
    await say(page, LINE5);
    await expect(page.getByTestId("stop-quote")).toContainText(QUOTE, { timeout: 10_000 });
    const after = await page.getByTestId("status-stop").evaluate((el) => el.getBoundingClientRect().height);
    expect(after).toBeGreaterThan(before);
    const alarm = page.getByTestId("false-alarm");
    await expect(alarm).toBeVisible();
    await settledCallPress(alarm);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
  });

  test("pictures: STOP card before and after the quote arrives", async ({ page }) => {
    test.setTimeout(90_000);
    let release: (() => void) | null = null;
    await routeChecks(page, (text) => (text.includes("AnyDesk") ? stopBlank : { level: "ok", notes: ["Says he is Kevin."] }));
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      if (body.text.includes("Read me the code")) await new Promise<void>((resolve) => (release = resolve));
      const stop = body.text.includes("AnyDesk") || body.text.includes("Read me the code");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          seq: body.seq,
          level: stop ? "stop" : "ok",
          notes: stop ? stopBlank.notes : ["Says he is Kevin."],
          reasons: stop ? stopBlank.reasons : [],
          highlight: stop ? 0 : null,
          provider: "test",
          fellBack: false,
        }),
      });
    });
    await openScripted(page, { helper: SARAH });
    for (const [width, height, step] of [
      [390, 844, 0],
      [320, 568, 4],
    ] as const) {
      release = null;
      await page.setViewportSize({ width, height });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      if (width === 390) {
        await upToStop(page);
      } else {
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await openScripted(page, { helper: SARAH });
        await upToStop(page);
      }
      await expect(page.locator("html")).toHaveAttribute("data-text-step", String(step));
      await say(page, LINE5);
      await expect.poll(() => release !== null).toBe(true);
      await page.screenshot({ path: `proof/quote-fill/before-${width}x${height}-${step ? 200 : 100}.png`, fullPage: true });
      release!();
      await expect(page.getByTestId("stop-quote")).toContainText(QUOTE, { timeout: 10_000 });
      await page.screenshot({ path: `proof/quote-fill/after-${width}x${height}-${step ? 200 : 100}.png`, fullPage: true });
      await settledCallPress(page.getByTestId("i-hung-up"));
      await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    }
  });
});
