import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 61 (issue 195): a superseded reconnect closes itself and sets nothing.
// The scripted session (?audioSource=script) stands in for the transcription session.
// window.__myCallHelperScriptConnect holds a connect (or makes it fail) until the test
// releases it; window.__myCallHelperScriptOpen counts the scripted sessions still open.
// No paid calls: the scripted source, a routed /api/check and the fixtures' fake summary.

type Held = { __connects: number; __release?: (ok: boolean) => void; __myCallHelperScriptOpen?: number };

/** From now on, the first connect waits for __release(ok); later connects go through at once. */
async function holdFirstConnect(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as Held & { __myCallHelperScriptConnect?: () => Promise<void> };
    w.__connects = 0;
    w.__myCallHelperScriptConnect = () => {
      w.__connects += 1;
      if (w.__connects > 1) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        w.__release = (ok) => (ok ? resolve() : reject(new Error("held connect failed")));
      });
    };
  });
}

const connects = (page: Page) => page.evaluate(() => (window as unknown as Held).__connects);
const openSessions = (page: Page) => page.evaluate(() => (window as unknown as Held).__myCallHelperScriptOpen ?? -1);
const release = (page: Page, ok: boolean) => page.evaluate((v) => (window as unknown as Held).__release!(v), ok);

async function scriptProblem(page: Page, kind: "c" | "d") {
  await page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem(k), kind);
}

/** d from the session, Try again hangs past the 25 s limit, then a second Try again connects. */
async function hungThenSecondTryAgain(page: Page) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await scriptProblem(page, "d");
  const tryAgain = page.getByTestId("problem-d").getByRole("button", { name: "Try again" });
  await expect(tryAgain).toBeEnabled();
  await holdFirstConnect(page);

  await tryAgain.click();
  await expect.poll(() => connects(page)).toBe(1);
  await expect(tryAgain).toBeDisabled();
  // The connect hangs: the 25 s limit gives the button back, the problem still up.
  await expect(tryAgain).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("problem-d")).toBeVisible();

  await tryAgain.click();
  await expect.poll(() => connects(page)).toBe(2);
  await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByTestId("listening-pill")).not.toHaveAttribute("data-problem");
  expect(await openSessions(page)).toBe(1);
}

async function expectWorkingSession(page: Page) {
  await page.waitForTimeout(1_000);
  expect(await openSessions(page), "exactly one open session").toBe(1);
  await expect(page.getByTestId("problem-d")).toHaveCount(0);
  await expect(page.getByTestId("problem-c")).toHaveCount(0);
  await expect(page.getByTestId("listening-pill")).not.toHaveAttribute("data-problem");
  // Every line is written once, and its note shows once.
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(500);
  const fullText = await page.getByTestId("full-text").evaluate((el) => el.textContent ?? "");
  expect(fullText.split(SAMPLE_LINES[0]).length - 1, "the line appears once").toBe(1);
  await expect(page.getByTestId("note")).toHaveCount(1);
}

test.describe("issue 195: a superseded reconnect", () => {
  test("1. a hung first connect succeeds late: it closes itself; one session, no problem, notes once", async ({ page }) => {
    test.setTimeout(90_000);
    await hungThenSecondTryAgain(page);
    await release(page, true);
    await expectWorkingSession(page);
  });

  test("2. a hung first connect fails late: no problem on screen, the pill has no data-problem", async ({ page }) => {
    test.setTimeout(90_000);
    await hungThenSecondTryAgain(page);
    await release(page, false);
    await expectWorkingSession(page);
  });

  test("3. I hung up during a pending connect: the summary runs and the late session is closed", async ({ page }) => {
    test.setTimeout(90_000);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });

    // A reload resumes the call; its connect is held, and STOP comes back from the saved text.
    await page.addInitScript(() => {
      const w = window as unknown as Held & { __myCallHelperScriptConnect?: () => Promise<void> };
      w.__connects = 0;
      w.__myCallHelperScriptConnect = () => {
        w.__connects += 1;
        return new Promise<void>((resolve, reject) => {
          w.__release = (ok) => (ok ? resolve() : reject(new Error("held connect failed")));
        });
      };
    });
    await page.reload();
    await expect.poll(() => connects(page), { timeout: 15_000 }).toBe(1);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("i-hung-up").click();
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

    const pressedAt = Date.now();
    await page.getByTestId("problem-d").getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => sent.length, { timeout: 1_000 }).toBe(3);
    expect(sent[2] - pressedAt, "a new check within 1 s of the press").toBeLessThan(1_000);
    // The new check answers: d clears.
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });

    await (held as Route | null)?.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) }).catch(() => {});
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
    const tryAgain = page.getByTestId("problem-c").getByRole("button", { name: "Try again" });
    await expect(tryAgain).toBeEnabled();
    await holdFirstConnect(page);

    await tryAgain.click();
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
    await expect(page.getByTestId("listening-pill")).not.toHaveAttribute("data-problem");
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
    const tryAgain = page.getByTestId("problem-d").getByRole("button", { name: "Try again" });
    await expect(tryAgain).toBeEnabled();

    await tryAgain.click();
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
