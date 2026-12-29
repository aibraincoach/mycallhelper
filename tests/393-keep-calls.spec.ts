import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SARAH, say } from "./listening-script";

// Issue 393: ask the browser to keep saved calls only on My calls, after a
// finished real call is saved. Never during a call. Never in Firefox. Help uses
// the designer sentence from PR 512 comment 8115008169.

const DESIGNER =
  "Your notes are saved on this device, in this browser, and nowhere else. The browser can still clear them, for example if you clear your browsing history or the device runs out of space.";
const RESEND =
  "If you've added a person, my emails to them can quote the call. To send these emails I use a service called Resend. It keeps their email address so they can say yes, or stop the emails at any time.";

const FIREFOX_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

const CALL = {
  id: "keep-calls-1",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 120,
  title: "Call from the doctor",
  about: ["Asked about Thursday."],
  notes: ["They asked about Thursday."],
  fullText: "Doctor: Your appointment is Thursday.",
  verdict: "ok" as const,
  reasons: [],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

type PersistMode = boolean | "throw" | "hang";

async function spyPersist(
  page: import("@playwright/test").Page,
  options: { persist?: PersistMode; persisted?: boolean; userAgent?: string } = {},
) {
  await page.addInitScript((opts) => {
    const w = window as unknown as { __persistAsks: number };
    w.__persistAsks = 0;
    if (opts.userAgent) {
      Object.defineProperty(Navigator.prototype, "userAgent", {
        configurable: true,
        get: () => opts.userAgent,
      });
    }
    const storage = navigator.storage;
    if (!storage) return;
    storage.persisted = async () => opts.persisted === true;
    storage.persist = async () => {
      w.__persistAsks += 1;
      if (opts.persist === "throw") throw new Error("persist refused");
      if (opts.persist === "hang") return new Promise(() => {});
      return opts.persist !== false;
    };
  }, options);
}

async function persistAsks(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __persistAsks?: number }).__persistAsks ?? 0);
}

async function seedCall(page: import("@playwright/test").Page, call: Record<string, unknown>) {
  await page.evaluate(async (record) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(record);
  }, call);
}

async function openMyCalls(page: import("@playwright/test").Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
}

test("after a finished call is saved, opening My calls asks the browser to keep storage", async ({ page }) => {
  await spyPersist(page, { persist: true });
  await openMyCalls(page);
  await seedCall(page, CALL);
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect.poll(() => persistAsks(page)).toBe(1);
});

test("a refused ask does not stop the next call", async ({ page }) => {
  await spyPersist(page, { persist: false });
  await openMyCalls(page);
  await seedCall(page, CALL);
  await page.reload();
  await waitForHydration(page);
  await expect.poll(() => persistAsks(page)).toBe(1);
  await seedCall(page, { ...CALL, id: "keep-calls-2", title: "Call from the bank" });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
});

test("Help shows the designer sentence and the Resend sentence right after it", async ({ page }) => {
  await page.goto("/help#recorded");
  await waitForHydration(page);
  const article = page.getByTestId("help-article");
  await expect(article).toContainText(DESIGNER);
  await expect(article).toContainText(RESEND);
  const text = await article.innerText();
  const at = text.indexOf(DESIGNER);
  expect(at, "designer sentence is on Help").toBeGreaterThanOrEqual(0);
  const after = text.slice(at + DESIGNER.length).trimStart();
  expect(after.startsWith(RESEND), "Resend sentence follows the designer sentence").toBe(true);
  expect(text.split(RESEND)).toHaveLength(2);
  expect(text).not.toContain("Those emails go through a company called Resend.");
});

test("a scripted call asks 0 times while listening and after the call, then 1 time on My calls", async ({ page }) => {
  test.setTimeout(90_000);
  await spyPersist(page, { persist: true });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, "Hi, this is Kevin from the phone company.");
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 15_000 });
  expect(await persistAsks(page), "no ask while listening").toBe(0);
  await page.getByTestId("stop-listening").click();
  await page.waitForURL(/\/call\?id=/, { timeout: 20_000 });
  await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
  expect(await persistAsks(page), "no ask on the after-call screen").toBe(0);
  await openMyCalls(page);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect.poll(() => persistAsks(page)).toBe(1);
});

test("empty My calls does not ask", async ({ page }) => {
  await spyPersist(page, { persist: true });
  await openMyCalls(page);
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await persistAsks(page)).toBe(0);
});

test("only a sample saved does not ask", async ({ page }) => {
  await spyPersist(page, { persist: true });
  await openMyCalls(page);
  await seedCall(page, { ...CALL, id: "keep-calls-sample", title: "Sample call", demo: true });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(await persistAsks(page)).toBe(0);
});

test("only a call still in progress does not ask", async ({ page }) => {
  await spyPersist(page, { persist: true });
  await openMyCalls(page);
  await seedCall(page, {
    ...CALL,
    id: "keep-calls-live",
    title: "",
    about: [],
    notes: [],
    fullText: "",
    length: 0,
    hungUp: false,
  });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(await persistAsks(page)).toBe(0);
});

test("when storage is already kept, My calls does not ask", async ({ page }) => {
  await spyPersist(page, { persist: true, persisted: true });
  await openMyCalls(page);
  await seedCall(page, CALL);
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(await persistAsks(page)).toBe(0);
});

for (const mode of ["refuse", "throw", "hang"] as const) {
  test(`when persist ${mode}s, My calls works and the next call starts`, async ({ page }) => {
    test.setTimeout(90_000);
    const persist: PersistMode = mode === "refuse" ? false : mode;
    await spyPersist(page, { persist });
    await openMyCalls(page);
    await seedCall(page, CALL);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
    await expect.poll(() => persistAsks(page)).toBe(1);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await expect(page.getByTestId("listening-pill")).toBeVisible();
  });
}

test("Firefox with a finished call saved does not ask", async ({ page }) => {
  await spyPersist(page, { persist: true, userAgent: FIREFOX_UA });
  await openMyCalls(page);
  await seedCall(page, CALL);
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(await persistAsks(page), "Firefox never asks").toBe(0);
});

test("Chrome with a finished call saved asks once", async ({ page }) => {
  await spyPersist(page, { persist: true, userAgent: CHROME_UA });
  await openMyCalls(page);
  await seedCall(page, CALL);
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect.poll(() => persistAsks(page)).toBe(1);
});

test("Help pictures at 390x844 100% and 320x568 200%", async ({ page }) => {
  const dir = process.env.MCH_393_PICS;
  test.skip(!dir, "pictures only when MCH_393_PICS is set");
  if (!dir) return;
  for (const shot of [
    { width: 390, height: 844, textStep: 0, name: "393-help-390x844-100.png" },
    { width: 320, height: 568, textStep: 4, name: "393-help-320x568-200.png" },
  ] as const) {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
    await page.goto("/help#recorded");
    await waitForHydration(page);
    const answer = page.getByTestId("help-a-recorded");
    await expect(answer).toContainText(DESIGNER);
    await answer.locator("p").filter({ hasText: "nowhere else" }).evaluate((el) => {
      el.scrollIntoView({ block: "center" });
    });
    fs.mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, shot.name) });
  }
});
