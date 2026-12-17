import path from "node:path";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";
import { PROBLEM_DROPS, stepsFor, WIDE_PROBLEM_DROPS } from "../lib/listening/fit";

// Slice 31 (#91): a problem while listening (packet §4.8 c or d) shows in the status slot of
// the Advice panel, to the boards in design/fixes/*Problem*. It fits by the live fit, never
// by scrolling; the title and "Try again" never go. During Be careful or STOP it is not drawn
// (designer ruling): the warning keeps its place.

test.use({ allowedConsoleErrors: [/503|Service Unavailable/] });

/** Calm, with every sample note on screen (the boards show a call four minutes in). */
const calmReply: ReplyFor = () => ({ level: "ok", notes: SAMPLE_NOTES.slice(0, 4) });

/** Open a calm scripted call with notes, then make the next check fail: §4.8 d. */
async function toProblem(page: import("@playwright/test").Page, reply: ReplyFor = calmReply, lines = 2) {
  await routeChecks(page, reply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES.slice(0, lines - 1)) await say(page, line);
  await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
  // Registered last, so it wins over routeChecks' handler.
  await page.route("**/api/check", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }));
  await say(page, SAMPLE_LINES[lines - 1]);
}

test.describe("fit steps", () => {
  test("the boards' order: the list goes, then the text shortens, then (phone) Notes give way", () => {
    expect(stepsFor("ok", "phone", false, true).map((s) => s.cls)).toEqual(["drop-reference", "short-problem", "drop-notes"]);
    expect(stepsFor("ok", "stacked", false, true).map((s) => s.cls)).toEqual(["short-reference", "drop-reference", "short-problem"]);
    expect(stepsFor("ok", "wide", false, true).map((s) => s.cls)).toEqual(["short-reference", "drop-reference", "short-problem"]);
    // Never a step for the title or "Try again".
    for (const s of [...PROBLEM_DROPS, ...WIDE_PROBLEM_DROPS]) expect(s.label).not.toMatch(/title|Try again/i);
    // Without a problem, calm is unchanged.
    expect(stepsFor("ok", "phone", false, false).map((s) => s.cls)).toEqual(["drop-calm-line", "drop-reference"]);
  });
});

test("calm: the card takes the status slot; the hearing line hides; Try again brings the status card back", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 740 });
  await toProblem(page);
  const card = page.getByTestId("problem-d");
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card.getByRole("heading")).toHaveText("Something went wrong on our side");
  await expect(card).toContainText("I can't give advice right now. If you're not sure about this call, hang up and call back on a number you trust.");
  await expect(page.getByTestId("advice").getByTestId("problem-d")).toBeVisible();
  await expect(page.getByTestId("status-ok")).toHaveCount(0);
  await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
  await expect(page.getByTestId("hearing-line")).toBeHidden();
  // Notes and the timer are kept.
  await expect(page.getByTestId("note")).toHaveCount(4);
  await expect(page.getByTestId("listening-pill")).toBeVisible();
  // Try again: the next check succeeds and the status card is back.
  await page.unroute("**/api/check");
  await routeChecks(page, calmReply);
  await card.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
  // Calm is back: the status card (or, before "I said it", the reminder in its place).
  await expect(page.getByTestId("status-ok").or(page.getByTestId("recording-reminder")).first()).toBeVisible();
  await expect(page.getByTestId("hearing-line")).toBeVisible();
});

test("a problem during STOP is not drawn: STOP keeps its place", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  const stopReply: ReplyFor = (t) =>
    /code|anydesk/i.test(t)
      ? { level: "stop", notes: SAMPLE_NOTES, reasons: [{ quote: "Read me the code", why: "That code unlocks your account." }] }
      : { level: "ok", notes: SAMPLE_NOTES.slice(0, 1) };
  await toProblem(page, stopReply, 5);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-testid^="problem-"]')).toHaveCount(0);
  await expect(page.getByTestId("i-hung-up")).toBeVisible();
  await expect(page.getByTestId("false-alarm")).toBeVisible();
});

test("a problem during Be careful is not drawn: the warning keeps its place", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 740 });
  const carefulReply: ReplyFor = (t) =>
    /cut off/i.test(t)
      ? { level: "careful", notes: SAMPLE_NOTES.slice(0, 2), reasons: [{ quote: "cut off today", why: "Real companies don't rush you." }] }
      : { level: "ok", notes: SAMPLE_NOTES.slice(0, 1) };
  await routeChecks(page, carefulReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await page.route("**/api/check", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }));
  await say(page, SAMPLE_LINES[2]);
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-testid^="problem-"]')).toHaveCount(0);
  await expect(page.getByTestId("status-careful")).toBeVisible();
});

// B7: the problem cells. Each surface at the board's size, 100% and 200%, both contrasts.
const SURFACES = [
  { board: "PadLProblem", width: 1180, height: 740, tag: "" },
  { board: "PadPProblem", width: 820, height: 1100, tag: "" },
  { board: "LapProblem", width: 1366, height: 630, tag: "" },
  { board: "PhoneProblem", width: 360, height: 700, tag: "" },
  // The phone's full height too (the matrix's 360 x 780).
  { board: "PhoneProblem", width: 360, height: 780, tag: "-h780" },
] as const;
/**
 * Reported to the PM (slice 31): the app's 200% text is 44px (22px body), the board's 40px.
 * At the board's 360 x 700 the advice is 16px taller than the screen after every step (the list,
 * the first sentence and the Notes gone); 79px in high contrast (3px edges, longer wrap). It fits
 * at 360 x 780. Text is never shrunk.
 */
const KNOWN_FAILURES: Record<string, string> = {
  "PhoneProblemXL-normal": "360x700 at 200%: advice 656 in 640 after every step (app text 44px vs board 40px); reported",
  "PhoneProblemXL-high": "360x700 at 200% high contrast: advice 719 in 640 after every step; reported",
};
/** Where the boards show the "Hang up if..." card (normal contrast; high contrast must fit the same way or by later steps). */
const LIST_ON_BOARD: Record<string, boolean> = {
  PadLProblem: true,
  PadPProblem: true,
  LapProblem: true,
  PhoneProblem: true,
  PadPProblemXL: true,
  PadLProblemXL: false,
  LapProblemXL: false,
  PhoneProblemXL: false,
};

test.describe("problem matrix", () => {
  for (const s of SURFACES)
    for (const xl of [false, true])
      for (const contrast of ["normal", "high"] as const) {
        const board = `${s.board}${xl ? "XL" : ""}`;
        const id = `${board}${s.tag}-${contrast}`;
        test(id, async ({ page }) => {
          if (KNOWN_FAILURES[id]) test.fail(true, KNOWN_FAILURES[id]);
          await page.setViewportSize({ width: s.width, height: s.height });
          await seedSettings(page, { textStep: xl ? 4 : 0, contrast });
          await toProblem(page);
          await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 10_000 });
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const m = await page.evaluate(() => {
            const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
            const advice = root.querySelector<HTMLElement>("[data-advice]")!;
            const shown = (sel: string) => {
              const el = root.querySelector<HTMLElement>(sel);
              if (!el) return false;
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== "none";
            };
            const inScreen = (sel: string) => {
              const r = root.querySelector<HTMLElement>(sel)!.getBoundingClientRect();
              return r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.left >= 0 && r.right <= window.innerWidth + 0.5;
            };
            return {
              pageScroll: document.documentElement.scrollHeight - window.innerHeight,
              screen: { ch: root.clientHeight, sh: root.scrollHeight, cw: root.clientWidth, sw: root.scrollWidth },
              advice: { ch: advice.clientHeight, sh: advice.scrollHeight },
              innerScroll: [...advice.querySelectorAll<HTMLElement>("*")]
                .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
                .map((el) => el.className),
              titleIn: inScreen(".problem-title"),
              tryAgainIn: inScreen(".problem-try-again"),
              list: shown(".reference-card"),
              notes: shown("[data-notes]"),
              hearing: shown(".hearing-line"),
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
            };
          });
          await page.screenshot({ path: path.join(__dirname, "..", "proof", "listening-problem", `${id}.png`) });
          console.log(`${id} | drops: ${m.drops || "none"} | fits ${m.fits} | list ${m.list} | notes ${m.notes} | advice ${m.advice.sh}/${m.advice.ch}`);

          expect(m.pageScroll, "the page does not scroll").toBeLessThanOrEqual(1);
          expect(m.screen.sh, "nothing cut off").toBeLessThanOrEqual(m.screen.ch + 1);
          expect(m.screen.sw).toBeLessThanOrEqual(m.screen.cw + 1);
          expect(m.advice.sh, "the advice does not scroll").toBeLessThanOrEqual(m.advice.ch + 1);
          expect(m.innerScroll, "nothing in the advice scrolls inside itself").toEqual([]);
          expect(m.titleIn, "the title is inside the screen").toBe(true);
          expect(m.tryAgainIn, '"Try again" is inside the screen').toBe(true);
          expect(m.fits).toBe("true");
          expect(m.hearing, '"I can hear the call." is hidden').toBe(false);
          if (contrast === "normal") expect(m.list, "the list is where the board shows it").toBe(LIST_ON_BOARD[board]);
          if (board === "PhoneProblemXL") expect(m.notes, "Notes give way on the phone at 200% (designer ruling)").toBe(false);
          if (board === "PhoneProblem" || board === "PadLProblem") expect(m.notes).toBe(true);
        });
      }
});
