import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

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
    await expect(page.getByTestId("silent-under")).toHaveText("No words were heard on this call.");
    // No to-do or warning sections, no tabs; the speaker tip is the last line.
    await expect(page.getByTestId("call-summary").getByText("What to do now")).toHaveCount(0);
    await expect(page.getByTestId("call-summary").getByText("Warning signs I heard")).toHaveCount(0);
    await expect(page.getByRole("tab")).toHaveCount(0);
    const last = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="call-summary"]');
      const text = (el?.textContent ?? "").trim();
      return text.slice(-60);
    });
    expect(last, "the speaker tip is the last line").toContain("Next time, please put your phone on speaker");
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

  test("same call with a helper saved: no Email item, the send posts nothing", async ({ page }) => {
    // 2. Fails on main.
    let emailed = false;
    await page.route("**/api/helper-email", async (route) => {
      emailed = true;
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedHelper(page);
    await seed(page, silent({ id: "silent-2" }));
    await page.goto(`${APP}call?id=silent-2`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    expect(emailed, "no email posts from any path").toBe(false);
  });

  test("no words but a stored stop: still Scam warning everywhere", async ({ page }) => {
    // 3. Passes on main; keeps passing.
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page, silent({ id: "silent-3", verdict: "stop", title: "Call from 555-9999" }));
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").filter({ hasText: "Call from 555-9999" });
    await expect(row.getByTestId("call-row-label")).toHaveText("Scam warning");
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
      silent({ id: "silent-4", title: "Call from 555-0100", fullText: "Hello? Are you there?", notes: ["Said hello."] }),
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
      test(`row at 320px and 200% in ${lang}, ${contrast}: one-line label, black ring`, async ({ page }) => {
        // 6. High contrast: black ring and card edge.
        await page.setViewportSize({ width: 320, height: 568 });
        await seedSettings(page, { textStep: 4, contrast });
        if (lang !== "en") await previewLang(page, lang);
        await seed(page, silent({ id: `silent-6-${lang}-${contrast}`, title: "Call from 555-0100" }));
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        const label = page.getByTestId("call-row").filter({ hasText: "Call from 555-0100" }).getByTestId("call-row-label");
        const wrap = await label.evaluate((el) => el.scrollHeight - el.clientHeight);
        expect(wrap, "the label stays on one line").toBeLessThanOrEqual(1);
        if (contrast === "high") {
          const ring = await label.evaluate((el) => {
            const dot = el.querySelector("span");
            return dot ? getComputedStyle(dot).borderColor : "";
          });
          expect(ring, "black ring").toContain("rgb(0, 0, 0)");
          await page.goto(`${APP}call?id=silent-6-${lang}-${contrast}`);
          await waitForHydration(page);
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
