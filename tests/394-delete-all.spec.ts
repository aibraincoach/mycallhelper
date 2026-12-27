import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 394: Delete all calls at the end of My calls, with the designer confirm
// from comment 8098440652. Helper and settings stay.

const TITLE = "Delete all your calls?";
const LINE = (n: number) =>
  `This deletes all ${n} calls and their notes from this device. You can't undo this.`;
const SAVE_FAILED = "Couldn't save. Try again.";

function callRecord(id: string, title: string) {
  return {
    id,
    startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    length: 120,
    title,
    about: ["Asked about Thursday."],
    notes: ["They asked about Thursday."],
    fullText: "Doctor: Your appointment is Thursday.",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
  };
}

function liveCall(id: string, title: string, lastActiveAt: string) {
  return {
    id,
    startTime: lastActiveAt,
    lastActiveAt,
    length: 0,
    title,
    about: [],
    notes: [],
    fullText: "",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
  };
}

async function seedCalls(page: Page, calls: unknown[], helper = true) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async ({ rows, withHelper }) => {
    const db = (window as unknown as {
      __myCallHelperDb: {
        putCall(c: unknown): Promise<void>;
        setHelper(h: unknown): Promise<void>;
      };
    }).__myCallHelperDb;
    if (withHelper) await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    for (const row of rows) await db.putCall(row);
  }, { rows: calls, withHelper: helper });
  await page.reload();
  await waitForHydration(page);
}

async function storedIds(page: Page) {
  return page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { getAllCalls(): Promise<{ id: string }[]> } }).__myCallHelperDb;
    return (await db.getAllCalls()).map((c) => c.id).sort();
  });
}

async function holdCallsStore(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((started) => {
        const w = window as unknown as { __releaseHold?: () => void };
        let held = true;
        w.__releaseHold = () => {
          held = false;
        };
        const open = indexedDB.open("mycallhelper");
        open.onsuccess = () => {
          const tx = open.result.transaction("calls", "readwrite");
          const store = tx.objectStore("calls");
          const spin = () => {
            const req = store.count();
            req.onsuccess = () => {
              if (held) spin();
            };
          };
          spin();
          started();
        };
      }),
  );
}

const focusedTestId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);

async function seedTwoCallsAndHelper(page: import("@playwright/test").Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async ({ a, b }) => {
    const db = (window as unknown as {
      __myCallHelperDb: {
        putCall(c: unknown): Promise<void>;
        setHelper(h: unknown): Promise<void>;
      };
    }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall(a);
    await db.putCall(b);
  }, { a: callRecord("delete-all-1", "Call from the doctor"), b: callRecord("delete-all-2", "Call from the bank") });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(2);
}

test("with no calls, Delete all calls is not shown", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Delete all calls" })).toHaveCount(0);
});

test("with calls saved, Delete all calls stays even when search matches none", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByTestId("search-button").click();
  await page.getByTestId("call-search-input").fill("no-such-call");
  await expect(page.getByTestId("call-row")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete all calls" })).toBeVisible();
});

test("the confirm shows the real count, the ruled title, and Keep my calls first", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(TITLE);
  await expect(dialog).toContainText(LINE(2));
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete all", exact: true })).toBeVisible();
  const order = await dialog.evaluate((el) => {
    const buttons = Array.from(el.querySelectorAll("button")).map((b) => b.textContent?.trim());
    return buttons;
  });
  expect(order[0], "Keep my calls comes first").toBe("Keep my calls");
  expect(order[1], "Delete all comes second").toBe("Delete all");
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeFocused();
});

test("Keep my calls and closing the dialog leave both calls", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toBeVisible();
  await page.getByRole("button", { name: "Keep my calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toHaveCount(0);
  await expect(page.getByTestId("call-row")).toHaveCount(2);

  await page.getByRole("button", { name: "Delete all calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: TITLE })).toHaveCount(0);
  await expect(page.getByTestId("call-row")).toHaveCount(2);
});

test("confirming Delete all clears the calls and keeps the helper", async ({ page }) => {
  await seedSettings(page, { textStep: 2, contrast: "normal" });
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("call-row")).toHaveCount(0);
  await expect(page.getByTestId("helper-line")).toBeVisible();
  await expect(page.getByTestId("helper-line")).toContainText("Sarah");
  const leftover = await page.evaluate(async () => {
    const db = (window as unknown as {
      __myCallHelperDb: { getAllCalls(): Promise<unknown[]>; getHelper(): Promise<{ name: string } | undefined> };
    }).__myCallHelperDb;
    return { calls: (await db.getAllCalls()).length, helper: (await db.getHelper())?.name ?? null };
  });
  expect(leftover.calls).toBe(0);
  expect(leftover.helper).toBe("Sarah");
  const settings = await page.evaluate(() => window.localStorage.getItem("mch.settings"));
  expect(settings, "text settings stay after Delete all").toContain('"textStep":2');
});

test("Delete all calls is at least 56px tall and 24px below the last call", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seedTwoCallsAndHelper(page);
  const metrics = await page.evaluate(() => {
    const button = document.querySelector<HTMLElement>('[data-testid="delete-all-calls"]');
    const rows = document.querySelectorAll<HTMLElement>('[data-testid="call-row"]');
    const last = rows[rows.length - 1];
    if (!button || !last) return null;
    const b = button.getBoundingClientRect();
    const r = last.getBoundingClientRect();
    return { height: b.height, gap: b.top - r.bottom };
  });
  expect(metrics, "button and last call are on the page").not.toBeNull();
  expect(metrics!.height, "Delete all calls is at least 56px tall").toBeGreaterThanOrEqual(56);
  expect(metrics!.gap, "Delete all calls sits 24px below the last call").toBeGreaterThanOrEqual(23);
  expect(metrics!.gap, "Delete all calls sits 24px below the last call").toBeLessThanOrEqual(25);
});

test("Delete all pictures at 390x844 100% and 320x568 200%", async ({ page }) => {
  const dir = process.env.MCH_394_PICS;
  test.skip(!dir, "pictures only when MCH_394_PICS is set");
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  for (const shot of [
    { width: 390, height: 844, textStep: 0, tag: "390x844-100" },
    { width: 320, height: 568, textStep: 4, tag: "320x568-200" },
  ] as const) {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
    await seedTwoCallsAndHelper(page);
    const button = page.getByRole("button", { name: "Delete all calls" });
    await page.getByTestId("call-list").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect.poll(async () => page.evaluate(() => {
      const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      if (!pill) return true;
      const css = getComputedStyle(pill);
      return css.visibility === "hidden" || Number.parseFloat(css.opacity) === 0;
    })).toBe(true);
    await page.screenshot({ path: path.join(dir, `394-list-${shot.tag}.png`) });
    await button.click();
    const dialog = page.getByRole("dialog", { name: TITLE });
    await expect(dialog).toBeVisible();
    await dialog.evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.screenshot({ path: path.join(dir, `394-confirm-${shot.tag}.png`) });
    await dialog.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.screenshot({ path: path.join(dir, `394-confirm-buttons-${shot.tag}.png`) });
    await page.getByRole("button", { name: "Keep my calls" }).click();
  }
});

test("a failed Delete all keeps the dialog open, says so, and a second press works", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as {
      __origClear?: typeof IDBObjectStore.prototype.clear;
      __origDelete?: typeof IDBObjectStore.prototype.delete;
    };
    w.__origClear = IDBObjectStore.prototype.clear;
    w.__origDelete = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.clear = () => {
      throw new Error("delete refused (test)");
    };
    IDBObjectStore.prototype.delete = () => {
      throw new Error("delete refused (test)");
    };
  });
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.matches(":modal"))).toBe(true);
  await expect(page.getByTestId("delete-all-error")).toHaveText(SAVE_FAILED);
  await expect(page.getByTestId("delete-all-error")).toHaveAttribute("role", "alert");
  await expect(page.getByRole("button", { name: "Delete all", exact: true })).toBeEnabled();
  await expect.poll(() => focusedTestId(page)).toBe("delete-all-confirm");
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await page.evaluate(() => {
    const w = window as unknown as {
      __origClear: typeof IDBObjectStore.prototype.clear;
      __origDelete: typeof IDBObjectStore.prototype.delete;
    };
    IDBObjectStore.prototype.clear = w.__origClear;
    IDBObjectStore.prototype.delete = w.__origDelete;
  });
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("call-row")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: TITLE })).toHaveCount(0);
});

test("after Delete all succeeds, focus is on the empty list", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  await expect(page.getByTestId("call-list-empty")).toBeFocused();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
});

test("Escape while Delete all is running does not close the dialog", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await holdCallsStore(page);
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("delete-all-confirm")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("button", { name: "Keep my calls" })).toBeDisabled();
  await page.keyboard.press("Escape");
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.matches(":modal"))).toBe(true);
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await page.evaluate(() => (window as unknown as { __releaseHold: () => void }).__releaseHold());
  await expect(page.getByTestId("call-row")).toHaveCount(0);
});

test("a call still running is kept, a crashed old one is deleted, and the count is what will go", async ({ page }) => {
  const now = Date.now();
  const running = liveCall("delete-all-running", "Call still going", new Date(now).toISOString());
  const crashed = liveCall("delete-all-crashed", "Call that crashed", new Date(now - 11 * 60 * 1000).toISOString());
  const finished = callRecord("delete-all-finished", "Call from the doctor");
  await seedCalls(page, [running, crashed, finished]);
  await expect(page.getByTestId("call-row")).toHaveCount(3);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toContainText(LINE(2));
  await expect(dialog).not.toContainText(LINE(3));
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect(page.getByTestId("call-row")).toContainText("Call still going");
  expect(await storedIds(page)).toEqual(["delete-all-running"]);
  await expect(page.getByRole("button", { name: "Delete all calls" })).toHaveCount(0);
});

test("with only a call still running, Delete all calls is not shown", async ({ page }) => {
  const running = liveCall("delete-all-only-running", "Call still going", new Date().toISOString());
  await seedCalls(page, [running]);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Delete all calls" })).toHaveCount(0);
});

test("one saved call does not read as all 1 calls", async ({ page }) => {
  await seedCalls(page, [callRecord("delete-all-one", "Call from the doctor")]);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText("all 1 calls");
});

test("if reading calls fails, Delete all still opens with the calls on screen", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.evaluate(() => {
    const w = window as unknown as { __origTx?: typeof IDBDatabase.prototype.transaction };
    w.__origTx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (names, mode, options) {
      if (mode !== "readwrite") throw new DOMException("read refused (test)", "InvalidStateError");
      return w.__origTx!.call(this, names, mode as IDBTransactionMode, options);
    };
  });
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(LINE(2));
  await page.evaluate(() => {
    const w = window as unknown as { __origTx: typeof IDBDatabase.prototype.transaction };
    IDBDatabase.prototype.transaction = w.__origTx;
  });
});

test("after Delete all leaves a running call, focus is on the list", async ({ page }) => {
  const now = Date.now();
  const running = liveCall("delete-all-running-focus", "Call still going", new Date(now).toISOString());
  const finished = callRecord("delete-all-finished-focus", "Call from the doctor");
  await seedCalls(page, [running, finished]);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect(page.getByTestId("call-list")).toBeFocused();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
});

test("a re-read failure after Delete all does not say the delete failed", async ({ page }) => {
  const now = Date.now();
  const running = liveCall("delete-all-running-reread", "Call still going", new Date(now).toISOString());
  const finished = callRecord("delete-all-finished-reread", "Call from the doctor");
  await seedCalls(page, [running, finished]);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __origTx?: typeof IDBDatabase.prototype.transaction };
    w.__origTx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (names, mode, options) {
      if (mode !== "readwrite") throw new DOMException("reread refused (test)", "InvalidStateError");
      return w.__origTx!.call(this, names, mode as IDBTransactionMode, options);
    };
  });
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toHaveCount(0);
  await expect(page.getByTestId("delete-all-error")).toHaveCount(0);
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect(page.getByTestId("call-row")).toContainText("Call still going");
  await page.evaluate(() => {
    const w = window as unknown as { __origTx: typeof IDBDatabase.prototype.transaction };
    IDBDatabase.prototype.transaction = w.__origTx;
  });
  expect(await storedIds(page)).toEqual(["delete-all-running-reread"]);
});

test("Delete all calls does not keep an unused More below margin", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedTwoCallsAndHelper(page);
  const margin = await page.getByTestId("delete-all-calls").evaluate((el) => getComputedStyle(el).marginBottom);
  expect(margin, "Delete all calls does not reserve a pill height the button cannot see").toBe("0px");
});

test("Delete all calls stays clear of More below, and More below is gone at the end", async ({ page }) => {
  for (const rows of [
    Array.from({ length: 8 }, (_, i) => callRecord(`delete-all-fit-${i}`, `Call number ${i + 1}`)),
    [callRecord("delete-all-fit-a", "Call from the doctor"), callRecord("delete-all-fit-b", "Call from the bank")],
  ]) {
  for (const shot of [
    { width: 320, height: 568, textStep: 4 },
    { width: 390, height: 844, textStep: 0 },
  ] as const) {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
    await seedCalls(page, rows);
    const list = page.getByTestId("call-list");
    const button = page.getByTestId("delete-all-calls");
    await expect(button).toBeVisible();
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      await list.evaluate((el, frac) => {
        el.scrollTop = (el.scrollHeight - el.clientHeight) * frac;
      }, i / steps);
      const hit = await page.evaluate(() => {
        const btn = document.querySelector<HTMLElement>('[data-testid="delete-all-calls"]');
        const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
        if (!btn) return { crossed: false, pillShown: false };
        const shown = !!pill && pill.getAttribute("data-shown") === "true" && getComputedStyle(pill).visibility !== "hidden";
        if (!shown || !pill) return { crossed: false, pillShown: false };
        const b = btn.getBoundingClientRect();
        const p = pill.getBoundingClientRect();
        const crossed = b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top;
        return { crossed, pillShown: true };
      });
      expect(hit.crossed, `${shot.width}x${shot.height} step ${i}: pill box crosses Delete all calls`).toBe(false);
    }
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect.poll(async () => page.evaluate(() => {
      const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      if (!pill) return true;
      const css = getComputedStyle(pill);
      return css.visibility === "hidden" || Number.parseFloat(css.opacity) === 0;
    })).toBe(true);
    const end = await page.evaluate(() => {
      const listEl = document.querySelector<HTMLElement>('[data-testid="call-list"]');
      const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      const atEnd = !!listEl && listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 1;
      const shown = !!pill && pill.getAttribute("data-shown") === "true" && getComputedStyle(pill).visibility !== "hidden";
      return { atEnd, shown };
    });
    expect(end.atEnd, `${shot.width}x${shot.height}: list is scrolled to the end`).toBe(true);
    expect(end.shown, `${shot.width}x${shot.height}: More below is gone at the end`).toBe(false);
  }
  }
});
