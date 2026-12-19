import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test } from "../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../tests/helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "../../tests/listening-script";

// Issue 233 (Arshan pass A): before/after captures.
//   - spacing snap: Welcome, My calls, Allow microphone, Summary, Listening, Problem, Demo
//     at 390x844 and 320x568, 200% text;
//   - notes void: calm listening with one note at 390x844 and 360x700, 100% and 200%.
// Run the same spec from origin/main (before) and from the branch (after):
//   CAPTURE_DIR=proof/233-spacing/before npx playwright test -c proof/233-spacing/capture.config.ts

const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "out");
const SIZES = {
  "390x844": { width: 390, height: 844 },
  "360x700": { width: 360, height: 700 },
  "320x568": { width: 320, height: 568 },
} as const;
type SizeTag = keyof typeof SIZES;

const SARAH_NO_PHONE = { name: "Sarah", email: "sarah@example.com", phone: "" };

function localAt(daysAgo: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

const CALLS = {
  stop: {
    id: "p233-stop",
    startTime: localAt(0, 10, 30),
    length: 360,
    title: 'Call from "the phone company"',
    about: ["Kevin said he was from the phone company", "He wanted me to read out a code"],
    notes: [],
    fullText: "Kevin: Read me the code we just texted you.",
    verdict: "stop" as const,
    reasons: [
      { quote: "Read me the code we just texted you", why: "That code unlocks my account" },
      { quote: "install AnyDesk", why: "A stranger wanted to control my screen" },
    ],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
  },
  ok: {
    id: "p233-ok",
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

async function listening(page: Page, lines: number) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH_NO_PHONE });
  for (const line of SAMPLE_LINES.slice(0, lines)) {
    await say(page, line);
    await page.waitForTimeout(150);
  }
}

type State = {
  name: string;
  returning?: boolean;
  mask?: string[];
  cells: Array<{ size: SizeTag; step: 0 | 4 }>;
  run: (page: Page) => Promise<void>;
};

const PILL = ['[data-testid="listening-pill"]'];
const big: Array<{ size: SizeTag; step: 0 | 4 }> = [
  { size: "390x844", step: 4 },
  { size: "320x568", step: 4 },
];

const STATES: State[] = [
  { name: "welcome-first", returning: false, cells: big, run: async (page) => { await page.goto(`${APP}welcome`); await waitForHydration(page); await page.locator('input[name="name"]').waitFor(); } },
  {
    name: "mycalls-calls",
    cells: big,
    run: async (page) => {
      await seed(page, { helper: SARAH, calls: ["stop", "ok"] });
      await page.goto(APP);
      await waitForHydration(page);
      await page.getByTestId("call-list").waitFor();
    },
  },
  { name: "allow-microphone", cells: big, run: async (page) => { await page.goto(`${APP}allow-microphone`); await waitForHydration(page); } },
  {
    name: "summary-stop",
    cells: big,
    run: async (page) => {
      await seed(page, { helper: SARAH, calls: ["stop"] });
      await page.goto(`${APP}call?id=${CALLS.stop.id}`);
      await waitForHydration(page);
      await page.getByTestId("verdict-card").waitFor();
    },
  },
  {
    name: "listening-calm-1note",
    mask: PILL,
    cells: [
      { size: "390x844", step: 0 },
      { size: "390x844", step: 4 },
      { size: "360x700", step: 0 },
      { size: "360x700", step: 4 },
      { size: "320x568", step: 4 },
    ],
    run: async (page) => {
      await listening(page, 1);
      // 320x568 at 200% shrinks the Notes area to its tabs row (issue 164), so the note is attached, not visible.
      await page.getByTestId("note").first().waitFor({ state: "attached" });
      await page.waitForSelector('[data-testid="listening"][data-level="ok"]');
      await page.waitForTimeout(500);
    },
  },
  {
    name: "listening-stop",
    mask: PILL,
    cells: big,
    run: async (page) => {
      await listening(page, 5);
      await page.waitForSelector('[data-testid="listening"][data-level="stop"]');
      await page.waitForTimeout(500);
    },
  },
  {
    name: "problem-d",
    cells: big,
    run: async (page) => {
      await page.goto(`${APP}problem?kind=d`);
      await waitForHydration(page);
      await page.getByTestId("problem-d").waitFor();
    },
  },
  {
    name: "demo-start",
    cells: big,
    run: async (page) => {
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
];

for (const state of STATES) {
  for (const cell of state.cells) {
    const id = `${state.name}__${cell.size}-${cell.step === 0 ? "100" : "200"}`;
    test.describe(id, () => {
      test.use({ returningVisitor: state.returning ?? true, allowedConsoleErrors: [/502|Bad Gateway|500|Internal Server Error/] });
      test(id, async ({ page }) => {
        await seedSettings(page, { textStep: cell.step, contrast: "normal" });
        await page.setViewportSize(SIZES[cell.size]);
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
