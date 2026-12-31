import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, proofPath, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW, FAKE_UI_DENY, noPaidCalls } from "./no-paid-calls";

// Slice 07 wave A, offline half (no paid API; see no-paid-calls.ts). Real
// OpenAI flows are in measure/listening.measure.ts. Playwright allows launch
// options only per file, so each media condition has its own file.

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_ALLOW] } });

// These tests deliberately make our secret route return 502 (to reach §4.8 d).
// The browser logs that failed request as a console error; it is the point.
test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 502/] });


test("§4.3 copy; the service failing to start -> the connecting failed card, nothing claims to listen", async ({ page }) => {
  await noPaidCalls(page, "fail");
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Let me hear the call");
  await expect(
    page.getByText(/browser will ask to use the microphone/),
  ).toBeVisible();
  // PR #352 (board Missing-C frame 10), then #406: the Block help has two layout copies; only one is exposed.
  await expect(page.locator("main").getByRole("button")).toHaveText(["Allow the microphone", "Not now"]);
  await page.screenshot({ path: proofPath("allow-microphone.png"), fullPage: true });

  await page.getByRole("button", { name: "Allow the microphone" }).click();
  await expect(page).toHaveURL(/\/listening$/);
  // Designer connecting state (4:02Z): a failed start shows its own problem card, with Try again
  // and Go back; no timer, pill or Stop, and nothing claims to hear the call.
  const failed = page.getByTestId("listen-connect-failed");
  await expect(failed).toBeVisible();
  await expect(failed.getByRole("heading")).toHaveText("I can't start listening right now");
  await expect(failed).toContainText("Something went wrong on our side. Please try again in a few minutes. If you're on a call now and something feels wrong, please hang up and call back on a number you trust.");
  // PR #349 (frame 12): the actions sit below the white problem card.
  await expect(failed.getByRole("button")).toHaveCount(0);
  const actions = page.getByTestId("listen-bar");
  await expect(actions.getByTestId("connect-try-again")).toBeVisible();
  await expect(actions.getByTestId("connect-go-back")).toHaveCount(0);
  await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);
  await expect(page.getByTestId("listening-pill")).toHaveCount(0);
  await expect(page.getByTestId("stop-listening")).toHaveCount(0);
  await expect(page.getByTestId("listen-bar")).toBeVisible();
  await expect(page.getByTestId("listening-status")).toHaveText("Not listening");
  await expect(page.getByTestId("connect-close")).toBeVisible();
  await expect(page.getByTestId("cancel-connecting")).toHaveCount(0);
  await expect(page.getByText("I can hear the call")).toHaveCount(0);
  await page.screenshot({ path: proofPath("problem-d-while-listening.png"), fullPage: true });
});

test("'Stop listening' -> 'Saving…' -> summary flow (slice 08)", async ({ page }) => {
  // The scripted source connects at once (no paid call); the call record can hold saved text.
  await noPaidCalls(page, "fail");
  await page.route("**/api/summary", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        title: "Saved call",
        about: ["Test call"],
        verdict: "ok",
        reasons: [],
        todo: [],
      }),
    });
  });
  await page.goto(`${APP}listening?audioSource=script`);
  await expect(page.getByTestId("listening-pill")).toBeVisible();
  await page.evaluate(async () => {
    const id = sessionStorage.getItem("mch.activeCall");
    if (!id) return;
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.appendFullText(id, "Caller: Hi, this is a saved line for the summary test.");
  });
  await page.getByTestId("stop-listening").click();
  await expect(page).toHaveURL(/\/call\?id=call-/);
  await expect(page.getByTestId("call-title")).toHaveText("Saved call", { timeout: 15_000 });
  await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
  const id = new URL(page.url()).searchParams.get("id")!;
  const call = await page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return db.getCall(callId);
  }, id);
  expect(call).toMatchObject({ id, verdict: "ok", falseAlarm: false, title: "Saved call", hungUp: false });
  expect(call.length).toBeGreaterThanOrEqual(0);
  expect(call.endingHeardWords).toBe(false);
  expect(call.endingPending).toBe(false);
  expect(Object.keys(call).sort()).toEqual(
    // Issue 148 (slice 42): lastActiveAt, the resume cut-off. Slice 49: lang, the call's language.
    ["about", "demo", "endingHeardWords", "endingPending", "falseAlarm", "fullText", "hungUp", "id", "lang", "lastActiveAt", "length", "notes", "reasons", "segments", "startTime", "summaryFailed", "title", "todoStates", "verdict"].sort(),
  );
  // Issue #281: the transcript also persists each completed turn as a segment.
  expect(call.segments).toEqual([{ at: 0, text: "Caller: Hi, this is a saved line for the summary test." }]);
});

// The listening top bar fits: the pill, "Stop listening" and the readability
// controls, at 100/200% and contrast off/on, on the phone and the iPad.
for (const surface of [
  { name: "360x780", width: 360, height: 780 },
  { name: "1180x820", width: 1180, height: 820 },
]) {
  for (const step of [0, 4]) {
    for (const contrast of ["normal", "high"] as const) {
      const label = `${surface.name}-${step === 0 ? 100 : 200}-${contrast}`;
      test(`listening top bar fits: ${label}`, async ({ page }) => {
        await noPaidCalls(page, "fail");
        await page.setViewportSize({ width: surface.width, height: surface.height });
        await page.addInitScript(
          ({ s, c }) => {
            try {
              localStorage.setItem("mch.settings", JSON.stringify({ textStep: s, contrast: c }));
            } catch {
              // about:blank
            }
          },
          { s: step, c: contrast },
        );
        // The scripted source connects at once, so the listening shell (bottom bar pill/Stop
        // on tall screens, top bar controls) is up without a paid call.
        await page.goto(`${APP}listening?audioSource=script`);
        await expect(page.getByTestId("listening-pill")).toBeVisible();
        const m = await page.evaluate(() => {
          const bar = document.querySelector('[data-testid="top-bar"]') as HTMLElement;
          const r = bar.getBoundingClientRect();
          const controls = Array.from(bar.querySelectorAll("button, [role=timer]"))
            .filter((el) => el.getClientRects().length)
            .map((el) => {
              const b = el.getBoundingClientRect();
              return { name: (el as HTMLElement).innerText.trim() || el.getAttribute("aria-label"), l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height, tag: el.tagName };
            });
          const left = bar.querySelector<HTMLElement>('[role="timer"]')!;
          return { h: r.height, scroll: bar.scrollWidth, client: bar.clientWidth, leftScroll: left.scrollWidth, leftClient: left.clientWidth, controls, vw: innerWidth };
        });
        expect(m.h).toBeGreaterThanOrEqual(72);
        expect(m.scroll).toBeLessThanOrEqual(m.client + 1);
        expect(m.leftScroll, "pill not clipped").toBeLessThanOrEqual(m.leftClient + 1);
        for (const c of m.controls) {
          if (c.tag === "BUTTON") {
            expect.soft(c.w, `${c.name} width`).toBeGreaterThanOrEqual(44);
            expect.soft(c.h, `${c.name} height`).toBeGreaterThanOrEqual(44);
          }
          expect.soft(c.r, `${c.name} inside the screen`).toBeLessThanOrEqual(m.vw + 0.5);
        }
        for (let i = 0; i < m.controls.length; i += 1) {
          for (let j = i + 1; j < m.controls.length; j += 1) {
            const a = m.controls[i];
            const b = m.controls[j];
            const overlap = a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
            expect.soft(overlap, `${a.name} overlaps ${b.name}`).toBe(false);
          }
        }
        expect.soft(await midWordBreaks(page)).toEqual([]);
        await page.screenshot({ path: proofPath(`listening-bar-${label}.png`) });
      });
    }
  }
}
