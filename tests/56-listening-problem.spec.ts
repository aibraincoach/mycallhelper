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
async function toProblem(page: import("@playwright/test").Page, reply: ReplyFor = calmReply, lines = 2, readyTestId = "note") {
  await routeChecks(page, reply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES.slice(0, lines - 1)) await say(page, line);
  // Wait for the level the earlier lines give before the check starts failing (a slow
  // reply would otherwise land after the 503 route and never arrive).
  await expect(page.getByTestId(readyTestId).first()).toBeVisible({ timeout: 10_000 });
  // Registered last, so it wins over routeChecks' handler.
  await page.route("**/api/check", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }));
  await say(page, SAMPLE_LINES[lines - 1]);
}

test.describe("fit steps", () => {
  test("the boards' order: the list goes, then the text shortens, then (phone) Notes give way; last resort the text", () => {
    // Review of PR 138 (PM decision): the last step hides the problem text whole, never "Try again".
    expect(stepsFor("ok", "phone", false, true).map((s) => s.cls)).toEqual(["drop-reference", "short-problem", "drop-notes", "drop-problem-text"]);
    expect(stepsFor("ok", "stacked", false, true).map((s) => s.cls)).toEqual(["short-reference", "drop-reference", "short-problem", "drop-problem-text"]);
    expect(stepsFor("ok", "wide", false, true).map((s) => s.cls)).toEqual(["short-reference", "drop-reference", "short-problem", "drop-problem-text"]);
    // Never a step for the title or "Try again".
    for (const s of [...PROBLEM_DROPS, ...WIDE_PROBLEM_DROPS]) expect(s.label).not.toMatch(/title|Try again/i);
    // Without a problem, calm is unchanged, apart from slice 44's last step (issue 160: the hearing
    // line, scoped in CSS to under 360px at 175%+ and never while a problem shows).
    expect(stepsFor("ok", "phone", false, false).map((s) => s.cls)).toEqual(["drop-calm-line", "drop-reference", "drop-hearing-calm"]);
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
  await toProblem(page, stopReply, 5, "status-stop");
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-testid^="problem-"]')).toHaveCount(0);
  await expect(page.getByTestId("i-hung-up")).toBeVisible();
  await expect(page.getByTestId("false-alarm")).toBeVisible();
});

// Slice 41 step 2d (issue 149): the problem card is still not drawn during Be careful; the
// problem shows as the strip under the top bar instead, and the warning keeps its place.
test("a problem during Be careful: no problem card, the strip instead; the warning keeps its place", async ({ page }) => {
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
  await expect(page.locator('.problem-card[data-testid^="problem-"]')).toHaveCount(0);
  await expect(page.locator('[data-variant="strip"][data-testid="problem-d"]')).toBeVisible();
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
// Review of PR 138 (PM decision): at 360x700 and 200% the problem text now goes as a last step so
// "Try again" stays reachable; the matrix cells pass. Only "the card matches the board" is still
// expected to fail there (the board keeps the text); see "phone 360x700 at 200%" below.
const KNOWN_FAILURES: Record<string, string> = {};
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

// Review of PR 138 (PM decision): "Try again" is always fully on screen and reachable.
test.describe("phone 360x700 at 200%", () => {
  for (const contrast of ["normal", "high"] as const) {
    test(`Try again fully on screen, visible and clickable (${contrast} contrast)`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 700 });
      await seedSettings(page, { textStep: 4, contrast });
      await toProblem(page);
      const tryAgain = page.getByRole("button", { name: "Try again" });
      await expect(tryAgain).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await expect(tryAgain).toBeInViewport({ ratio: 1 });
      const box = (await tryAgain.boundingBox())!;
      expect(box.y + box.height, "inside the viewport").toBeLessThanOrEqual(700);
      // Not covered or clipped: the point at its centre is the button itself.
      const onTop = await tryAgain.evaluate((b) => {
        const r = b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
      expect(onTop, "nothing covers or clips Try again").toBe(true);
      await tryAgain.click({ trial: true });
      await expect(page.getByRole("heading", { level: 2 }).filter({ has: page.locator(".problem-icon") })).toBeVisible();
      await page.screenshot({ path: path.join(__dirname, "..", "proof", "listening-problem", `PhoneProblemXL-360x700-${contrast}-after.png`) });
    });

    test(`the card matches the board, text shown (${contrast} contrast)`, async ({ page }) => {
      test.fail(true, "360x700 at 200%: the app's 44px text (board 40px) leaves no room for the problem text; it gives way so Try again stays reachable; reported");
      await page.setViewportSize({ width: 360, height: 700 });
      await seedSettings(page, { textStep: 4, contrast });
      await toProblem(page);
      await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await expect(page.locator(".problem-text")).toBeVisible();
    });
  }
});
