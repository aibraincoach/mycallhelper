import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW } from "./no-paid-calls";

// Slice 51, issue 166: opening /listening cold (a bookmark, a restored tab, Back,
// an idle tab) never starts the microphone. Only a press (Start listening,
// Continue, Try again) or a reload of a call that is still live opens it.
//
// getUserMedia is counted per tab in sessionStorage ("gum"), so the count
// survives reloads. No paid calls: the secret and the WebRTC connection are faked in the
// browser, so a real-mic call reaches the live listening screen (the connecting state
// replaced the old problem-d start failure; the connected screen is what these gating
// tests need for Stop, notes kept and reload-resume).

test.use({
  launchOptions: { args: [FAKE_DEVICE, FAKE_UI_ALLOW, "--autoplay-policy=no-user-gesture-required"] },
});

/** A keyless fake connection: the secret route answers, the SDP exchange succeeds, the data channel opens. */
async function setUp(page: Page, _secret: "fail" | "fake" = "fail"): Promise<void> {
  await page.context().grantPermissions(["microphone"]);
  await page.route("https://api.openai.com/**", (r) => r.abort());
  await page.route("https://api.fireworks.ai/**", (r) => r.abort());
  await page.route("**/api/transcription/secret", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "test-secret" }) }),
  );
  await page.route("https://api.openai.com/v1/realtime/calls", (r) =>
    r.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" }),
  );
  await page.route("**/api/check", (r) => r.abort());
  await page.addInitScript(() => {
    class FakeDataChannel {
      readyState = "connecting";
      onopen: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      send() {}
      close() {
        this.readyState = "closed";
      }
    }
    class FakePeerConnection {
      connectionState = "new";
      closed = false;
      dc = new FakeDataChannel();
      onconnectionstatechange: (() => void) | null = null;
      addTrack() {
        return { replaceTrack: async () => {} };
      }
      createDataChannel() {
        return this.dc;
      }
      async createOffer() {
        return { type: "offer", sdp: "v=0 fake-offer" };
      }
      async setLocalDescription() {}
      async setRemoteDescription() {
        setTimeout(() => {
          this.connectionState = "connected";
          this.onconnectionstatechange?.();
          this.dc.readyState = "open";
          this.dc.onopen?.();
        }, 0);
      }
      close() {
        this.closed = true;
        this.connectionState = "closed";
        this.dc.readyState = "closed";
      }
    }
    (window as unknown as { RTCPeerConnection: unknown }).RTCPeerConnection = FakePeerConnection;
  });
  await page.route("**/api/summary", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, title: "Saved call", about: ["Test call"], verdict: "ok", reasons: [], todo: [] }),
    }),
  );
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (!md) return;
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = (c?: MediaStreamConstraints) => {
      sessionStorage.setItem("gum", String(Number(sessionStorage.getItem("gum") ?? "0") + 1));
      // F3 test: "gumDeny" makes the mic blocked again (after 1 s, so the busy state shows).
      if (sessionStorage.getItem("gumDeny") === "1") {
        return new Promise((_, reject) => setTimeout(() => reject(new DOMException("blocked", "NotAllowedError")), 1_000));
      }
      // "gumSlow": the mic takes 2 s to open, so the test can leave before it does.
      const wait = sessionStorage.getItem("gumSlow") === "1" ? 2_000 : 0;
      return new Promise<void>((r) => setTimeout(r, wait))
        .then(() => orig(c))
        .then((stream) => {
          const w = window as unknown as { streams?: MediaStream[] };
          (w.streams ??= []).push(stream);
          return stream;
        });
    };
  });
}

const gum = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem("gum") ?? "0"));
/** Microphone tracks this page opened that are still live. */
const liveTracks = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { streams?: MediaStream[] }).streams ?? [])
      .flatMap((st) => st.getTracks())
      .filter((t) => t.readyState === "live").length,
  );
const activeId = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
const token = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.startIntent"));

/** Every URL this page lands on, to prove "One more step" was or was not shown. */
function urlsSeen(page: Page): string[] {
  const seen: string[] = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) seen.push(f.url());
  });
  return seen;
}

/**
 * Issue 197: records every appearance of the listening UI ("I can hear the call", the hearing
 * line, the listening pill, the listening screen) from the start of each document, with a
 * MutationObserver installed before navigation. Every added node is seen, even one removed
 * before the next frame, so a sub-50 ms flash is caught. The record is kept in
 * sessionStorage so it survives navigations; read it with listeningUiSeen().
 */
async function watchListeningUi(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const KEY = "listeningUiSeen";
    const RUNS = "listeningUiBatches";
    if (sessionStorage.getItem(KEY) === null) sessionStorage.setItem(KEY, "[]");
    const SELECTORS = ['[data-testid="hearing-line"]', '[data-testid="listening-pill"]', '[data-testid="listening"]'];
    const seen = (what: string) => {
      const list = JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as string[];
      list.push(`${what} @ ${location.pathname}`);
      sessionStorage.setItem(KEY, JSON.stringify(list));
    };
    const look = (node: Node) => {
      // Text the page shows (a script's source, such as a framework payload, is not shown).
      const host = node instanceof Element ? node : node.parentElement;
      const shown = !host || !host.closest("script, style, noscript, template");
      if (shown && (node.textContent ?? "").includes("I can hear the call")) seen("I can hear the call");
      if (!(node instanceof Element)) return;
      for (const sel of SELECTORS) if (node.matches(sel) || node.querySelector(sel)) seen(sel);
    };
    new MutationObserver((records) => {
      sessionStorage.setItem(RUNS, String(Number(sessionStorage.getItem(RUNS) ?? "0") + 1));
      for (const r of records) {
        if (r.type === "characterData") look(r.target);
        for (const n of r.addedNodes) look(n);
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
}

/** What watchListeningUi recorded, and how many mutation batches it looked at. */
const listeningUiSeen = (page: Page) =>
  page.evaluate(() => ({
    seen: JSON.parse(sessionStorage.getItem("listeningUiSeen") ?? "[]") as string[],
    batches: Number(sessionStorage.getItem("listeningUiBatches") ?? "0"),
  }));

/** On /listening with the microphone opened and the fake session connected (live screen). */
async function expectListening(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/listening$/);
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("listen-connect-failed")).toHaveCount(0);
  await expect(page.getByTestId("problem-d")).toHaveCount(0);
}

async function expectGated(page: Page): Promise<void> {
  // The first visit compiles "One more step" in the dev server: allow for it.
  await expect(page).toHaveURL(/\/allow-microphone$/, { timeout: 30_000 });
  await expect(page.getByTestId("allow-microphone-screen")).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(await gum(page), "getUserMedia calls before any press").toBe(0);
}

async function startFromMyCalls(page: Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByRole("button", { name: "Start listening" }).click();
  await expectListening(page);
}

test("cold /listening (new tab, bookmark): One more step, 0 getUserMedia; Continue then opens the mic", async ({ page }) => {
  await setUp(page);
  await page.goto(`${APP}listening`);
  await expectGated(page);
  expect(await activeId(page), "no call record is made").toBeNull();
  await page.getByRole("button", { name: "Allow the microphone" }).click();
  await expectListening(page);
  expect(await gum(page)).toBeGreaterThanOrEqual(1);
  expect(await token(page), "the press is spent once the mic opens").toBeNull();
});

test("My calls Start listening (permission granted): straight to /listening, no One more step", async ({ page }) => {
  await setUp(page);
  const seen = urlsSeen(page);
  await startFromMyCalls(page);
  expect(await gum(page)).toBeGreaterThanOrEqual(1);
  expect(seen.some((u) => u.includes("/allow-microphone"))).toBe(false);
  expect(await token(page)).toBeNull();
});

test("Problem screen Try again opens the mic; the problem screen itself opens nothing", async ({ page }) => {
  await setUp(page);
  await page.goto(`${APP}problem?kind=b`);
  await expect(page.getByTestId("problem-page")).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(await gum(page)).toBe(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expectListening(page);
  // One probe by Try again, then the listening screen's own open.
  expect(await gum(page)).toBeGreaterThanOrEqual(2);
  expect(await token(page)).toBeNull();
});

test("one-shot: after the call ends, Back to /listening is gated with 0 new getUserMedia", async ({ page }) => {
  await setUp(page);
  await startFromMyCalls(page);
  await page.getByTestId("stop-listening").click();
  await expect(page).toHaveURL(/\/call\?id=call-/);
  await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
  const before = await gum(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await expect(page.getByTestId("allow-microphone-screen")).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(await gum(page), "no getUserMedia after Back").toBe(before);
});

test("one-shot: a second visit to /listening in the same tab, call ended, no fresh press: gated", async ({ page }) => {
  await setUp(page);
  await startFromMyCalls(page);
  await page.getByTestId("stop-listening").click();
  await expect(page).toHaveURL(/\/call\?id=call-/);
  await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
  const before = await gum(page);
  await page.goto(`${APP}listening`);
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await page.waitForTimeout(2_000);
  expect(await gum(page)).toBe(before);
});

test("stale press (2 minutes old, an idle tab): gated, 0 getUserMedia", async ({ page }) => {
  await setUp(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now() - 2 * 60 * 1000)));
  await page.goto(`${APP}listening`);
  await expectGated(page);
  expect(await token(page), "the stale token is cleared").toBeNull();
});

/**
 * Issue 190: stores a call the way the listening screen does (startTime and lastActiveAt,
 * the active-call key in sessionStorage), then truly reloads /listening, so the gate
 * takes its "reload of a live call?" branch and reads the record (hasResumableCall).
 */
async function reloadListeningWithCall(page: Page, id: string, lastActiveMsAgo: number): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(
    async ({ id, ago }) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      const at = new Date(Date.now() - ago).toISOString();
      await db.putCall({
        // No text: a resumed call with text would start the check, which this file aborts.
        id, startTime: at, lastActiveAt: at, length: 0, title: "", about: [], notes: [],
        fullText: "", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false,
      });
      sessionStorage.setItem("mch.activeCall", id);
    },
    { id, ago: lastActiveMsAgo },
  );
  // A real reload whose URL is /listening (the navigation entry says "reload"), with no press.
  // Issue 197: Playwright's own reload, so the helper waits for the reload's navigation.
  await page.evaluate((url) => history.replaceState(null, "", url), `${APP}listening`);
  await page.reload();
}

/** The page's own navigation entry: a reload of /listening (so the gate read the call). */
const loadedByReloadOfListening = (page: Page) =>
  page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return nav?.type === "reload" && new URL(nav.name).pathname.endsWith("/listening");
  });

test("idle call (issue 148: active 3 days ago, tab left open), reloaded: gated, 0 getUserMedia, record kept", async ({ page }) => {
  await setUp(page);
  const oldId = "call-3-days-old";
  await reloadListeningWithCall(page, oldId, 3 * 24 * 60 * 60 * 1000);
  await expectGated(page);
  expect(await loadedByReloadOfListening(page), "the gate saw a reload, so it read the call").toBe(true);
  const kept = await page.evaluate(async (id) => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<unknown> } }).__myCallHelperDb;
    return !!(await db.getCall(id));
  }, oldId);
  expect(kept, "the gate creates and deletes nothing").toBe(true);
  expect(await activeId(page), "the active call is left as it was").toBe(oldId);
});

test("issue 190 control: the same reload with a call active a minute ago resumes it, no One more step", async ({ page }) => {
  await setUp(page);
  const id = "call-a-minute-old";
  const seen = urlsSeen(page);
  await reloadListeningWithCall(page, id, 60 * 1000);
  await expectListening(page);
  expect(await activeId(page), "the same call").toBe(id);
  expect(await gum(page)).toBeGreaterThanOrEqual(1);
  expect(seen.some((u) => u.includes("/allow-microphone"))).toBe(false);
});

test("another tab: a live call in one tab does not let a cold /listening in a new tab open the mic", async ({ page, context }) => {
  await setUp(page);
  await startFromMyCalls(page);
  const other = await context.newPage();
  await setUp(other);
  await other.goto(`${APP}listening`);
  await expectGated(other);
});

test("reload during a live call (N8 resume): same call, notes kept, mic reopened, no One more step", async ({ page }) => {
  await setUp(page);
  await startFromMyCalls(page);
  const id = await activeId(page);
  expect(id).toBeTruthy();
  await page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { appendNote(id: string, n: string): Promise<void> } }).__myCallHelperDb;
    await db.appendNote(callId!, "Says he is from the bank.");
  }, id);
  const before = await gum(page);
  const seen = urlsSeen(page);
  await page.reload();
  await expectListening(page);
  expect(await activeId(page), "the same call").toBe(id);
  await expect(page.getByTestId("note")).toHaveCount(1);
  expect(await gum(page), "the mic reopened").toBeGreaterThan(before);
  expect(seen.some((u) => u.includes("/allow-microphone"))).toBe(false);
});

test("the sample call still opens from /demo, and never the microphone", async ({ page }) => {
  // The sample plays through the real transcription path, so it gets the fake secret: with
  // the 502 its session raises d, and a problem replaces the sample look.
  await setUp(page, "fake");
  const checks: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/check")) checks.push(r.url());
  });
  await page.goto(`${APP}demo`);
  const pill = page.getByTestId("listening-pill");
  await expect(pill).toHaveAttribute("data-sample-demo", "true", { timeout: 30_000 });
  expect(page.url()).toContain("demoSample=1");
  await page.waitForTimeout(2_000);
  await expect(pill, "still the sample look, no problem").toHaveAttribute("data-sample-demo", "true");
  await expect(pill).not.toHaveAttribute("data-problem", /./);
  expect(await gum(page)).toBe(0);
  expect(checks, "no words heard, so no check is sent").toEqual([]);
});

test("F3: Try again on the problem screen, still blocked: busy, then the same problem announced once and focus on its title", async ({ page }) => {
  await setUp(page);
  await page.goto(`${APP}problem?kind=a`);
  await expect(page.getByTestId("problem-a")).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem("gumDeny", "1");
    (window as unknown as { alerts: number }).alerts = 0;
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n instanceof HTMLElement && n.matches('[role="alert"]')) (window as unknown as { alerts: number }).alerts += 1;
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  const alerts = () => page.evaluate(() => (window as unknown as { alerts: number }).alerts);
  const button = page.getByRole("button", { name: "Try again" });
  const size = await button.boundingBox();

  await button.click();
  // Pressed: busy, same words, same size; the problem stays.
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-busy", "true");
  await expect(button).toHaveText("Try again");
  const busySize = await button.boundingBox();
  expect(busySize?.width).toBe(size?.width);
  expect(busySize?.height).toBe(size?.height);
  await expect(page.getByTestId("problem-a")).toBeVisible();

  // Still blocked: re-announced once, focus on the title, the URL unchanged.
  await expect(button).toBeEnabled();
  await expect(button).not.toHaveAttribute("aria-busy", "true");
  await expect(page.getByTestId("problem-title")).toBeFocused();
  await expect(page.getByTestId("problem-alert")).toHaveText("I'm sorry — I can't use the microphone.");
  expect(await alerts()).toBe(1);
  expect(page.url()).toMatch(/\/problem\?kind=a$/);

  // A second failed press is announced again (once more), not met with silence.
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button).toBeEnabled();
  await expect.poll(alerts).toBe(2);
  await expect(page.getByTestId("problem-title")).toBeFocused();

  // Fixed: on to /listening.
  await page.evaluate(() => sessionStorage.removeItem("gumDeny"));
  await button.click();
  await expectListening(page);
});

test("Back then Forward during a live call: One more step, mic closed, 0 new getUserMedia; Continue resumes the same call", async ({ page }) => {
  await setUp(page);
  await startFromMyCalls(page);
  const id = await activeId(page);
  expect(id).toBeTruthy();
  await page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { appendNote(id: string, n: string): Promise<void> } }).__myCallHelperDb;
    await db.appendNote(callId!, "Says he is from the bank.");
  }, id);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/listening$/);
  const before = await gum(page);
  await page.goForward();
  await expect(page).toHaveURL(/\/allow-microphone$/, { timeout: 30_000 });
  await expect(page.getByTestId("allow-microphone-screen")).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(await gum(page), "no getUserMedia after Back then Forward").toBe(before);
  expect(await liveTracks(page), "no microphone track left live").toBe(0);

  await page.getByRole("button", { name: "Allow the microphone" }).click();
  await expectListening(page);
  expect(await activeId(page), "the same call resumes").toBe(id);
  await expect(page.getByTestId("note")).toHaveCount(1);
});

test("a press, then leaving before the mic opens, then Forward within 60 s: One more step, 0 new getUserMedia", async ({ page }) => {
  await setUp(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("gumSlow", "1"));
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/listening$/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/listening$/);
  await page.waitForTimeout(3_000); // the slow open lands after the screen has gone
  expect(await token(page), "leaving spends the press").toBeNull();
  expect(await liveTracks(page), "the late microphone is closed").toBe(0);
  await page.evaluate(() => sessionStorage.removeItem("gumSlow"));
  const before = await gum(page);
  await page.goForward();
  await expect(page).toHaveURL(/\/allow-microphone$/, { timeout: 30_000 });
  await page.waitForTimeout(2_000);
  expect(await gum(page), "no getUserMedia after Forward").toBe(before);
});

test("issue 190: a cold /listening never shows the listening screen before One more step", async ({ page }) => {
  await setUp(page);
  // Issue 197: a MutationObserver from the start of the document, not 50 ms sampling.
  await watchListeningUi(page);
  const html = await (await page.request.get(`${APP}listening`)).text();
  expect(html, "the server HTML has no listening screen").not.toContain('data-testid="hearing-line"');
  expect(html).not.toContain("I can hear the call");

  await page.goto(`${APP}listening`);
  await expectGated(page);
  const { seen, batches } = await listeningUiSeen(page);
  expect(batches, "the observer saw the documents being built").toBeGreaterThan(0);
  expect(seen, "no listening UI was ever added").toEqual([]);
});

test("issue 197: a press, then the microphone fails slowly: straight to the problem, the listening screen never shows", async ({ page }) => {
  await setUp(page);
  await watchListeningUi(page);
  const seenUrls = urlsSeen(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  // The microphone answers "blocked" after 1 s, once the press has reached /listening.
  await page.evaluate(() => sessionStorage.setItem("gumDeny", "1"));
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/problem\?kind=a$/, { timeout: 15_000 });
  await expect(page.getByTestId("problem-a")).toBeVisible();
  expect(seenUrls.some((u) => /\/listening$/.test(u)), "the press did reach /listening").toBe(true);
  expect(await gum(page), "the listening screen asked for the microphone").toBeGreaterThanOrEqual(1);
  const { seen, batches } = await listeningUiSeen(page);
  expect(batches).toBeGreaterThan(0);
  expect(seen, 'no "I can hear the call", hearing line or listening pill at any moment').toEqual([]);
});

test("issue 190: Try again failing with a different problem: focus on the new title, announced once", async ({ page }) => {
  await setUp(page);
  await page.goto(`${APP}problem?kind=b`);
  await expect(page.getByTestId("problem-b")).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem("gumDeny", "1"); // the microphone is now blocked: problem a
    (window as unknown as { alerts: string[] }).alerts = [];
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n instanceof HTMLElement && n.matches('[role="alert"]')) {
            (window as unknown as { alerts: string[] }).alerts.push(n.textContent ?? "");
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/problem\?kind=a$/);
  await expect(page.getByTestId("problem-a")).toBeVisible();
  await expect(page.getByTestId("problem-title")).toBeFocused();
  await expect(page.getByTestId("problem-title")).toHaveText("I'm sorry — I can't use the microphone.");
  await expect(page.getByTestId("problem-alert")).toHaveText("I'm sorry — I can't use the microphone.");
  await page.waitForTimeout(500);
  expect(
    await page.evaluate(() => (window as unknown as { alerts: string[] }).alerts),
    "only the new problem is announced, once",
  ).toEqual(["I'm sorry — I can't use the microphone."]);
});

test("issue 190: after a reload resumes a live call, the call ends, then Back (same page): gated, 0 new getUserMedia", async ({ page }) => {
  await setUp(page);
  await startFromMyCalls(page);
  await page.reload();
  await expectListening(page);
  await page.getByTestId("stop-listening").click();
  await expect(page).toHaveURL(/\/call\?id=call-/);
  await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
  const before = await gum(page);
  await page.goBack(); // same document: popstate spends the press and the reload
  await expect(page).toHaveURL(/\/allow-microphone$/, { timeout: 30_000 });
  await page.waitForTimeout(2_000);
  expect(await gum(page), "no getUserMedia after Back").toBe(before);
  expect(await liveTracks(page)).toBe(0);
});

test("a full-document /listening arrival preserves a fresh authorized start", async ({ page }) => {
  await setUp(page);
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  // A valid Start press can reach /listening by Next's full-document fallback.
  // A subsequent cold visit, after this one-shot token is spent, is still gated.
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
  await expectListening(page);
  expect(await gum(page)).toBe(1);
  expect(await token(page)).toBeNull();
});
