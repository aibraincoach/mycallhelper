import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 16 Part A (#80, #81): the sample-call path. No paid calls: the check
// and transcription routes are stubbed or refused in every case.

type Rec = { id: string; demo?: boolean; title: string };

async function activeCall(page: Page): Promise<Rec | null> {
  return page.evaluate(async () => {
    const id = sessionStorage.getItem("mch.activeCall");
    if (!id) return null;
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<Rec | undefined> } }).__myCallHelperDb;
    return (await db.getCall(id)) ?? null;
  });
}

async function allCalls(page: Page): Promise<Rec[]> {
  return page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { getAllCalls(): Promise<Rec[]> } }).__myCallHelperDb;
    return db.getAllCalls();
  });
}

async function blockPaid(page: Page) {
  await page.route("https://api.openai.com/**", (r) => r.abort());
  await page.route("https://api.fireworks.ai/**", (r) => r.abort());
  await page.route("**/api/transcription/secret", (r) => r.fulfill({ status: 502, body: "" }));
  await page.route("**/api/check", (r) => r.abort());
}

const SCRIPTED_SAMPLE = `${APP}listening?demoSample=1&audioSource=script`;

async function openScriptedSample(page: Page) {
  await page.goto(SCRIPTED_SAMPLE);
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
}

test.describe("A1 bounded start", () => {
  test.use({ allowedConsoleErrors: [/502|Bad Gateway/] });

  test("audio held suspended: the problem d screen within about 5 seconds, no endless wait", async ({ page }) => {
    await blockPaid(page);
    await page.addInitScript(() => {
      // Hold every AudioContext suspended, as a browser does before a press.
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
    // A sample link with no audio primed goes to /demo (Part B); the press there
    // still cannot start audio in this case, so the bound must end it.
    await page.goto(`${APP}listening?demoSample=1`);
    await page.getByTestId("demo-start-button").click();
    const t0 = Date.now();
    await expect(page).toHaveURL(/\/problem\?kind=d/, { timeout: 12_000 });
    const seconds = (Date.now() - t0) / 1000;
    expect(seconds).toBeLessThan(10);
    await page.screenshot({ path: "proof/demo-path/after/a1-suspended-problem-d.png", fullPage: true });
  });
});

test.describe("A2 a sample and a real call never mix", () => {
  test("a sample left unfinished, then a real call: a new non-demo record, and the sample record is gone", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await openScriptedSample(page);
    const sample = await activeCall(page);
    expect(sample?.demo).toBe(true);
    await page.goto(MY_CALLS); // leave mid-sample (Back / My calls)
    await waitForHydration(page);
    await openScripted(page);
    const real = await activeCall(page);
    expect(real?.id).not.toBe(sample?.id);
    expect(real?.demo).not.toBe(true);
    expect((await allCalls(page)).map((c) => c.id)).not.toContain(sample?.id);
  });

  test("a real call left unfinished, then a sample: a new demo record, and the real call is kept", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await openScripted(page);
    const real = await activeCall(page);
    expect(real?.demo).not.toBe(true);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await openScriptedSample(page);
    const sample = await activeCall(page);
    expect(sample?.id).not.toBe(real?.id);
    expect(sample?.demo).toBe(true);
    const kept = (await allCalls(page)).find((c) => c.id === real?.id);
    expect(kept?.demo).not.toBe(true);
  });
});

test.describe("levels on the sample path (scripted, no paid calls)", () => {
  test("Be careful, then STOP; I hung up opens the summary; listed as Sample call; no helper email", async ({ page }) => {
    let emailPosts = 0;
    await routeChecks(page, sampleReply);
    await page.route("**/api/helper-email", (r) => {
      emailPosts += 1;
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "x" }) });
    });
    await page.route("**/api/summary", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, title: "Sample call", about: ["Kevin called."], verdict: "stop", reasons: [], todo: [] }) }),
    );
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (h) => {
      const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
      await db.setHelper(h);
    }, SARAH);
    await openScriptedSample(page);
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true");
    for (const line of SAMPLE_LINES.slice(0, 2)) await say(page, line);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: "proof/demo-path/after/levels-careful.png" });
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: "proof/demo-path/after/levels-stop.png" });
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("practice-bar")).toBeVisible();
    await page.screenshot({ path: "proof/demo-path/after/levels-summary.png", fullPage: true });
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page.getByTestId("call-row").first()).toContainText("Sample call");
    expect(emailPosts).toBe(0);
  });
});

test.describe("tidy leftover samples (Part B addition)", () => {
  const base = { length: 30, notes: [], fullText: "", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false };
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

  async function seed(page: Page, calls: object[]) {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (list) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      for (const c of list) await db.putCall(c);
    }, calls);
  }

  test("My calls load: an old leftover goes and the link is back; fresh, finished and real calls stay", async ({ page }) => {
    await seed(page, [{ ...base, id: "old-leftover", startTime: ago(30), title: "Sample call", about: [], demo: true }]);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("try-sample-call")).toBeVisible();
    expect((await allCalls(page)).map((c) => c.id)).toEqual([]);

    await seed(page, [
      { ...base, id: "fresh-leftover", startTime: ago(2), title: "Sample call", about: [], demo: true },
      { ...base, id: "old-finished", startTime: ago(60), title: "Sample call", about: ["Kevin called."], demo: true },
      { ...base, id: "old-empty-success", startTime: ago(60), title: "Sample call", about: [], demo: true, summaryFailed: false },
      { ...base, id: "old-failed", startTime: ago(60), title: "Sample call", about: [], demo: true, summaryFailed: true },
      { ...base, id: "old-real-empty", startTime: ago(60), title: "", about: [] },
    ]);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row").first()).toBeVisible();
    expect((await allCalls(page)).map((c) => c.id).sort()).toEqual(["fresh-leftover", "old-empty-success", "old-failed", "old-finished", "old-real-empty"]);
  });

  test("a sample start removes every other unfinished sample, whatever its age; nothing else", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await seed(page, [
      { ...base, id: "fresh-leftover", startTime: ago(1), title: "Sample call", about: [], demo: true },
      { ...base, id: "old-finished", startTime: ago(60), title: "Sample call", about: ["Kevin called."], demo: true },
      { ...base, id: "old-empty-success", startTime: ago(60), title: "Sample call", about: [], demo: true, summaryFailed: false },
      { ...base, id: "old-real-empty", startTime: ago(60), title: "", about: [] },
    ]);
    await openScriptedSample(page);
    const current = await activeCall(page);
    const ids = (await allCalls(page)).map((c) => c.id);
    expect(ids).not.toContain("fresh-leftover");
    expect(ids).toEqual(expect.arrayContaining([current!.id, "old-empty-success", "old-finished", "old-real-empty"]));
  });
});
