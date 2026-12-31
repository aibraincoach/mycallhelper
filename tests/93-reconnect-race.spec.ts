import { settledCallPress } from "./listening-script";
import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 61 (issue 195): a superseded reconnect closes itself and sets nothing.
// The scripted session (?audioSource=script) stands in for the transcription session.
// window.__myCallHelperScriptConnect holds a connect (or makes it fail) until the test
// releases it; window.__myCallHelperScriptOpen counts the scripted sessions still open.
// No paid calls: the scripted source, a routed /api/check and the fixtures' fake summary.

type Held = { __connects: number; __release?: Array<(ok: boolean) => void>; __myCallHelperScriptOpen?: number };

/** Every connect waits for its own __release[i](ok) (i counts from 0). Runs in the page. */
function holdEveryConnect() {
  const w = window as unknown as Held & { __myCallHelperScriptConnect?: () => Promise<void> };
  w.__connects = 0;
  w.__release = [];
  w.__myCallHelperScriptConnect = () => {
    w.__connects += 1;
    return new Promise<void>((resolve, reject) => {
      w.__release!.push((ok) => (ok ? resolve() : reject(new Error("held connect failed"))));
    });
  };
}
const holdConnects = (page: Page) => page.evaluate(holdEveryConnect);

const connects = (page: Page) => page.evaluate(() => (window as unknown as Held).__connects);
const openSessions = (page: Page) => page.evaluate(() => (window as unknown as Held).__myCallHelperScriptOpen ?? -1);
const release = (page: Page, ok: boolean, i = 0) =>
  page.evaluate(([v, n]) => (window as unknown as Held).__release![n](v), [ok, i] as const);

/** Issue 205: readwrite saves commit, but their "complete" waits for __releaseSave() (as in tests/87). */
async function holdSaves(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __releaseSave?: () => void };
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    w.__releaseSave = open;
    const desc = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true,
      get() {
        return desc.get!.call(this);
      },
      set(fn: ((this: IDBTransaction, ev: Event) => unknown) | null) {
        if (fn && (this as IDBTransaction).mode === "readwrite") {
          desc.set!.call(this, function (this: IDBTransaction, ev: Event) {
            void gate.then(() => fn.call(this, ev));
          });
        } else desc.set!.call(this, fn);
      },
    });
  });
}
const releaseSaves = (page: Page) => page.evaluate(() => (window as unknown as { __releaseSave: () => void }).__releaseSave());

/** Issue 205: nothing on the screen says there is a problem (no card, the pill has no data-problem). */
async function expectNoProblemShown(page: Page) {
  await expect(page.getByTestId("problem-d")).toHaveCount(0);
  await expect(page.getByTestId("problem-c")).toHaveCount(0);
  await expect(page.getByTestId("top-bar-brand")).toBeVisible();
  await expect(page.getByTestId("listening-pill")).toHaveCount(0);
  await expect(page.getByTestId("listening-timer")).toHaveCount(0);
}

async function scriptProblem(page: Page, kind: "c" | "d") {
  await page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem(k), kind);
}

/** d from the session, Try again hangs past the 25 s limit, then a second Try again; both connects stay held. */
async function hungThenSecondTryAgain(page: Page) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await scriptProblem(page, "d");
  const tryAgain = page.getByTestId("listening-try-again");
  await expect(tryAgain).toBeEnabled();
  await holdConnects(page);

  await settledCallPress(tryAgain);
  await expect.poll(() => connects(page)).toBe(1);
  await expect(tryAgain).toBeDisabled();
  // The connect hangs: the 25 s limit gives the button back, the problem still up.
  await expect(tryAgain).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("problem-d")).toBeVisible();

  await settledCallPress(tryAgain);
  await expect.poll(() => connects(page)).toBe(2);
  await expect(tryAgain).toBeDisabled();
  return tryAgain;
}

/** Issue 205: connect 1 has landed while connect 2 is still pending: 1 closed itself, 2's Try again goes on. */
async function expectFirstClosedSecondPending(page: Page, tryAgain: ReturnType<Page["getByRole"]>) {
  await page.waitForTimeout(1_000);
  expect(await openSessions(page), "the late first session closed itself").toBe(0);
  // A superseded attempt doesn't end the current Try again: the button stays busy, d stays up.
  await expect(tryAgain).toBeDisabled();
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", "d");
}

/** The call reaches STOP, then a reload resumes it with its connect held (STOP comes back from the saved text). */
async function stopThenReloadWithHeldConnect(page: Page) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.addInitScript(holdEveryConnect);
  await page.reload();
  await expect.poll(() => connects(page), { timeout: 15_000 }).toBe(1);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
}

async function expectWorkingSession(page: Page) {
  await page.waitForTimeout(1_000);
  expect(await openSessions(page), "exactly one open session").toBe(1);
  await expect(page.getByTestId("problem-d")).toHaveCount(0);
  await expect(page.getByTestId("problem-c")).toHaveCount(0);
  await expect(page.getByTestId("listening-pill")).toBeVisible();
  await expect(page.locator('[data-testid="listening-pill"][data-problem]')).toHaveCount(0);
  // Every line is written once, and its note shows once.
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(500);
  const fullText = await page.getByTestId("full-text").evaluate((el) => el.textContent ?? "");
  expect(fullText.split(SAMPLE_LINES[0]).length - 1, "the line appears once").toBe(1);
  await expect(page.getByTestId("note")).toHaveCount(1);
}

test.describe("issue 195: a superseded reconnect", () => {
  test("1. a hung first connect succeeds late while the second is held: it closes itself; then one session, no problem, notes once", async ({ page }) => {
    test.setTimeout(90_000);
    const tryAgain = await hungThenSecondTryAgain(page);
    await release(page, true, 0);
    await expectFirstClosedSecondPending(page, tryAgain);
    await release(page, true, 1);
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
    await expectWorkingSession(page);
  });

  test("2. a hung first connect fails late while the second is held: the second Try again goes on; then no problem", async ({ page }) => {
    test.setTimeout(90_000);
    const tryAgain = await hungThenSecondTryAgain(page);
    await release(page, false, 0);
    await expectFirstClosedSecondPending(page, tryAgain);
    await release(page, true, 1);
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
    await expectWorkingSession(page);
  });

  test("3. I hung up during a pending connect: the summary runs and the late session is closed", async ({ page }) => {
    test.setTimeout(90_000);
    await stopThenReloadWithHeldConnect(page);

    await settledCallPress(page.getByTestId("i-hung-up"));
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 15_000 });
    await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });

    await release(page, true);
    await expect.poll(() => openSessions(page), { message: "the late session closed itself" }).toBe(0);
    expect(await connects(page)).toBe(1);
  });
});

test.describe("issue 195: Try again past a hung check", () => {
  test.use({ allowedConsoleErrors: [/500|Internal Server Error/] });

  test("4. one check hangs, the next fails (d): Try again sends a new check within 1 s", async ({ page }) => {
    test.setTimeout(60_000);
    await routeChecks(page, sampleReply);
    const sent: number[] = [];
    let held: Route | null = null;
    await page.route("**/api/check", async (route) => {
      sent.push(Date.now());
      if (sent.length === 1) {
        held = route; // hangs until the end of the test
        return;
      }
      if (sent.length === 2) {
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false }) });
        return;
      }
      await route.fallback();
    });
    await openScripted(page, { helper: SARAH });

    await say(page, SAMPLE_LINES[0]);
    await expect.poll(() => sent.length).toBe(1);
    // A completed line past the 4 s supersede time sends a second check; it fails: d.
    await page.waitForTimeout(4_300);
    await say(page, "Can you hear me all right?");
    await expect.poll(() => sent.length).toBe(2);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 10_000 });

    const retry = page.getByTestId("listening-try-again");
    // Measure the actual click, after settledCallPress has waited for layout and the press guard.
    await retry.evaluate(button => button.addEventListener("click", () => {
      document.documentElement.setAttribute("data-test-click-at", String(Date.now()));
    }, { capture: true, once: true }));
    await settledCallPress(retry);
    await expect.poll(() => sent.length, { timeout: 1_000 }).toBe(3);
    const pressedAt = Number(await page.locator("html").getAttribute("data-test-click-at"));
    expect(pressedAt).toBeGreaterThan(0);
    expect(sent[2] - pressedAt, "a new check within 1 s of the press").toBeGreaterThanOrEqual(0);
    expect(sent[2] - pressedAt, "a new check within 1 s of the press").toBeLessThan(1_000);
    // The new check answers: d clears.
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });

    await (held as Route | null)?.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) }).catch(() => {});
  });

  test("5. Try again with two checks out keeps the 4 s supersede: a new line sends once one answers", async ({ page }) => {
    // Issue 205: resume() kept lastSentAt while checks were in flight, so new lines still supersede.
    test.setTimeout(60_000);
    await routeChecks(page, sampleReply);
    const sent: number[] = [];
    const held: Route[] = [];
    await page.route("**/api/check", async (route) => {
      sent.push(Date.now());
      if (sent.length === 1 || sent.length === 3) {
        held.push(route); // check 1 hangs to the end; check 3 answers when the test says
        return;
      }
      if (sent.length === 2) {
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false }) });
        return;
      }
      await route.fallback();
    });
    await openScripted(page, { helper: SARAH });

    await say(page, SAMPLE_LINES[0]);
    await expect.poll(() => sent.length).toBe(1);
    await page.waitForTimeout(4_300);
    await say(page, "Can you hear me all right?");
    await expect.poll(() => sent.length).toBe(2);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 10_000 });
    // Past the supersede time again, a completed line sends check 3: two checks out.
    await page.waitForTimeout(4_300);
    await say(page, "Are you still there?");
    await expect.poll(() => sent.length).toBe(3);

    // Try again with two checks already out: nothing more can go; the retry waits for an answer.
    await settledCallPress(page.getByTestId("listening-try-again"));
    await page.waitForTimeout(500);
    expect(sent.length).toBe(3);
    // Check 3 answers: d clears, one check (the hung one) still out.
    await held[1].fallback();
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });

    // A completed line more than 4 s after check 3 supersedes the hung check at once.
    const wait = sent[2] + 4_300 - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    const saidAt = Date.now();
    await say(page, SAMPLE_LINES[1]);
    await expect.poll(() => sent.length, { timeout: 1_500 }).toBe(4);
    expect(sent[3] - saidAt, "the new line's check went at once").toBeLessThan(1_500);

    await held[0].fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) }).catch(() => {});
  });
});

test.describe("issue 205: no problem shows while a hang-up saves", () => {
  test("6. the session drops (d) while the hang-up saves: no card, no problem on the pill; the summary opens", async ({ page }) => {
    test.setTimeout(60_000);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });

    await holdSaves(page);
    await settledCallPress(page.getByTestId("i-hung-up"));
    // V4-5 (PR #348): the after-call card replaces the hang-up control at
    // once, while the save proceeds in parallel. Navigation still waits for it.
    await expect(page.getByTestId("i-hung-up")).toHaveCount(0);
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page.getByTestId("listening-timer")).toHaveCount(0);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
    await expect(page.getByTestId("top-bar").getByRole("timer")).toHaveCount(0);
    await expect(page).toHaveURL(/\/listening/);
    expect(await page.evaluate(()=>!!(window as any).__myCallHelperScript)).toBe(false);
    await page.waitForTimeout(1_000);
    await expectNoProblemShown(page);
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page).toHaveURL(/\/listening/);

    await releaseSaves(page);
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 15_000 });
    await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
  });

  test("7. a pending connect fails while the hang-up saves: no card, no problem on the pill; the summary opens", async ({ page }) => {
    test.setTimeout(90_000);
    await stopThenReloadWithHeldConnect(page);

    await holdSaves(page);
    await settledCallPress(page.getByTestId("i-hung-up"));
    // V4-5 (PR #348): the after-call card replaces the hang-up control at
    // once, while the save proceeds in parallel. Navigation still waits for it.
    await expect(page.getByTestId("i-hung-up")).toHaveCount(0);
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page.getByTestId("listening-timer")).toHaveCount(0);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
    await expect(page.getByTestId("top-bar").getByRole("timer")).toHaveCount(0);
    await expect(page).toHaveURL(/\/listening/);
    await release(page, false);
    await page.waitForTimeout(1_000);
    await expectNoProblemShown(page);
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page).toHaveURL(/\/listening/);

    await releaseSaves(page);
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 15_000 });
    await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
  });
});

// Slice 48 (issue 144, review on PR 206): the session's "connection is back" (onRecovered) is
// a real success only for a Try again on the session's own c, and only from the current session.
type Bridge = {
  __myCallHelperScript: { problem(k: "c" | "d"): void; recovered(): void };
  __myCallHelperScriptStale: { recovered(): void };
};

test.describe("issue 144: a recovery ends only the current session's own c retry", () => {
  test("5. a superseded session's late recovery clears nothing: c stays up and its Try again stays busy", async ({ page }) => {
    test.setTimeout(60_000);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await scriptProblem(page, "c");
    const tryAgain = page.getByTestId("listening-try-again");
    await expect(tryAgain).toBeEnabled();
    await holdConnects(page);

    await settledCallPress(tryAgain);
    await expect.poll(() => connects(page)).toBe(1);
    await expect(tryAgain).toBeDisabled();
    // The old session (closed by the reconnect) reports the connection back, late.
    await page.evaluate(() => (window as unknown as Bridge).__myCallHelperScriptStale.recovered());
    await page.waitForTimeout(500);
    await expect(page.getByTestId("problem-c")).toBeVisible();
    await expect(tryAgain).toBeDisabled();
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", "c");

    // The real success: the current attempt opens.
    await release(page, true);
    await expect(page.getByTestId("problem-c")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("listening-pill")).toBeVisible();
  await expect(page.locator('[data-testid="listening-pill"][data-problem]')).toHaveCount(0);
  });
});

test.describe("issue 144: a recovery never ends a check's d retry", () => {
  test.use({ allowedConsoleErrors: [/500|Internal Server Error/] });

  test("6. d's Try again is running and the session's c recovers: d stays up, the button stays busy until the check answers", async ({ page }) => {
    test.setTimeout(60_000);
    await routeChecks(page, sampleReply);
    let sent = 0;
    let held: Route | null = null;
    await page.route("**/api/check", async (route) => {
      sent += 1;
      if (sent === 1) {
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false }) });
        return;
      }
      if (sent === 2) {
        held = route; // the retry's check: answered below
        return;
      }
      await route.fallback();
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 10_000 });
    const tryAgain = page.getByTestId("listening-try-again");
    await expect(tryAgain).toBeEnabled();

    await settledCallPress(tryAgain);
    await expect.poll(() => sent).toBe(2);
    await expect(tryAgain).toBeDisabled();
    // The current session says its connection is back: not this retry's success.
    await page.evaluate(() => (window as unknown as Bridge).__myCallHelperScript.recovered());
    await page.waitForTimeout(500);
    await expect(page.getByTestId("problem-d")).toBeVisible();
    await expect(tryAgain).toBeDisabled();
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", "d");

    // The check answers: d clears.
    await route2(held).fallback();
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
  });
});

function route2(route: Route | null): Route {
  if (!route) throw new Error("the retry's check was not held");
  return route;
}
