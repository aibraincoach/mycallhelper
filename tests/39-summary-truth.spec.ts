import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SARAH, say, type ReplyFor } from "./listening-script";

// Slice 19 (#75, #76, #78, #85): the summary tells the truth.
// Each case is captured at 1280 and 360 BEFORE its assertions, so a run on
// main records what was wrong (with failing assertions) and a run on the branch
// records the fix. Captures go to SUMMARY_TRUTH_DIR (default proof/summary-truth/after).

const OUT = process.env.SUMMARY_TRUTH_DIR ?? path.join(__dirname, "..", "proof", "summary-truth", "after");
const BANK = "If you shared any information, please call your bank on the number on your card.";
const FA_HEADING = "You said this warning was a false alarm. Thank you for letting me know.";

const TEXT =
  "Hi, this is Kevin from the phone company. Your account will be cut off today. Read me the code we just texted you.";
const IN_CALL_REASON = { quote: "Read me the code we just texted you", why: "That code unlocks your account." };

function record(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    startTime: "2026-12-16T18:30:00.000Z",
    length: 360,
    title: 'Call from "the phone company"',
    about: ["A man said he was from the phone company."],
    notes: [],
    fullText: TEXT,
    verdict: "stop",
    reasons: [IN_CALL_REASON],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
    ...over,
  };
}

async function putCall(page: Page, call: Record<string, unknown>) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (c) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.putCall(c);
  }, call);
}

async function stubSummary(page: Page, body: Record<string, unknown> | "fail") {
  await page.route("**/api/summary", (route) =>
    body === "fail"
      ? route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ ok: false }) })
      : route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true, title: 'Call from "the phone company"', about: ["Kevin called."], ...body }),
        }),
  );
}

async function openSummary(page: Page, id: string, writing = false) {
  await page.goto(`${APP}call?id=${id}${writing ? "&writing=1" : ""}`);
  await waitForHydration(page);
  await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
}

/** Full-page captures at 1280 and 360 of the current URL; leaves the page at 1280. */
async function capture(page: Page, name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const w of [360, 1280]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: path.join(OUT, `${name}-${w}.png`), fullPage: true, animations: "disabled" });
  }
}

const todoSection = (page: Page) =>
  page.locator("section", { has: page.getByRole("heading", { name: "What to do now" }) });
const todoItems = (page: Page) => todoSection(page).getByRole("listitem");
const warningSection = (page: Page) =>
  page.locator("section", { has: page.getByRole("heading", { name: "Warning signs" }) });

test.describe("R1 bank to-do (#75)", () => {
  test("scam warning, model gives no to-dos: bank to-do first, ticks and survives a reload", async ({ page }) => {
    await putCall(page, record("r1-none", { title: "", about: [] }));
    await stubSummary(page, { verdict: "stop", reasons: [IN_CALL_REASON], todo: [] });
    await openSummary(page, "r1-none", true);
    await expect(page.getByTestId("call-title")).toHaveText('Call from "the phone company"');
    await capture(page, "r1-stop-no-model-todos");
    await expect(todoItems(page).first()).toHaveText(BANK);
    // The new summary's actions settle for 600ms before accepting a press.
    await page.waitForTimeout(650);
    const checkbox = todoItems(page).first().getByRole("checkbox");
    await checkbox.check();
    await expect(checkbox).toBeChecked();
    await checkbox.uncheck();
    await expect(checkbox).not.toBeChecked();
    await todoItems(page).first().getByText(BANK, { exact: true }).click();
    await expect(checkbox).toBeChecked();
    await page.reload();
    await waitForHydration(page);
    await expect(todoItems(page).first().getByRole("checkbox")).toBeChecked();
  });

  test("model returns the bank sentence and two more: no duplicate, at most three generated", async ({ page }) => {
    await putCall(page, record("r1-dup", { title: "", about: [] }));
    await stubSummary(page, { verdict: "stop", reasons: [IN_CALL_REASON], todo: [BANK, "Call the phone company using the number on your bill.", "Tell Sarah.", "Change your password.", "Extra item."] });
    await openSummary(page, "r1-dup", true);
    await expect(page.getByTestId("call-title")).toHaveText('Call from "the phone company"');
    await expect(todoItems(page)).toHaveText([BANK, "Call the phone company using the number on your bill.", "Tell Sarah.", "Change your password."]);
  });

  test("a call saved in the old shape (no to-dos stored) gets it", async ({ page }) => {
    await putCall(page, record("r1-old", { todoStates: undefined, reasons: undefined }));
    await openSummary(page, "r1-old");
    await expect(todoItems(page)).toHaveText([BANK]);
  });

  test("absent on Be careful and No warning signs", async ({ page }) => {
    await putCall(page, record("r1-careful", { verdict: "careful", todoStates: { "Check the caller's number.": false } }));
    await openSummary(page, "r1-careful");
    await expect(todoItems(page)).toHaveText(["Check the caller's number."]);
    await putCall(page, record("r1-ok", { verdict: "ok", reasons: [], todoStates: {}, summaryFailed: false }));
    await openSummary(page, "r1-ok");
    await expect(todoSection(page)).toHaveCount(0);
  });
});

test.describe("R1 bank to-do when the summary fails (#75)", () => {
  test.use({ allowedConsoleErrors: [/502 \(Bad Gateway\)/] });

  test("summary failed: the bank to-do is still there", async ({ page }) => {
    await putCall(page, record("r1-failed", { title: "", about: [] }));
    await stubSummary(page, "fail");
    await openSummary(page, "r1-failed", true);
    await expect(page.getByTestId("summary-failed")).toBeVisible();
    await capture(page, "r1-stop-summary-failed");
    await expect(todoItems(page)).toHaveText([BANK]);
  });
});

test.describe("R2 read aloud (#76)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __spoken: SpeechSynthesisUtterance[] };
      w.__spoken = [];
      const synth = {
        speak(u: SpeechSynthesisUtterance) {
          w.__spoken.push(u);
        },
        cancel() {
          sessionStorage.setItem("cancels", String(Number(sessionStorage.getItem("cancels") ?? "0") + 1));
        },
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: false,
      };
      // A plain assignment does not replace Chromium's built-in getter.
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
  });

  test("button returns to Read aloud when speech ends, and the warning signs are read", async ({ page }) => {
    await putCall(page, record("r2-end"));
    await openSummary(page, "r2-end");
    await page.getByTestId("call-more").click();
    const read = page.getByTestId("menu-read-aloud");
    await expect(read).toHaveText("Read aloud");
    await read.click();
    const spoken = await page.evaluate(() => {
      const w = window as unknown as { __spoken: SpeechSynthesisUtterance[] };
      const u = w.__spoken[w.__spoken.length - 1];
      u.dispatchEvent(new Event("end"));
      return u.text;
    });
    await capture(page, "r2-after-speech-end");
    await page.getByTestId("call-more").click();
    await expect(read).toHaveText("Read aloud");
    expect(spoken).toContain(IN_CALL_REASON.quote);
    expect(spoken).toContain(IN_CALL_REASON.why.replace(/\.$/, ""));
  });

  test("an error event also resets the button", async ({ page }) => {
    await putCall(page, record("r2-error"));
    await openSummary(page, "r2-error");
    await page.getByTestId("call-more").click();
    const read = page.getByTestId("menu-read-aloud");
    await read.click();
    await page.evaluate(() => {
      const w = window as unknown as { __spoken: SpeechSynthesisUtterance[] };
      w.__spoken[w.__spoken.length - 1].dispatchEvent(new Event("error"));
    });
    await page.getByTestId("call-more").click();
    await expect(read).toHaveText("Read aloud");
  });

  test("speech stops when the person leaves the page", async ({ page }) => {
    await putCall(page, record("r2-leave"));
    await openSummary(page, "r2-leave");
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").click();
    const before = await page.evaluate(() => Number(sessionStorage.getItem("cancels") ?? "0"));
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    const after = await page.evaluate(() => Number(sessionStorage.getItem("cancels") ?? "0"));
    expect(after).toBeGreaterThan(before);
  });
});

test.describe("R3 warning signs are kept (#78)", () => {
  test("in-call STOP plus a summary that says ok keeps the in-call reasons", async ({ page }) => {
    await putCall(page, record("r3-ok", { title: "", about: [] }));
    await stubSummary(page, { verdict: "ok", reasons: [], todo: [] });
    await openSummary(page, "r3-ok", true);
    await expect(page.getByTestId("call-title")).toHaveText('Call from "the phone company"');
    await capture(page, "r3-stop-summary-ok");
    await expect(page.getByTestId("verdict-card")).toContainText("Scam warning");
    await expect(warningSection(page).getByRole("listitem")).toHaveCount(1);
    await expect(warningSection(page)).toContainText(IN_CALL_REASON.quote);
  });

  test("a made-up summary quote is dropped; a real one is kept", async ({ page }) => {
    await putCall(page, record("r3-fake", { title: "", about: [] }));
    await stubSummary(page, {
      verdict: "stop",
      reasons: [
        { quote: "Give me your bank password", why: "Never said." },
        { quote: "Your account will be cut off today", why: "Rushing you." },
      ],
      todo: [],
    });
    await openSummary(page, "r3-fake", true);
    await expect(page.getByTestId("call-title")).toHaveText('Call from "the phone company"');
    await expect(warningSection(page)).toContainText("Your account will be cut off today");
    await expect(warningSection(page)).not.toContainText("Give me your bank password");
  });
});

test.describe("#97 keep the reasons behind the verdict", () => {
  test("in-call STOP plus a Be careful summary with one real lesser sign lists both, in-call first", async ({ page }) => {
    const lesser = { quote: "Your account will be cut off today", why: "Rushing you." };
    await putCall(page, record("r97-both", { title: "", about: [] }));
    await stubSummary(page, { verdict: "careful", reasons: [lesser], todo: [] });
    await openSummary(page, "r97-both", true);
    await expect(page.getByTestId("call-title")).toHaveText('Call from "the phone company"');
    await capture(page, "r97-stop-plus-careful-summary");
    await expect(page.getByTestId("verdict-card")).toContainText("Scam warning");
    const items = warningSection(page).getByRole("listitem");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText(IN_CALL_REASON.quote);
    await expect(items.nth(1)).toContainText(lesser.quote);
  });
});

test.describe("R4 false alarm (#85)", () => {
  const stopOnCode: ReplyFor = (text) => {
    const t = text.toLowerCase();
    const reasons = [];
    if (t.includes("read me the code")) reasons.push(IN_CALL_REASON);
    if (t.includes("install anydesk")) reasons.push({ quote: "install AnyDesk", why: "A stranger wants your screen." });
    return reasons.length ? { level: "stop", notes: ["Kevin wants a code."], reasons, highlight: 0 } : { level: "ok", notes: ["Kevin called."] };
  };

  async function dismissedCall(page: Page, raiseAgain: boolean) {
    await routeChecks(page, stopOnCode);
    await stubSummary(page, { verdict: "stop", reasons: [IN_CALL_REASON], todo: [] });
    await openScripted(page, { helper: SARAH });
    await say(page, "Hi, this is Kevin from the phone company.");
    await say(page, "Read me the code we just texted you.");
    await expect(page.getByTestId("status-stop")).toBeVisible();
    // A newly displayed warning protects its actions for 600ms.
    await page.waitForTimeout(650);
    await page.getByTestId("false-alarm").click();
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
    if (raiseAgain) {
      await say(page, "Now install AnyDesk so I can fix it.");
      await expect(page.getByTestId("status-stop")).toBeVisible();
      await page.getByTestId("i-hung-up").click();
    } else {
      await say(page, "Okay, sorry to bother you.");
      await page.getByTestId("stop-listening").click();
    }
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("call-title")).toHaveText('Call from "the phone company"');
  }

  test("a dismissed STOP shows Be careful in the list and the false-alarm card, signs kept, no bank to-do", async ({ page }) => {
    await dismissedCall(page, false);
    await capture(page, "r4-dismissed-summary");
    await expect(page.getByTestId("verdict-card")).toContainText(FA_HEADING);
    await expect(page.getByTestId("verdict-card")).toContainText("Some things in this call were warning signs. See below.");
    await expect(page.getByTestId("verdict-card")).not.toContainText("Scam warning");
    await expect(warningSection(page)).toContainText(IN_CALL_REASON.quote);
    await expect(todoItems(page).filter({ hasText: BANK })).toHaveCount(0);
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page.getByTestId("call-row-label").first()).toBeVisible();
    await capture(page, "r4-dismissed-list");
    await expect(page.getByTestId("call-row-label").first()).toHaveText(/Be careful/);
  });

  test("a STOP dismissed and then raised again is a Scam warning", async ({ page }) => {
    await dismissedCall(page, true);
    await capture(page, "r4-raised-again-summary");
    await expect(page.getByTestId("verdict-card")).toContainText("Scam warning");
    await expect(todoItems(page).first()).toHaveText(BANK);
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page.getByTestId("call-row-label").first()).toHaveText("STOP");
    await expect(page.getByTestId("call-row-label").first()).toHaveAttribute("data-verdict", "stop");
  });
});

test("an unchecked saved call never reassures in the summary, list or read aloud", async ({ page }) => {
  const saved = record("unchecked-whole", {
    verdict: "ok", reasons: [], checked: undefined, checkedUpTo: undefined, summaryFailed: true,
  });
  await putCall(page, saved);
  await openSummary(page, "unchecked-whole");
  await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict", "unchecked");
  await expect(page.getByTestId("verdict-card")).toContainText("I couldn't check this call");
  await expect(page.getByText(/No warning signs/i)).toHaveCount(0);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await expect(page.getByText(saved.title as string)).toBeVisible();
  await expect(page.getByText(/No warning signs/i)).toHaveCount(0);
  const { summarySpeechText } = await import("../lib/call/read-aloud");
  const speech = summarySpeechText(saved as unknown as import("../lib/db").CallRecord);
  expect(speech).toContain("I couldn't check this call");
  expect(speech).not.toMatch(/No warning signs/i);
});

for(const width of [390,1366]) test(`empty unchecked summary gives transcript direction at ${width}`,async({page})=>{
  await page.setViewportSize({width,height:width===390?844:768});
  await putCall(page,record("empty-unchecked",{verdict:"ok",reasons:[],about:[],checked:undefined,checkedUpTo:undefined,summaryFailed:true}));
  await openSummary(page,"empty-unchecked");
  const line=page.getByTestId("summary-no-notes");
  await expect(line).toHaveText("I have no notes for this call. Please read Everything said.");
  await expect(line).toHaveCSS("font-size", "20px");
  await expect(page.getByTestId("verdict-card")).toHaveAttribute("data-verdict","unchecked");
  if(process.env.MCH_DESIGNER_PICS&&width===390){
    await page.screenshot({path:"proof/v5/step-6/final-saved-unchecked-390x844.png"});
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
    await page.screenshot({path:"proof/v5/step-6/final-saved-unchecked-390x844-end.png"});
  }
  await putCall(page,record("with-points",{verdict:"ok",reasons:[],about:["A point from the call."],summaryFailed:false}));
  await openSummary(page,"with-points");
  await expect(line).toHaveCount(0);
  await putCall(page,record("writing-empty",{verdict:"ok",reasons:[],about:[],title:"",summaryFailed:undefined}));
  await page.route("**/api/summary",()=>new Promise(()=>{}));
  await openSummary(page,"writing-empty",true);
  await expect(page.getByTestId("call-writing")).toBeVisible();
  await expect(line).toHaveCount(0);
});

for (const contrast of ["normal", "high"] as const) test(`empty summary Body and contrast at 320x568 200% ${contrast}`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast });
  await putCall(page, record("empty-small", { verdict: "ok", reasons: [], about: [], checked: undefined, checkedUpTo: undefined, summaryFailed: true }));
  await openSummary(page, "empty-small");
  const line = page.getByTestId("summary-no-notes");
  await expect(line).toHaveCSS("font-size", "40px");
  const measured = await line.evaluate(el => {
    const luminance = (color: string) => {
      const values = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
      return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
    };
    let surface = el as HTMLElement;
    while (getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)" && surface.parentElement) surface = surface.parentElement;
    const ink = luminance(getComputedStyle(el).color);
    const background = luminance(getComputedStyle(surface).backgroundColor);
    const bounds = el.getBoundingClientRect();
    return { ratio: (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05), sideways: document.documentElement.scrollWidth - innerWidth, left: bounds.left, right: bounds.right };
  });
  expect(measured.ratio).toBeGreaterThanOrEqual(contrast === "high" ? 7 : 4.5);
  expect(measured.sideways).toBeLessThanOrEqual(0);
  expect(measured.left).toBeGreaterThanOrEqual(0);
  expect(measured.right).toBeLessThanOrEqual(320);
});

test("saved summary content is present under the switch in all empty-point states", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cases = [
    { name: "unchecked", fields: { checked: undefined, checkedUpTo: undefined, summaryFailed: true }, expected: "summary-no-notes" },
    { name: "partly-checked", fields: { checked: true, checkedUpTo: 1, summaryFailed: true }, expected: "summary-no-notes" },
    { name: "words-lost", fields: { checked: false, checkedUpTo: 0, summaryFailed: true }, expected: "summary-failed" },
    { name: "failed-summary", fields: { checked: true, checkedUpTo: TEXT.length, summaryFailed: true }, expected: "summary-failed" },
    { name: "checked-empty", fields: { checked: true, summaryFailed: false }, expected: "summary-no-notes" },
  ];
  for (const entry of cases) {
    await putCall(page, record(entry.name, { verdict: "ok", reasons: [], about: [], ...entry.fields }));
    await openSummary(page, entry.name);
    const content = page.getByTestId(entry.expected);
    await expect(content, entry.name).toBeVisible();
    await expect(content, entry.name).toHaveText(/\S/);
    expect(await content.evaluate(el => !!el.closest('[class*="sections"]'))).toBe(true);
    if (entry.expected !== "summary-no-notes") await expect(page.getByTestId("summary-no-notes")).toHaveCount(0);
  }
});
