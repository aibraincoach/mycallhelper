import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { sendHelperEmailForCall } from "../lib/helper-email/send-from-call";
import type { CallRecord } from "../lib/db";
import { lostCallWords } from "../lib/calls/heard-nothing";
import { readSummaryAloud, summarySpeechText, type SpeechSynth } from "../lib/call/read-aloud";

// Issue 420: a call where the app heard no words never looks safe — in My calls,
// on its page, read aloud or by email. Only when the stored verdict is "ok";
// a saved warning always shows.

async function seed(page: import("@playwright/test").Page, record: Record<string, unknown>): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (call) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(call);
  }, record);
}

function silent(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    startTime: new Date().toISOString(),
    length: 60,
    title: "Call from 555-0123",
    about: [],
    notes: [],
    fullText: "",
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

test.describe("420 nothing heard", () => {
  test("no words, no notes, ok: Nothing heard everywhere, never No warning signs", async ({ page }) => {
    // 1. Fails on main.
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page, silent({ id: "silent-1" }));
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").filter({ hasText: "Call from 555-0123" });
    await expect(row.getByTestId("call-row-label")).toHaveText("Nothing heard");
    expect(await row.getByTestId("call-row-label").getAttribute("data-verdict")).toBe("none");
    await expect(page.getByText("No warning signs")).toHaveCount(0);

    await page.goto(`${APP}call?id=silent-1`);
    await waitForHydration(page);
    await expect(page.getByText("No warning signs")).toHaveCount(0);
    const card = page.getByTestId("verdict-card");
    expect(await card.getAttribute("data-verdict")).toBe("none");
    await expect(card.getByText("I didn't hear anything")).toHaveCount(1);
    // The tip is the last line of the card; V5 puts that card above the title.
    await expect(card.getByTestId("silent-tip")).toHaveText("Next time, please put your phone on speaker, next to this screen.");
    // No to-do or warning sections, no tabs.
    await expect(page.getByTestId("call-summary").getByText("What to do now")).toHaveCount(0);
    await expect(page.getByTestId("call-summary").getByText("Warning signs I heard")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "What to show" })).toHaveCount(0);
    const last = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="verdict-card"]');
      const text = (el?.textContent ?? "").trim();
      return text.slice(-80);
    });
    expect(last, "the speaker tip is the last line").toMatch(/Next time, please put your phone on speaker, next to this screen\.$/);
    // Read aloud has the new words.
    const said = await page.evaluate(async () => {
      const utterances: string[] = [];
      const synth = {
        cancel() {},
        speak(u: SpeechSynthesisUtterance) { utterances.push(u.text); },
        getVoices: () => [], paused: false, pending: false, speaking: false,
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
      (window as unknown as { __said: string[] }).__said = utterances;
      return utterances;
    });
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __said: string[] }).__said.join(" ")))
      .toContain("I didn't hear anything");
    const speech = await page.evaluate(() => (window as unknown as { __said: string[] }).__said.join(" "));
    expect(speech, "read aloud skips the verdict").not.toContain("No warning signs");
  });

  test("the summary send itself posts nothing for a call with no words", async () => {
    const realFetch = globalThis.fetch;
    let posts = 0;
    globalThis.fetch = (async () => {
      posts += 1;
      return new Response("{}", { status: 500 });
    }) as typeof fetch;
    try {
      const helper = { name: "Sarah", email: "sarah@example.com", phone: "" };
      const call = silent({ id: "silent-send", demo: false }) as unknown as CallRecord;
      expect(await sendHelperEmailForCall(call, helper, "summary")).toBe("skipped");
      expect(posts).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("same call with a helper saved: no Email item", async ({ page }) => {
    // 2. Fails on main.
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedHelper(page);
    await seed(page, silent({ id: "silent-2" }));
    await page.goto(`${APP}call?id=silent-2`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toBeVisible();
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
  });

  test("no words but a stored stop: the Email item is there and sends the warning", async ({ page }) => {
    const posted: Array<{ call: { verdict: string } }> = [];
    await page.route("**/api/helper-email", async (route) => {
      posted.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedHelper(page);
    await seed(page, silent({ id: "silent-warned", verdict: "stop" }));
    await page.goto(`${APP}call?id=silent-warned`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0].call.verdict).toBe("stop");
  });

  test("no words but a stored stop: still Scam warning everywhere", async ({ page }) => {
    // 3. Passes on main; keeps passing.
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page, silent({ id: "silent-3", verdict: "stop", title: "Call from 555-9999" }));
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").filter({ hasText: "Call from 555-9999" });
    await expect(row.getByTestId("call-row-label")).toHaveText("STOP");
    await page.goto(`${APP}call?id=silent-3`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card").getByText("Scam warning")).toBeVisible();
  });

  test("words and ok: still No warning signs", async ({ page }) => {
    // 4. Passes on main; keeps passing.
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(
      page,
      // Issue 378: a call with words is only "No warning signs" when a check or the summary answered.
      silent({ id: "silent-4", title: "Call from 555-0100", fullText: "Hello? Are you there?", notes: ["Said hello."], summaryFailed: false }),
    );
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").filter({ hasText: "Call from 555-0100" });
    await expect(row.getByTestId("call-row-label")).toHaveText("No warning signs");
    await page.goto(`${APP}call?id=silent-4`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card").getByText("No warning signs")).toBeVisible();
  });

  test("opening it with writing=1 makes no summary request", async ({ page }) => {
    // 5. Passes on main; keep it.
    let summary = false;
    await page.route("**/api/summary", async (route) => {
      summary = true;
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page, silent({ id: "silent-5" }));
    await page.goto(`${APP}call?id=silent-5&writing=1`);
    await waitForHydration(page);
    await page.waitForTimeout(2000);
    expect(summary, "no summary request for a call with no words").toBe(false);
  });

  for (const lang of ["en", "fr", "es"] as const) {
    for (const contrast of ["normal", "high"] as const) {
      test(`row at 320px and 200% in ${lang}, ${contrast}: whole muted label, no dot`, async ({ page }) => {
        // 6. V5 high contrast retains the dark label and black card edge.
        await page.setViewportSize({ width: 320, height: 568 });
        await seedSettings(page, { textStep: 4, contrast });
        if (lang !== "en") await previewLang(page, lang);
        await seed(page, silent({ id: `silent-6-${lang}-${contrast}`, title: "Call from 555-0100" }));
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        const label = page.getByTestId("call-row").filter({ hasText: "Call from 555-0100" }).getByTestId("call-row-label");
        await page.evaluate(() => document.fonts.ready);
        const seen = await label.evaluate((el) => {
          const words = document.createRange();
          words.selectNodeContents(el.lastChild!);
          const row = el.closest('[data-testid="call-row"]')!.getBoundingClientRect();
          const at = words.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return {
            inside: at.left >= row.left && at.right <= row.right && at.top >= row.top && at.bottom <= row.bottom,
            sideways: document.documentElement.scrollWidth - innerWidth,
            labelPx: parseFloat(getComputedStyle(el).fontSize),
            dotCount: el.querySelectorAll('[class*="statusDot"]').length,
            color: cs.color,
          };
        });
        // At this size the words take two lines, as "No warning signs" does; none may be cut.
        expect(seen.inside, "every word of the label is inside its row").toBe(true);
        expect(seen.sideways, "no sideways scroll").toBeLessThanOrEqual(0);
        expect(seen.labelPx).toBe(34);
        expect(seen.dotCount).toBe(0);
        expect(seen.color).toBe(contrast === "high" ? "rgb(28, 27, 24)" : "rgb(90, 87, 80)");
        if (contrast === "high") {
          await page.goto(`${APP}call?id=silent-6-${lang}-${contrast}`);
          await waitForHydration(page);
          await expect(page.getByTestId("verdict-card")).toBeVisible();
          const edge = await page.evaluate(() => {
            const card = document.querySelector('[data-testid="verdict-card"]')!;
            return getComputedStyle(card).borderColor;
          });
          expect(edge, "black card edge").toContain("rgb(0, 0, 0)");
        }
      });
    }
  }
});

test.describe("420 pictures", () => {
  const LONG = "Call about your account at 1-888-495-8501 being cut off today, please stay on the line";

  async function seedPic(page: import("@playwright/test").Page, id: string, title: string): Promise<void> {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async ({ id, title }) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall({
        id,
        startTime: new Date().toISOString(),
        length: 60,
        title,
        about: [],
        notes: [],
        fullText: "",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
    }, { id, title });
  }

  test("call page 320x568 150% with a phone number title", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 2, contrast: "normal" });
    await seedPic(page, "pic-num", "Call from 1-888-495-8501");
    await page.goto(`${APP}call?id=pic-num`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: proofPath("420-nothing-heard/call-320x568-150.png"), fullPage: true });
  });

  for (const step of [0, 4] as const) {
    test(`call page 390x844 ${step === 0 ? 100 : 200}% with a long title`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await seedPic(page, "pic-long", LONG);
      await page.goto(`${APP}call?id=pic-long`);
      await waitForHydration(page);
      await expect(page.getByTestId("verdict-card")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: proofPath(`420-nothing-heard/call-390x844-long-${step === 0 ? 100 : 200}.png`), fullPage: true });
    });
  }

  test("My calls 320x568 200%", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await seedPic(page, "pic-row", "Call from 1-888-495-8501");
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: proofPath("420-nothing-heard/mycalls-320x568-200.png"), fullPage: true });
  });
});


test("the explicit lost-words marker blocks direct read-aloud and summary sends, including a saved warning", async () => {
  const marker = { checked: false, checkedUpTo: 0, summaryFailed: true };
  expect(lostCallWords(marker)).toBe(true);
  expect(lostCallWords({ ...marker, checked: undefined })).toBe(false);
  expect(lostCallWords({ ...marker, checkedUpTo: undefined })).toBe(false);
  expect(lostCallWords({ ...marker, summaryFailed: false })).toBe(false);
  const call = silent({ id: "words-lost-direct", ...marker, verdict: "careful",
    fullText: "Only part of the call.", reasons: [{ quote: "", why: "A real warning." }] }) as unknown as CallRecord;
  expect(summarySpeechText(call)).toBe("");
  let spoken = 0, done = 0;
  const synth = { speak: () => { spoken++; }, cancel: () => {} } as unknown as SpeechSynth;
  readSummaryAloud(call, () => { done++; }, synth);
  await Promise.resolve();
  expect(spoken).toBe(0);
  expect(done).toBe(1);
  const realFetch = globalThis.fetch;
  let posts = 0;
  globalThis.fetch = (async () => { posts++; return new Response("{}", { status: 500 }); }) as typeof fetch;
  try {
    expect(await sendHelperEmailForCall(call, { name: "Sarah", email: "sarah@example.com", phone: "" }, "summary")).toBe("skipped");
    expect(posts).toBe(0);
  } finally { globalThis.fetch = realFetch; }
});
