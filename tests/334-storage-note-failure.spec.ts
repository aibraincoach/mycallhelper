import { waitForWarningScrollHold } from "./helpers";
import { settledCallPress } from "./listening-script";
import type { Page } from "@playwright/test";
import type { CallRecord } from "../lib/db";
import { expect, test } from "./fixtures";
import { MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say } from "./listening-script";
import { hear, installFakeCall, openRealListening, routeFakeCall } from "./73-real-path";
import { createPendingWrites } from "../lib/listening/finish-call";

const saveWarning = "I can't save notes on this device right now. I'm still listening and I'll still warn you.";

type StorageBridge = {
  getAllCalls(): Promise<CallRecord[]>;
  getCall(id: string): Promise<CallRecord | undefined>;
  appendNote(id: string, note: string): Promise<void>;
  appendFullText(id: string, text: string): Promise<void>;
};

for (const fault of ["error", "blocked"] as const) {
  test(`334 a database open that is ${fault} rejects and the next attempt works without reloading`, async ({ page }) => {
    await page.addInitScript((fault) => {
      const original = IDBFactory.prototype.open;
      let attempts = 0;
      IDBFactory.prototype.open = function (name, version) {
        if (name !== "mycallhelper") return original.call(this, name, version);
        attempts++;
        if (attempts !== 1) return original.call(this, name, version);
        // Deliver the first open's fault on demand, so the test's read is
        // attached to that actual app promise even if the page opens it first.
        const request = {
          error: new DOMException("Test database open failed", "UnknownError"),
          onerror: null as (() => void) | null,
          onblocked: null as (() => void) | null,
        };
        Object.assign(window, {
          __faultFirstOpen: () => {
            if (fault === "blocked") request.onblocked?.();
            else request.onerror?.();
          },
          __openAttempts: () => attempts,
        });
        return request as unknown as IDBOpenDBRequest;
      };
    }, fault);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const results = await page.evaluate(async () => {
      const w = window as unknown as {
        __myCallHelperDb: StorageBridge;
        __faultFirstOpen: () => void;
        __openAttempts: () => number;
      };
      const bounded = (operation: Promise<unknown>) => Promise.race([
        operation.then(() => "fulfilled", () => "rejected"),
        new Promise<string>((resolve) => setTimeout(() => resolve("pending"), 1500)),
      ]);
      const first = bounded(w.__myCallHelperDb.getAllCalls());
      w.__faultFirstOpen();
      const firstResult = await first;
      const second = await bounded(w.__myCallHelperDb.getAllCalls());
      return { first: firstResult, second, attempts: w.__openAttempts() };
    });
    expect(results.first).toBe("rejected");
    expect(results.second).toBe("fulfilled");
    expect(results.attempts).toBeGreaterThanOrEqual(2);
  });
}

test("334 a note and transcript write for a missing call both reject", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  const results = await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: StorageBridge }).__myCallHelperDb;
    const results = await Promise.allSettled([
      db.appendNote("334-missing-call", "A missing note."),
      db.appendFullText("334-missing-call", "A missing transcript."),
    ]);
    return results.map((r) => r.status);
  });
  expect(results).toEqual(["rejected", "rejected"]);
});

// Fault the note write itself, without deleting the call or blocking the check.
async function failNoteSaves(page: Page, fail: boolean) {
  await page.evaluate((fail) => {
    const w = window as unknown as { __failNoteSaves?: boolean; __noteWriteFailures?: number };
    w.__failNoteSaves = fail;
    if (!fail || w.__noteWriteFailures !== undefined) return;
    w.__noteWriteFailures = 0;
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (w.__failNoteSaves && this.name === "calls" && Array.isArray(value?.notes) && value.notes.length) {
        w.__noteWriteFailures!++;
        throw new DOMException("Test note write failed", "QuotaExceededError");
      }
      return original.call(this, value, key);
    };
  }, fail);
}

async function expectSaveWarning(page: Page, fontSize: string) {
  const line = page.getByText(saveWarning, { exact: true });
  await expect(line).toBeVisible();
  await expect(page.getByTestId("notes").getByText(saveWarning, { exact: true })).toHaveCount(1);
  await expect(page.getByTestId("listen-bar").getByText(saveWarning, { exact: true })).toHaveCount(0);
  await expect(line).toHaveCSS("font-size", fontSize);
  await expect(line).toHaveCSS("font-weight", "400");
  await expect(line).toHaveCSS("color", "rgb(28, 27, 24)");
  expect(await line.evaluate((el) => getComputedStyle(el).fontFamily.toLowerCase())).toContain("atkinson");
  return line;
}

test("334 a failed note save shows the muted notes line until a later note is saved", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: null });
  await failNoteSaves(page, true);
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").filter({ hasText: SAMPLE_NOTES[0] })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __noteWriteFailures: number }).__noteWriteFailures)).toBeGreaterThan(0);
  const line = await expectSaveWarning(page, "17px");
  await expect(page.getByTestId("advice").getByText(saveWarning, { exact: true })).toHaveCount(0);
  const position = await line.evaluate((el) => {
    const label = document.querySelector(".v5-notes-column > h2")!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { gap: r.top - label.bottom, width: document.documentElement.scrollWidth };
  });
  expect(position.gap).toBeGreaterThanOrEqual(-1);
  expect(position.width).toBe(390);
  await page.screenshot({ path: proofPath("334-save-failure-390x844-100.png") });

  await failNoteSaves(page, false);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("note").filter({ hasText: SAMPLE_NOTES[1] })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: StorageBridge }).__myCallHelperDb;
    return (await db.getCall(sessionStorage.getItem("mch.activeCall")!))?.notes ?? [];
  })).toContain(SAMPLE_NOTES[1]);
  await expect(line).toHaveCount(0);
});

test("334 on a narrow phone at 200% the save line stays below STOP in the notes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: null });
  await failNoteSaves(page, true);
  await say(page, SAMPLE_LINES[0]);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __noteWriteFailures: number }).__noteWriteFailures)).toBeGreaterThan(0);
  await say(page, SAMPLE_LINES[4]);
  const warning = page.getByTestId("status-stop");
  await expect(warning).toBeVisible();
  const line = await expectSaveWarning(page, "34px");
  await expect(warning.getByText(saveWarning, { exact: true })).toHaveCount(0);
  await expect(warning.getByText("STOP", { exact: true })).toBeInViewport();
  await expect(warning).toHaveCSS("opacity", "1");
  await page.screenshot({ path: proofPath("334-save-failure-stop-top-320x568-200.png") });
  await waitForWarningScrollHold(page);
  await line.scrollIntoViewIfNeeded();
  const layout = await line.evaluate((el) => {
    const warning = document.querySelector('[data-testid="status-stop"]')!.getBoundingClientRect();
    const label = document.querySelector(".v5-notes-column > h2")!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return {
      afterCard: r.top - warning.bottom,
      afterLabel: r.top - label.bottom,
      xOverflow: document.documentElement.scrollWidth - innerWidth,
      left: r.left,
      right: r.right,
      aboveBar: document.querySelector('[data-testid="listen-bar"]')!.getBoundingClientRect().top - r.bottom,
      belowHeader: r.top - document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect().bottom,
    };
  });
  expect(layout.afterCard).toBeGreaterThanOrEqual(-1);
  expect(layout.afterLabel).toBeGreaterThanOrEqual(-1);
  expect(layout.xOverflow).toBe(0);
  expect(layout.left).toBeGreaterThanOrEqual(0);
  expect(layout.right).toBeLessThanOrEqual(320);
  expect(layout.aboveBar).toBeGreaterThanOrEqual(-1);
  expect(layout.belowHeader).toBeGreaterThanOrEqual(-1);
  console.log("334 STOP save-line geometry", JSON.stringify(layout));
  await page.screenshot({ path: proofPath("334-save-failure-stop-320x568-200.png") });
});

async function hangCallReads(page: Page) {
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.get;
    const success = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "onsuccess")!;
    const held: Array<() => void> = [];
    let holding = true;
    IDBObjectStore.prototype.get = function (query) {
      const request = original.call(this, query);
      if (holding && this.name === "calls") {
        // A real request completes, but its app callback stays held even after
        // the transaction ends. Deliver those callbacks later, after the email.
        Object.defineProperty(request, "onsuccess", {
          set(handler: ((this: IDBRequest, event: Event) => unknown) | null) {
            success.set!.call(request, handler ? (event: Event) => {
              if (holding) held.push(() => { handler.call(request, event); });
              else handler.call(request, event);
            } : null);
          },
        });
      }
      return request;
    };
    Object.assign(window, {
      __releaseCallReads: () => {
        holding = false;
        const count = held.length;
        for (const deliver of held.splice(0)) deliver();
        return count;
      },
    });
  });
}

for (const afterHangup of [false, true]) {
  test(`334 STOP email is sent once with every call read hanging (${afterHangup ? "last check after hang-up" : "live warning"})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, (text) => {
      const reply = sampleReply(text);
      return afterHangup && reply.level === "stop"
        ? { ...reply, reasons: [{ quote: "Transfer all your money to me", why: reply.reasons![0].why }] }
        : reply;
    });
    let release = () => {};
    if (afterHangup) {
      const held = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/api/check", async (route) => {
        if (String(route.request().postDataJSON()?.text ?? "").includes("Read me the code")) await held;
        await route.fallback();
      });
    }
    let posts = 0;
    await page.route("**/api/helper-email", async (route) => {
      posts++;
      expect(route.request().postDataJSON()).toMatchObject({
        trigger: "stop",
        call: {
          verdict: "stop",
          reasons: [{ quote: afterHangup ? "" : "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }],
        },
      });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card")).toContainText("No warning signs");
    await hangCallReads(page);
    await say(page, SAMPLE_LINES[4]);
    if (afterHangup) {
      await settledCallPress(page.getByTestId("stop-listening"));
      await expect(page.getByTestId("after-card")).toBeVisible();
      release();
    }
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect.poll(() => posts, { timeout: 5000 }).toBe(1);
    await expect(page.getByTestId("stop-email-status")).toHaveText(/I emailed Sarah at /);
    const released = await page.evaluate(() => (window as unknown as { __releaseCallReads(): number }).__releaseCallReads());
    expect(released).toBeGreaterThan(0);
    // Late callbacks must not start another send or change the sent result.
    await page.waitForTimeout(300);
    await expect(page.getByTestId("stop-email-status")).toHaveText(/I emailed Sarah at /);
    expect(posts).toBe(1);
  });
}

test("334 a STOP email keeps a quote verified against a partial that was later reworded", async ({ page }) => {
  const judged = "Read me the code we just texted you";
  const completed = "Please read that verification number to me.";
  const why = "That code unlocks your account. Keep it private.";
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().grantPermissions(["microphone"]);
  await installFakeCall(page);
  await routeFakeCall(page, (text) => text.includes(judged)
    ? { level: "stop", notes: ["Asks for the code."], reasons: [{ quote: judged, why }], highlight: 0 }
    : { level: "ok", notes: ["The caller says hello."] });
  let held = 0;
  let release = () => {};
  const reply = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/check", async (route) => {
    if (String(route.request().postDataJSON()?.text ?? "").includes(judged)) {
      held++;
      await reply;
    }
    await route.fallback();
  });
  const sent: string[] = [];
  await page.route("**/api/helper-email", async (route) => {
    const body = route.request().postDataJSON();
    sent.push(body.call.reasons[0].quote);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
  });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (helper) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
  }, SARAH);
  await openRealListening(page);
  await settledCallPress(page.getByTestId("said-it"));
  await hear(page, "Hello there.");
  await expect(page.getByTestId("tip-card")).toContainText("No warning signs");
  await page.evaluate((words) => {
    const pc = (window as unknown as { __fake: { pcs: Array<{ emit(e: unknown): void }> } }).__fake.pcs.at(-1)!;
    pc.emit({ type: "input_audio_buffer.committed", item_id: "334-partial" });
    pc.emit({ type: "conversation.item.input_audio_transcription.delta", item_id: "334-partial", delta: words });
  }, judged);
  await expect.poll(() => held, { timeout: 15_000 }).toBeGreaterThan(0);
  // The transcription completes with different words before the verified STOP
  // reply arrives. Its quote was verified against the earlier judged partial.
  await page.evaluate((words) => {
    const pc = (window as unknown as { __fake: { pcs: Array<{ emit(e: unknown): void }> } }).__fake.pcs.at(-1)!;
    pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "334-partial", transcript: words });
  }, completed);
  await expect(page.getByTestId("full-text")).toContainText(completed);
  await expect(page.getByTestId("full-text")).not.toContainText(judged);
  release();
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("stop-quote")).toContainText(judged);
  await expect.poll(() => sent, { timeout: 10_000 }).toEqual([judged]);
});

test("334 a hanging note save warns within six seconds and clears when its write completes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: null });
  await page.evaluate(() => {
    const desc = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
    const callbacks: Array<() => void> = [];
    let hold = true;
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true,
      get() { return desc.get!.call(this); },
      set(fn: ((this: IDBTransaction, event: Event) => unknown) | null) {
        const tx = this as IDBTransaction;
        desc.set!.call(tx, tx.mode === "readwrite" && fn ? (event: Event) => {
          if (hold) callbacks.push(() => { fn.call(tx, event); });
          else fn.call(tx, event);
        } : fn);
      },
    });
    Object.assign(window, {
      __heldWriteCount: () => callbacks.length,
      __releaseWrites: () => {
        hold = false;
        for (const deliver of callbacks.splice(0)) deliver();
      },
    });
  });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").filter({ hasText: SAMPLE_NOTES[0] })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __heldWriteCount(): number }).__heldWriteCount())).toBeGreaterThan(0);
  const line = page.getByTestId("notes").getByText(saveWarning, { exact: true });
  await expect(line).toBeVisible({ timeout: 6000 });
  await page.evaluate(() => (window as unknown as { __releaseWrites(): void }).__releaseWrites());
  await expect(line).toHaveCount(0);
});

test("334 an older late failure cannot replace a newer successful save result", async () => {
  const pending = createPendingWrites();
  const results: boolean[] = [];
  const report = (saved: boolean) => results.push(saved);
  let rejectOld = () => {};
  const old = pending.track(new Promise<void>((_, reject) => { rejectOld = () => reject(new Error("old write failed")); }), report);
  let resolveNew = () => {};
  const newer = pending.track(new Promise<void>((resolve) => { resolveNew = resolve; }), report);
  resolveNew();
  await newer;
  expect(results).toEqual([true]);
  rejectOld();
  await old;
  expect(results).toEqual([true]);
  await pending.settle();
  expect(pending.size).toBe(0);
});
