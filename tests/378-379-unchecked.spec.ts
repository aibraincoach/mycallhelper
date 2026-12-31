import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, sayPartial } from "./listening-script";

// Issue 378 (designer, 2026-12-26): a call that heard words but that neither a check nor the
// summary answered never shows the green "No warning signs" — saved call, My calls, read aloud,
// email. Issue 379: the live bottom bar says "Checking…" until a check has answered, and
// "Not checking" 20 seconds after the first words with no answer.

const UNCHECKED_HEADING = "I couldn't check this call";
const UNCHECKED_LINE =
  "I heard the words, but I couldn't check them for warning signs. Please read Everything said. If anything worried you, please call the company on a number you trust.";

async function seed(page: import("@playwright/test").Page, record: Record<string, unknown>): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (call) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(call);
  }, record);
}

function saved(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    startTime: new Date().toISOString(),
    length: 60,
    title: "Call from 555-0123",
    about: [],
    notes: ["Says he is Kevin from the phone company."],
    fullText: "Hi, this is Kevin from the phone company.",
    verdict: "ok",
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
    ...over,
  };
}

async function seedHelper(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "" });
  });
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

test.describe("378/379 unchecked", () => {
  test.use({ allowedConsoleErrors: [/503|502|Failed to load resource|net::ERR_FAILED/] });

  test("379 live bar: Checking… at start and with words, Not checking after 20 s, then No warning signs when a check answers", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    let release: (() => void) | null = null;
    await page.route("**/api/check", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, seq: 1, level: "ok", notes: ["Says he is Kevin from the phone company."], reasons: [], highlight: null }),
      });
    });
    await openScripted(page, { helper: SARAH });
    const status = page.getByTestId("tip-card").getByRole("heading");
    await expect(status).toHaveText("Checking…");
    // V5 calm heading, no dot and no tick before the first check answers.
    await expect(status.locator("svg:visible")).toHaveCount(0);
    expect(await status.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(28, 27, 24)");
    expect(await status.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("700");

    await say(page, SAMPLE_LINES[0]);
    await expect(status).toHaveText("Checking…");

    await page.clock.fastForward(20_000);
    await page.waitForTimeout(500);
    await expect(status).toHaveText("Not checking");
    await expect(page.getByTestId("listening-status")).toHaveText("Not checking");
    await expect(page.getByTestId("listening-pill").locator("[data-mark-bang]")).toBeVisible();

    release!();
    await expect(status).toHaveText("No warning signs yet");
  });

  test("378 never checked and a failed summary: saved call, My calls, read aloud and email never say No warning signs", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.route("**/api/check", (r) =>
      r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.route("**/api/summary", (r) =>
      r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await page.route("**/api/helper-email", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) }),
    );
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });

    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", "unchecked");
    await expect(card.getByRole("heading")).toHaveText(UNCHECKED_HEADING);
    await expect(card).toContainText(UNCHECKED_LINE);
    await expect(page.getByText("No warning signs")).toHaveCount(0);
    // The neutral white card: #6E685C edge, radius 16, no green and no tick (same card as
    // "Nothing heard", #420; Chromium reports the 1.5px edge as 1px at DPR 1).
    const look = await card.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, edge: `${cs.borderTopStyle} ${cs.borderTopColor}`, radius: cs.borderTopLeftRadius, green: cs.backgroundColor === "rgb(238, 240, 223)" };
    });
    expect(look).toEqual({ bg: "rgb(255, 255, 255)", edge: "solid rgb(226, 221, 211)", radius: "16px", green: false });
    await expect(card.locator("svg")).toHaveCount(0);
    // Both tabs stay; Everything said shows the words.
    await expect(page.getByRole("group", { name: "What to show" }).getByRole("button")).toHaveCount(2);
    await page.getByRole("button", { name: "Everything said", exact: true }).click();
    await expect(page.getByTestId("saved-full-text")).toContainText("Kevin from the phone company");

    // Read aloud says the heading and line, never "No warning signs".
    await mockSpeech(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").click();
    await expect.poll(() => said(page)).toContain(UNCHECKED_HEADING);
    expect(await said(page)).not.toContain("No warning signs");
    // No Email item: a summary email would say no warning signs.
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toHaveCount(0);

    // V5 My calls: "Not checked" in muted text, with no dot.
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").first();
    const label = row.getByTestId("call-row-label");
    await expect(label).toHaveText("Not checked");
    await expect(label).toHaveAttribute("data-verdict", "unchecked");
    expect(await label.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(90, 87, 80)");
    await expect(label.locator("[class*=statusDot]")).toHaveCount(0);
    await expect(page.getByText("No warning signs")).toHaveCount(0);
  });

  test("378 while the summary is being written, the held checking card shows without a green verdict", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    let release: (() => void) | null = null;
    await page.route("**/api/summary", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) });
    });
    await seed(page, saved({ id: "writing-1", title: "", about: [] }));
    await page.goto(`${APP}call?id=writing-1&writing=1`);
    await waitForHydration(page);
    await expect(page.getByTestId("call-writing")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "pending");
    await expect(page.getByTestId("verdict-card")).toContainText("Checking this call");
    await expect(page.getByText("No warning signs")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: UNCHECKED_HEADING })).toHaveCount(0);
    // The writing line can show before the summary request is in flight.
    await expect.poll(() => release !== null, { timeout: 10_000 }).toBe(true);
    // Let the summary fail: the call ends unchecked, not green.
    release!();
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "unchecked");
    await expect(page.getByTestId("call-writing")).toHaveCount(0);
    // My calls keeps "Not checked" (there is no other neutral word).
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const label = page.getByTestId("call-row-label").first();
    await expect(label).toHaveText("Not checked");
    await expect(label).toHaveAttribute("data-verdict", "unchecked");
  });

  test("378 a call left without a summary for good still ends unchecked", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, saved({ id: "left-1", title: "", about: [] }));
    await page.goto(`${APP}call?id=left-1`);
    await waitForHydration(page);
    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", "unchecked");
    await expect(card.getByRole("heading")).toHaveText(UNCHECKED_HEADING);
    await expect(page.getByText("No warning signs")).toHaveCount(0);
  });

  test("378 a saved call with summaryFailed false keeps No warning signs", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, saved({ id: "checked-summary", summaryFailed: false }));
    await page.goto(`${APP}call?id=checked-summary`);
    await waitForHydration(page);
    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", "ok");
    await expect(card).toContainText("No warning signs");
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("call-row-label").first()).toHaveText("No warning signs");
  });

  test("378 a saved call a check answered keeps No warning signs even when the summary failed", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, saved({ id: "checked-live", checked: true, summaryFailed: true }));
    await page.goto(`${APP}call?id=checked-live`);
    await waitForHydration(page);
    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", "ok");
    await expect(card).toContainText("No warning signs");
  });

  test("378 a check that answered is saved, so a failed summary still shows No warning signs", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHelper(page);
    await routeChecks(page, sampleReply);
    await page.route("**/api/summary", (r) =>
      r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }),
    );
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
    await page.getByTestId("stop-listening").click();
    await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", "ok");
    await expect(card).toContainText("No warning signs");
    const stored = await page.evaluate(async () => {
      const id = new URLSearchParams(location.search).get("id");
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ checked?: boolean } | undefined> } }).__myCallHelperDb;
      return id ? await db.getCall(id) : null;
    });
    expect(stored?.checked).toBe(true);
  });

  test("379 a long partial with no completed line still becomes Not checking after 20 s", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await page.route("**/api/check", async () => {
      await new Promise(() => {});
    });
    await openScripted(page, { helper: SARAH });
    const status = page.getByTestId("tip-card").getByRole("heading");
    await expect(status).toHaveText("Checking…");
    await sayPartial(page, SAMPLE_LINES[0]);
    await expect(status).toHaveText("Checking…");
    await page.clock.fastForward(20_000);
    await page.waitForTimeout(500);
    await expect(status).toHaveText("Not checking");
  });

  test("378 a saved Be careful or STOP call still shows its warning", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, saved({
      id: "saved-careful",
      verdict: "careful",
      reasons: [{ quote: "cut off today", why: "Real companies don't rush you like this." }],
    }));
    await page.goto(`${APP}call?id=saved-careful`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "careful");
    await expect(page.getByTestId("verdict-card")).toContainText("Be careful");
    await expect(page.getByText(UNCHECKED_HEADING)).toHaveCount(0);

    await seed(page, saved({
      id: "saved-stop",
      verdict: "stop",
      reasons: [{ quote: "gift cards", why: "Government agencies do not take payment in gift cards." }],
    }));
    await page.goto(`${APP}call?id=saved-stop`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "stop");
    await expect(page.getByTestId("verdict-card")).toContainText("Scam warning");
    await expect(page.getByText(UNCHECKED_HEADING)).toHaveCount(0);
  });

  test("378 the white card and designer line fit at 320px and 200%", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await seed(page, saved({ id: "fit-unchecked", title: "Call from 555-0123" }));
    await page.goto(`${APP}call?id=fit-unchecked`);
    await waitForHydration(page);
    const card = page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict", "unchecked");
    await expect(card.getByRole("heading")).toHaveText(UNCHECKED_HEADING);
    await expect(card).toContainText(UNCHECKED_LINE);
    await expect(page.getByRole("group", { name: "What to show" }).getByRole("button")).toHaveCount(2);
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
        headingCut: heading.scrollWidth > heading.clientWidth + 1,
        lineCut: line.scrollWidth > line.clientWidth + 1,
      };
    });
    expect(fit.sideways, "no sideways scroll").toBeLessThanOrEqual(0);
    expect(fit.cardInside, "the white card stays on the screen").toBe(true);
    expect(fit.headingFits, "the heading words stay in the card").toBe(true);
    expect(fit.lineFits, "the designer line stays in the card").toBe(true);
    expect(fit.headingCut, "the heading is not cut").toBe(false);
    expect(fit.lineCut, "the designer line is not cut").toBe(false);
  });
});
