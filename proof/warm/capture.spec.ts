import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test } from "../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../tests/helpers";
import { previewLang } from "../../tests/i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "../../tests/listening-script";

// Warm boards (issue 236): captures for the type + brand + Welcome hero + person row + STOP line.
const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "out");
const SIZES = [
  { tag: "390", width: 390, height: 844 },
  { tag: "1180", width: 1180, height: 820 },
] as const;

function localAt(daysAgo: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

const CALLS = {
  stop: {
    id: "warm-stop",
    startTime: localAt(0, 10, 30),
    length: 360,
    title: 'Call from "the phone company"',
    about: ["Kevin said he was from the phone company", "He wanted me to read out a code"],
    notes: [],
    fullText: "Kevin: Read me the code we just texted you.",
    verdict: "stop" as const,
    reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks my account" }],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
  },
  ok: {
    id: "warm-ok",
    startTime: localAt(1, 9, 5),
    length: 120,
    title: 'Call from "Dr. Patel\'s office"',
    about: ["Appointment confirmed for Friday at 10 am."],
    notes: [],
    fullText: "Reception: Your appointment is Friday at ten.",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
  },
};

async function seed(page: Page, options: { helper?: typeof SARAH | null; calls?: Array<keyof typeof CALLS> }) {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(
    async ([helper, calls]) => {
      const bridge = (window as unknown as { __myCallHelperDb: Record<string, (v?: unknown) => Promise<unknown>> }).__myCallHelperDb;
      if (helper) await bridge.setHelper(helper);
      for (const call of calls ?? []) await bridge.putCall(call);
    },
    [options.helper ?? null, (options.calls ?? []).map((k) => CALLS[k])] as const,
  );
}

async function listening(page: Page, helper: typeof SARAH | null, lines: number) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper });
  for (const line of SAMPLE_LINES.slice(0, lines)) {
    await say(page, line);
    await page.waitForTimeout(150);
  }
}

type State = { name: string; returning?: boolean; mask?: string[]; lang?: "fr" | "es"; run: (page: Page) => Promise<void> };
const PILL = ['[data-testid="listening-pill"]'];

const STATES: State[] = [
  { name: "welcome-hero", returning: false, run: async (page) => { await page.goto(`${APP}welcome`); await waitForHydration(page); await page.getByTestId("welcome-hero").waitFor(); } },
  { name: "welcome-hero-fr", returning: false, lang: "fr", run: async (page) => { await page.goto(`${APP}welcome`); await waitForHydration(page); await page.getByTestId("welcome-hero").waitFor(); } },
  { name: "welcome-hero-es", returning: false, lang: "es", run: async (page) => { await page.goto(`${APP}welcome`); await waitForHydration(page); await page.getByTestId("welcome-hero").waitFor(); } },
  { name: "person-form-edit", run: async (page) => { await page.goto(`${APP}welcome?mode=edit`); await waitForHydration(page); await page.getByLabel("Their name").waitFor(); } },
  {
    name: "mycalls",
    run: async (page) => {
      await seed(page, { helper: SARAH, calls: ["stop", "ok"] });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("call-list").waitFor();
    },
  },
  {
    name: "mycalls-no-person",
    run: async (page) => {
      await seed(page, { calls: ["ok"] });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("call-list").waitFor();
    },
  },
  { name: "allow-microphone", run: async (page) => { await page.goto(`${APP}allow-microphone`); await waitForHydration(page); await page.getByTestId("allow-privacy-note").waitFor(); } },
  {
    name: "listening-calm",
    mask: PILL,
    run: async (page) => {
      await listening(page, SARAH, 1);
      await page.getByTestId("note").first().waitFor();
      await page.waitForSelector('[data-testid="listening"][data-level="ok"]');
      await page.waitForTimeout(500);
    },
  },
  {
    name: "listening-stop-no-person",
    mask: PILL,
    run: async (page) => {
      await listening(page, null, 5);
      await page.waitForSelector('[data-testid="listening"][data-level="stop"]');
      await page.waitForTimeout(500);
    },
  },
  {
    name: "summary-stop",
    run: async (page) => {
      await seed(page, { helper: SARAH, calls: ["stop"] });
      await page.goto(`${APP}call?id=${CALLS.stop.id}`);
      await waitForHydration(page);
      await page.getByTestId("verdict-card").waitFor();
    },
  },
];

for (const state of STATES) {
  const contrasts = state.lang ? (["normal"] as const) : (["normal", "high"] as const);
  for (const size of SIZES) {
    for (const step of [0, 4] as const) {
      for (const contrast of contrasts) {
        const id = `${state.name}__${size.tag}-${step === 0 ? "100" : "200"}-${contrast}`;
        test.describe(id, () => {
          test.use({ returningVisitor: state.returning ?? true, allowedConsoleErrors: [/502|Bad Gateway|500|Internal Server Error/] });
          test(id, async ({ page }) => {
            if (state.lang) await previewLang(page, state.lang);
            await seedSettings(page, { textStep: step, contrast });
            await page.setViewportSize({ width: size.width, height: size.height });
            await state.run(page);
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
          });
        });
      }
    }
  }
}
