import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { summarySpeechText } from "../lib/call/read-aloud";
import { messages } from "../lib/i18n";
import { previewLang, seed } from "./i18n-helpers";

const FILLED_CALL = {
  id: "ui-summary-call",
  // Within the last 24 h, or the summary hides Email (#82).
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 360,
  title: 'Call from "Doctor office"',
  about: ["Thursday at 2 pm"],
  notes: [],
  fullText: "Doctor: See you Thursday.",
  verdict: "stop" as const,
  reasons: [{ quote: "send a code", why: "Codes are often scams." }],
  todoStates: {}, // Slice 19: the app adds the bank to-do on a Scam warning; not seeded.
  falseAlarm: false,
  hungUp: true,
};

test.describe("call summary UI §4.7", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const utterances: SpeechSynthesisUtterance[] = [];
      const synth = {
        speak(u: SpeechSynthesisUtterance) {
          utterances.push(u);
        },
        cancel() {
          utterances.length = 0;
        },
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: utterances.length > 0,
      };
      // A plain assignment does not replace Chromium's built-in getter, so the
      // real engine used to run here; slice 19 resets the button when speech
      // ends, so the stub must really be in place.
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "sarah@example.com" });
    }, FILLED_CALL);
  });

  test("change name saves on Enter", async ({ page }) => {
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("change-name").click();
    await page.getByTestId("call-title-input").fill("Pharmacy refill");
    await page.getByTestId("call-title-input").press("Enter");
    await expect(page.getByTestId("call-title")).toHaveText("Pharmacy refill");
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-title")).toHaveText("Pharmacy refill");
  });

  test("todo persists and hungUp line on stop verdict", async ({ page }) => {
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await expect(page.getByTestId("hung-up-well-done")).toHaveText("You hung up");
    await expect(page.getByTestId("verdict-card")).toContainText("You hung up. Well done — thank you for trusting me with this call.");
    await page.getByRole("checkbox").check();
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByRole("checkbox")).toBeChecked();
  });

  test("read aloud toggles label in the More menu", async ({ page }) => {
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    const read = page.getByTestId("menu-read-aloud");
    await expect(read).toHaveText("Read aloud");
    await read.click();
    await page.getByTestId("call-more").click();
    await expect(read).toHaveText("Stop reading");
    await read.click();
    await page.getByTestId("call-more").click();
    await expect(read).toHaveText("Read aloud");
  });

  test("email button visible when helper has email", async ({ page }) => {
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toHaveText("Email Sarah");
  });

  test("delete confirm removes call from list", async ({ page }) => {
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await expect(page.getByTestId("delete-dialog")).toBeVisible();
    await page.getByTestId("delete-confirm").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    const count = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      return (await db.getAllCalls()).length;
    });
    expect(count).toBe(0);
  });
});

test("summary speech text includes hungUp line", () => {
  const text = summarySpeechText(FILLED_CALL);
  expect(text).toContain("You hung up. Well done — thank you for trusting me with this call.");
});
for (const [callLang, screenLang, voiceLang] of [
  ["fr", "en", "fr-CA"],
  ["en", "fr", "en"],
  ["es", "fr", "es-US"],
  ["en", "en", ""],
  [undefined, "fr", "en"],
] as const) {
  test(`read aloud: ${callLang ?? "legacy"} call on ${screenLang} screen`, async ({ page }, testInfo) => {
    await previewLang(page, screenLang);
    await page.addInitScript(() => {
      const synth = {
        speak(u: SpeechSynthesisUtterance) {
          (window as any).__spoken = {
            text: u.text, lang: u.lang, rate: u.rate, pitch: u.pitch,
            volume: u.volume, voice: u.voice,
          };
        },
        cancel() {},
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: false,
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
    const call = { ...FILLED_CALL, ...(callLang ? { lang: callLang } : {}) };
    await seed(page, { calls: [call] });
    await page.goto(`${APP}call?id=${call.id}`);
    await waitForHydration(page);
    await expect(page.locator("html")).toHaveAttribute("lang", screenLang);
    await page.getByTestId("call-more").click();
    const read = page.getByTestId("menu-read-aloud");
    await expect(read).toHaveText(messages(screenLang).summary.readAloud);
    if (callLang === "fr") await page.screenshot({ path: testInfo.outputPath("read-aloud.png") });
    await read.click();
    const expectedText = summarySpeechText(call, messages(callLang ?? "en"));
    const spoken = await page.evaluate(() => (window as any).__spoken);
    expect(spoken).toEqual({
      text: expectedText, lang: voiceLang, rate: 1, pitch: 1, volume: 1, voice: null,
    });
  });
}

test("bank step remains ticked once across screen languages", async ({ page }, testInfo) => {
  const call = { ...FILLED_CALL, lang: "en" as const, todoStates: { "Tell Sarah.": false } };
  await seed(page, { calls: [call] });
  const url = `${APP}call?id=${call.id}`;
  await page.goto(`${url}&lang=fr`);
  const french = page.getByRole("checkbox", { name: messages("fr").summary.bankTodo });
  await french.check();
  await page.reload();
  await expect(french).toBeChecked();
  await page.goto(`${url}&lang=en`);
  const english = page.getByRole("checkbox", { name: messages("en").summary.bankTodo });
  await expect(english).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("bank-step.png"), fullPage: true });
  await expect(english).toBeChecked();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: "Tell Sarah." })).not.toBeChecked();
});

test("legacy English bank tick survives preview and can be unticked", async ({ page }) => {
  const call = {
    ...FILLED_CALL,
    lang: "en" as const,
    todoStates: { [messages("en").summary.bankTodo]: true, "Tell Sarah.": true },
  };
  await seed(page, { calls: [call] });
  const url = `${APP}call?id=${call.id}`;
  await page.goto(`${url}&lang=es`);
  const spanish = page.getByRole("checkbox", { name: messages("es").summary.bankTodo });
  await expect(spanish).toBeChecked();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await spanish.uncheck();
  await page.reload();
  await expect(spanish).not.toBeChecked();
  await page.goto(`${url}&lang=en`);
  await expect(page.getByRole("checkbox", { name: messages("en").summary.bankTodo })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Tell Sarah." })).toBeChecked();
});

test("read aloud omits stable and translated bank keys", () => {
  const call = {
    ...FILLED_CALL,
    todoStates: { "summary.bankTodo": true, [messages("fr").summary.bankTodo]: true, "Tell Sarah.": false },
  };
  const text = summarySpeechText(call);
  expect(text.split(messages("en").summary.bankTodo)).toHaveLength(2);
  expect(text).not.toContain(messages("fr").summary.bankTodo);
  expect(text).not.toContain("summary.bankTodo");
  expect(text).toContain("Tell Sarah.");
});
