import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test } from "../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../tests/helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "../../tests/listening-script";

// Slice 49 phase (a): every reachable screen and state, at two widths, 100% and
// 200% text, normal and high contrast. Each cell writes a full-page PNG and the
// page's text (innerText plus aria-label, title, placeholder and alt). Run it
// before and after the change and compare with compare.mjs.
// Times that move between runs (the listening timer, "I emailed Sarah at 11:36")
// are masked in the PNG and normalized in the text.

const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "out");
const SIZES = [
  { tag: "390", width: 390, height: 844 },
  { tag: "1180", width: 1180, height: 820 },
] as const;
const STEPS = [0, 4] as const;
const CONTRASTS = ["normal", "high"] as const;

const SARAH_NO_PHONE = { name: "Sarah", email: "sarah@example.com", phone: "" };
const SARAH_PHONE_ONLY = { name: "Sarah Jane Smith", email: "", phone: "416-555-0123" };

function localAt(daysAgo: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

const base = {
  notes: [] as string[],
  falseAlarm: false,
  hungUp: false,
};
const CALLS = {
  stop: {
    ...base,
    id: "i18n-stop",
    startTime: localAt(0, 10, 30),
    length: 360,
    title: 'Call from "the phone company"',
    about: ['A man called "Kevin" said he was from the phone company', "He wanted me to install AnyDesk and read out a code"],
    fullText: "Kevin: Install AnyDesk and read the code we texted.",
    verdict: "stop" as const,
    reasons: [
      { quote: "Install AnyDesk so I can fix it", why: "A stranger wanted to control my screen" },
      { quote: "Read me the code we just texted you", why: "That code unlocks my account" },
    ],
    todoStates: { "Call the phone company using the number on my bill": false },
    hungUp: true,
    helperEmailedAt: localAt(0, 10, 36),
  },
  careful: {
    ...base,
    id: "i18n-careful",
    startTime: localAt(1, 9, 5),
    length: 60,
    title: 'Call from "Bank security"',
    about: ["Caller asked for online banking codes."],
    fullText: "Caller: We need the code we texted you.",
    verdict: "careful" as const,
    reasons: [{ quote: "read me the code", why: "Banks do not ask for one-time codes on a cold call." }],
    todoStates: { "Call your bank using the number on your card.": true },
  },
  ok: {
    ...base,
    id: "i18n-ok",
    startTime: "2026-11-03T18:30:00.000Z",
    length: 420,
    title: "Dr. Patel's office",
    about: ["Appointment moved to Thursday at 2 pm."],
    fullText: "Office: Your visit is Thursday at two.",
    verdict: "ok" as const,
    reasons: [],
    todoStates: { "Write the new time on your calendar.": false },
  },
  falseAlarm: {
    ...base,
    id: "i18n-false-alarm",
    startTime: "2026-11-02T18:30:00.000Z",
    length: 200,
    title: "Call from the pharmacy",
    about: ["The pharmacy said a prescription is ready."],
    fullText: "Pharmacy: your prescription is ready, can you confirm your birth date.",
    verdict: "stop" as const,
    falseAlarm: true,
    reasons: [{ quote: "confirm your birth date", why: "Asked for personal details." }],
    todoStates: {},
  },
  failed: {
    ...base,
    id: "i18n-failed",
    startTime: "2026-11-01T18:30:00.000Z",
    length: 30,
    title: "",
    about: [],
    fullText: "Hello, is this the right number for the dentist?",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
    summaryFailed: true,
  },
  nothing: {
    ...base,
    id: "i18n-nothing",
    startTime: "2026-10-31T18:30:00.000Z",
    length: 10,
    title: "",
    about: [],
    fullText: "",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
    summaryFailed: true,
  },
  writing: {
    ...base,
    id: "i18n-writing",
    startTime: "2026-10-30T18:30:00.000Z",
    length: 90,
    title: "",
    about: [],
    fullText: "Hello, this is a call that is waiting for its summary.",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
  },
};

async function db(page: Page, fn: string, arg: unknown) {
  await page.evaluate(
    async ([name, value]) => {
      const bridge = (window as unknown as { __myCallHelperDb: Record<string, (v?: unknown) => Promise<unknown>> }).__myCallHelperDb;
      await bridge[name as string](value);
    },
    [fn, arg] as const,
  );
}

async function seed(page: Page, options: { helper?: typeof SARAH | null; calls?: Array<keyof typeof CALLS> }) {
  await page.goto(APP);
  await waitForHydration(page);
  if (options.helper) await db(page, "setHelper", options.helper);
  for (const key of options.calls ?? []) await db(page, "putCall", CALLS[key]);
}

async function openCall(page: Page, key: keyof typeof CALLS, query = "") {
  await page.goto(`${APP}call?id=${CALLS[key].id}${query}`);
  await waitForHydration(page);
}

async function listening(page: Page, helper: typeof SARAH | null | undefined, lines: number) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper });
  for (const line of SAMPLE_LINES.slice(0, lines)) {
    await say(page, line);
    await page.waitForTimeout(150);
  }
}

async function settle(page: Page, level?: string) {
  if (level) await page.waitForSelector(`[data-testid="listening"][data-level="${level}"]`);
  await page.waitForTimeout(700);
}

type Ctx = { page: Page; width: number };
type State = {
  name: string;
  returning?: boolean;
  emailLive?: boolean;
  mask?: string[];
  only?: "390" | "1180";
  run: (ctx: Ctx) => Promise<void>;
};

const PILL_MASK = ['[data-testid="listening-pill"]'];

const STATES: State[] = [
  { name: "welcome-first", returning: false, run: async ({ page }) => { await page.goto(`${APP}welcome`); await waitForHydration(page); } },
  {
    name: "welcome-first-errors",
    returning: false,
    run: async ({ page }) => {
      await page.goto(`${APP}welcome`);
      await waitForHydration(page);
      await page.locator('input[name="email"]').fill("not-an-email");
      await page.getByRole("button", { name: "Save and continue" }).click();
      await page.getByTestId("name-error").waitFor();
    },
  },
  { name: "welcome-first-email-off", returning: false, emailLive: false, run: async ({ page }) => { await page.goto(`${APP}welcome`); await waitForHydration(page); } },
  {
    name: "welcome-edit",
    run: async ({ page }) => {
      await seed(page, { helper: SARAH });
      await page.goto(`${APP}welcome?mode=edit`);
      await waitForHydration(page);
      await page.locator('input[name="name"]').and(page.locator(":not([disabled])")).waitFor();
    },
  },
  { name: "mycalls-empty", run: async ({ page }) => { await page.goto(APP); await waitForHydration(page); await page.getByTestId("call-list-empty").waitFor(); } },
  {
    name: "mycalls-calls",
    run: async ({ page }) => {
      await seed(page, { helper: SARAH, calls: ["stop", "careful", "ok", "falseAlarm", "failed"] });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("call-list").waitFor();
    },
  },
  {
    name: "mycalls-search-none",
    run: async ({ page }) => {
      await seed(page, { calls: ["ok"] });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("call-search-input").fill("zebra");
      await page.getByTestId("call-search-no-results").waitFor();
    },
  },
  {
    name: "mycalls-aa-open",
    only: "390",
    run: async ({ page }) => {
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("text-size-trigger").click();
      await page.locator('[data-testid="readability-controls"][data-open="true"]').waitFor();
    },
  },
  { name: "allow-microphone", run: async ({ page }) => { await page.goto(`${APP}allow-microphone`); await waitForHydration(page); } },
  ...(["a", "b", "c", "d", "e"] as const).map((kind) => ({
    name: `problem-${kind}`,
    run: async ({ page }: Ctx) => {
      await page.goto(`${APP}problem?kind=${kind}`);
      await waitForHydration(page);
      await page.getByTestId(`problem-${kind}`).waitFor();
    },
  })),
  { name: "call-not-found", run: async ({ page }) => { await page.goto(`${APP}call?id=nope`); await waitForHydration(page); await page.getByTestId("call-not-found").waitFor(); } },
  ...(["stop", "careful", "ok", "falseAlarm"] as const).map((key) => ({
    name: `summary-${key}`,
    run: async ({ page }: Ctx) => {
      await seed(page, { helper: SARAH, calls: [key] });
      await openCall(page, key);
      await page.getByTestId("verdict-card").waitFor();
    },
  })),
  {
    name: "summary-ok-email-button",
    run: async ({ page }) => {
      await seed(page, { helper: SARAH, calls: ["ok"] });
      await openCall(page, "ok");
      await page.getByTestId("email-helper").waitFor();
    },
  },
  {
    name: "summary-stop-full-tab",
    run: async ({ page }) => {
      await seed(page, { helper: SARAH, calls: ["stop"] });
      await openCall(page, "stop");
      await page.getByRole("tab", { name: "Everything that was said" }).click();
      await page.getByTestId("saved-full-text").waitFor();
    },
  },
  {
    name: "summary-stop-rename-delete",
    run: async ({ page }) => {
      await seed(page, { helper: SARAH, calls: ["stop"] });
      await openCall(page, "stop");
      await page.getByTestId("change-name").click();
      await page.getByTestId("call-title-input").waitFor();
      await page.getByTestId("delete-call").click();
      await page.getByTestId("delete-dialog").waitFor();
    },
  },
  { name: "summary-failed", run: async ({ page }) => { await seed(page, { calls: ["failed"] }); await openCall(page, "failed"); await page.getByTestId("summary-failed").waitFor(); } },
  { name: "summary-nothing-heard", run: async ({ page }) => { await seed(page, { calls: ["nothing"] }); await openCall(page, "nothing"); await page.getByTestId("summary-failed").waitFor(); } },
  {
    name: "summary-writing",
    run: async ({ page }) => {
      await page.route("**/api/summary", () => {
        /* never answers: the writing state stays */
      });
      await seed(page, { calls: ["writing"] });
      await openCall(page, "writing", "&writing=1");
      await page.getByTestId("call-writing").waitFor();
    },
  },
  {
    name: "demo-start",
    run: async ({ page }) => {
      await page.addInitScript(() => {
        const Orig = window.AudioContext;
        window.AudioContext = class extends Orig {
          get state(): AudioContextState {
            return "suspended";
          }
          resume(): Promise<void> {
            return new Promise(() => {});
          }
        } as typeof AudioContext;
      });
      await page.goto(`${APP}demo`);
      await page.getByTestId("demo-start-button").waitFor();
    },
  },
  {
    name: "sample-call-start",
    mask: PILL_MASK,
    run: async ({ page }) => {
      await routeChecks(page, sampleReply);
      await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
      await page.getByTestId("listening-pill").waitFor();
      await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
      await say(page, SAMPLE_LINES[0]);
      await settle(page, "ok");
    },
  },
  { name: "listening-calm-empty", mask: PILL_MASK, run: async ({ page }) => { await listening(page, null, 0); await settle(page, "ok"); } },
  { name: "listening-calm", mask: PILL_MASK, run: async ({ page }) => { await listening(page, SARAH, 1); await page.getByTestId("note").first().waitFor(); await settle(page, "ok"); } },
  {
    name: "listening-calm-saidit-all",
    mask: PILL_MASK,
    run: async ({ page }) => {
      await listening(page, SARAH, 1);
      await page.getByTestId("note").first().waitFor();
      await page.getByRole("button", { name: "I said it" }).click();
      await page.getByRole("tab", { name: "Everything said" }).click();
      await settle(page, "ok");
    },
  },
  { name: "listening-careful", mask: PILL_MASK, run: async ({ page }) => { await listening(page, SARAH, 2); await settle(page, "careful"); } },
  {
    name: "listening-stop-emailed",
    mask: [...PILL_MASK, '[data-testid="stop-email-status"]'],
    run: async ({ page }) => {
      await listening(page, SARAH, 5);
      await settle(page, "stop");
      await page.getByTestId("stop-email-status").waitFor();
      await page.waitForFunction(() => !document.querySelector('[data-testid="stop-email-status"]')?.textContent?.includes("Emailing"));
      await settle(page);
    },
  },
  {
    name: "listening-stop-email-failed",
    mask: PILL_MASK,
    run: async ({ page }) => {
      await listening(page, SARAH, 0);
      await page.route("**/mycallhelper/api/helper-email", (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"ok":false}' }));
      for (const line of SAMPLE_LINES) await say(page, line);
      await settle(page, "stop");
      await page.waitForFunction(() => document.querySelector('[data-testid="stop-email-status"]')?.textContent?.includes("couldn"));
      await settle(page);
    },
  },
  { name: "listening-stop-phone-only", mask: PILL_MASK, run: async ({ page }) => { await listening(page, SARAH_PHONE_ONLY, 5); await settle(page, "stop"); } },
  { name: "listening-stop-email-off", emailLive: false, mask: PILL_MASK, run: async ({ page }) => { await listening(page, SARAH_NO_PHONE, 5); await settle(page, "stop"); } },
  {
    name: "listening-problem-d",
    mask: PILL_MASK,
    run: async ({ page }) => {
      await listening(page, SARAH, 1);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("d"));
      await page.getByTestId("problem-d").waitFor();
      await settle(page);
    },
  },
  {
    name: "listening-problem-c",
    mask: PILL_MASK,
    run: async ({ page }) => {
      await listening(page, SARAH, 1);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
      await page.getByTestId("problem-c").waitFor();
      await settle(page);
    },
  },
  {
    name: "listening-false-alarm",
    mask: PILL_MASK,
    run: async ({ page }) => {
      await listening(page, SARAH_PHONE_ONLY, 5);
      await settle(page, "stop");
      await page.getByTestId("false-alarm").click();
      await settle(page, "ok");
    },
  },
];

/** The page's words: innerText plus the attributes a screen reader or a hover shows. */
async function pageText(page: Page): Promise<string> {
  const raw = await page.evaluate(() => {
    const attrs: string[] = [];
    for (const el of Array.from(document.querySelectorAll("*"))) {
      for (const name of ["aria-label", "title", "placeholder", "alt", "aria-roledescription", "value"]) {
        const v = el.getAttribute(name);
        if (v !== null && v !== "") attrs.push(`${el.tagName.toLowerCase()}[${name}]=${v}`);
      }
    }
    return [`title=${document.title}`, `lang=${document.documentElement.lang}`, "--- innerText", document.body.innerText, "--- attributes", ...attrs].join("\n");
  });
  // Moving clocks: the listening timer and its spoken form, and "at 10:36"-style times written now.
  return raw
    .replace(/\b\d{2}:\d{2}\b(?!\s?[AP]M)/g, "MM:SS")
    .replace(/(I emailed \S+ at )\d{1,2}:\d{2}\s?[AP]M/g, "$1TIME")
    .replace(/(Listening|Sample call), (\d+ minutes? )?\d+ seconds?/g, "$1, ELAPSED");
}

for (const state of STATES) {
  for (const size of SIZES) {
    if (state.only && state.only !== size.tag) continue;
    for (const step of STEPS) {
      for (const contrast of CONTRASTS) {
        const id = `${state.name}__${size.tag}-${step === 0 ? "100" : "200"}-${contrast}`;
        test.describe(id, () => {
          test.use({ returningVisitor: state.returning ?? true, helperEmailLive: state.emailLive ?? true, allowedConsoleErrors: [/502|Bad Gateway|500|Internal Server Error/] });
          test(id, async ({ page }) => {
            // CAPTURE_RESUME=1: a run cut short carries on where it stopped.
            test.skip(!!process.env.CAPTURE_RESUME && fs.existsSync(path.join(OUT, `${id}.txt`)), "already captured");
            await seedSettings(page, { textStep: step, contrast });
            await page.setViewportSize({ width: size.width, height: size.height });
            await state.run({ page, width: size.width });
            // No hover or pressed look left over from a click.
            await page.mouse.move(0, 0);
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(250);
            fs.mkdirSync(OUT, { recursive: true });
            await page.screenshot({
              path: path.join(OUT, `${id}.png`),
              fullPage: true,
              animations: "disabled",
              mask: (state.mask ?? []).map((s) => page.locator(s)),
            });
            fs.writeFileSync(path.join(OUT, `${id}.txt`), `${await pageText(page)}\n`);
          });
        });
      }
    }
  }
}
