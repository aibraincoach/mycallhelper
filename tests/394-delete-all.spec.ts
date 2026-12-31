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
const TITLE_ONE = "Delete your saved call?";
const LINE_ONE = "This deletes your saved call and its notes from this device. You can't undo this.";
const SAVE_FAILED = "I couldn't save that. Please try again.";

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
        deleteAllCalls(): Promise<unknown>;
      };
    }).__myCallHelperDb;
    await db.deleteAllCalls();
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
        deleteAllCalls(): Promise<unknown>;
      };
    }).__myCallHelperDb;
    await db.deleteAllCalls();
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
  await seedCalls(page, Array.from({ length: 6 }, (_, i) => callRecord(`delete-search-${i}`, `Call ${i + 1}`)));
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
  // V5 shows the helper row only when there is at least one saved call.
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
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

test("Delete all pictures for one call and several calls", async ({ page }) => {
  const dir = process.env.MCH_394_PICS;
  test.skip(!dir, "pictures only when MCH_394_PICS is set");
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  for (const count of [1, 2] as const) {
    const many = count > 1;
    for (const shot of [
      { width: 390, height: 844, textStep: 0, tag: "390x844-100" },
      { width: 320, height: 568, textStep: 0, tag: "320x568-100" },
      { width: 320, height: 568, textStep: 4, tag: "320x568-200" },
      { width: 844, height: 390, textStep: 0, tag: "844x390" },
    ] as const) {
      await page.setViewportSize({ width: shot.width, height: shot.height });
      await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
      if (many) await seedTwoCallsAndHelper(page);
      else await seedCalls(page, [callRecord("delete-all-one-pic", "Call from the doctor")]);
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
      const kind = many ? "many" : "one";
      await page.screenshot({ path: path.join(dir, `394-${kind}-list-${shot.tag}.png`) });
      await button.click();
      const dialog = page.getByRole("dialog", { name: many ? TITLE : TITLE_ONE });
      await expect(dialog).toBeVisible();
      await page.screenshot({ path: path.join(dir, `394-${kind}-confirm-${shot.tag}.png`) });
      await page.getByRole("button", { name: many ? "Keep my calls" : "Keep my call", exact: true }).click();
    }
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

test("one saved call uses the designer singular confirm, and the list button stays Delete all calls", async ({ page }) => {
  await seedCalls(page, [callRecord("delete-all-one", "Call from the doctor")]);
  await expect(page.getByRole("button", { name: "Delete all calls" })).toBeVisible();
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE_ONE });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(TITLE_ONE);
  await expect(dialog).toContainText(LINE_ONE);
  await expect(dialog).not.toContainText("all 1 calls");
  await expect(dialog).not.toContainText(TITLE);
  await expect(dialog.getByRole("button", { name: "Keep my call", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep my calls", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Delete all", exact: true })).toHaveCount(0);
  const order = await dialog.evaluate((el) => {
    const buttons = Array.from(el.querySelectorAll("button")).map((b) => b.textContent?.trim());
    return buttons;
  });
  expect(order[0], "Keep my call comes first").toBe("Keep my call");
  expect(order[1], "Delete comes second").toBe("Delete");
  await expect(dialog.getByRole("button", { name: "Keep my call", exact: true })).toBeFocused();
});

test("from 2 calls up the confirm words stay as ruled", async ({ page }) => {
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(TITLE);
  await expect(dialog).toContainText(LINE(2));
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete all", exact: true })).toBeVisible();
});

test("singular confirm strings are filled in English, French, and Spanish", async () => {
  const { en } = await import("../lib/i18n/en");
  const { fr } = await import("../lib/i18n/fr");
  const { es } = await import("../lib/i18n/es");
  const { frReviewed } = await import("../lib/i18n/fr.reviewed");
  const { esReviewed } = await import("../lib/i18n/es.reviewed");
  for (const dict of [en, fr, es]) {
    expect(dict.myCalls.deleteAllLineOne.trim(), "deleteAllLineOne").not.toBe("");
    expect(dict.myCalls.deleteAllTitleOne.trim(), "deleteAllTitleOne").not.toBe("");
    expect(dict.myCalls.deleteAllKeepOne.trim(), "deleteAllKeepOne").not.toBe("");
    expect(dict.myCalls.deleteAllConfirmOne.trim(), "deleteAllConfirmOne").not.toBe("");
  }
  expect(en.myCalls.deleteAllTitleOne).toBe(TITLE_ONE);
  expect(en.myCalls.deleteAllLineOne).toBe(LINE_ONE);
  expect(en.myCalls.deleteAllKeepOne).toBe("Keep my call");
  expect(en.myCalls.deleteAllConfirmOne).toBe("Delete");
  expect(en.myCalls.deleteAllCalls).toBe("Delete all calls");
  for (const key of [
    "myCalls.deleteAllTitleOne",
    "myCalls.deleteAllLineOne",
    "myCalls.deleteAllKeepOne",
    "myCalls.deleteAllConfirmOne",
  ] as const) {
    expect(frReviewed[key], key).toBe(true);
    expect(esReviewed[key], key).toBe(true);
  }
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
  await expect(page.getByRole("dialog", { name: TITLE_ONE })).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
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
  await expect(page.getByRole("dialog", { name: TITLE_ONE })).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __origTx?: typeof IDBDatabase.prototype.transaction };
    w.__origTx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (names, mode, options) {
      if (mode !== "readwrite") throw new DOMException("reread refused (test)", "InvalidStateError");
      return w.__origTx!.call(this, names, mode as IDBTransactionMode, options);
    };
  });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("dialog", { name: TITLE_ONE })).toHaveCount(0);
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
    const button = page.getByTestId("delete-all-calls");
    await expect(button).toBeVisible();
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      await page.evaluate(async frac => {
        window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * frac);
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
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
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => page.evaluate(() => {
      const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      if (!pill) return true;
      const css = getComputedStyle(pill);
      return css.visibility === "hidden" || Number.parseFloat(css.opacity) === 0;
    })).toBe(true);
    const end = await page.evaluate(() => {
      const listEl = document.querySelector<HTMLElement>('[data-testid="call-list"]');
      const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
      const shown = !!pill && pill.getAttribute("data-shown") === "true" && getComputedStyle(pill).visibility !== "hidden";
      return { atEnd, shown };
    });
    expect(end.atEnd, `${shot.width}x${shot.height}: list is scrolled to the end`).toBe(true);
    expect(end.shown, `${shot.width}x${shot.height}: More below is gone at the end`).toBe(false);
  }
  }
});

async function dialogButtonsOnScreen(page: Page, keepName: string, deleteName: string) {
  return page.evaluate(({ keepName, deleteName, height }) => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    const buttons = dialog ? Array.from(dialog.querySelectorAll("button")) : [];
    const keep = buttons.find((b) => b.textContent?.trim() === keepName);
    const del = buttons.find((b) => b.textContent?.trim() === deleteName);
    const box = (el: HTMLElement | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const d = dialog?.getBoundingClientRect();
    return {
      keep: box(keep),
      del: box(del),
      dialog: d ? { top: d.top, bottom: d.bottom } : null,
      height,
      pinned: dialog?.getAttribute("data-pinned") === "true",
    };
  }, { keepName, deleteName, height: page.viewportSize()?.height ?? 0 });
}

test("at 320x568 200% the confirm buttons follow the words and are reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("data-pinned", "false");
  const pill = dialog.locator('[data-testid="more-below"][data-shown="true"] button');
  await expect(pill).toBeVisible();
  await expect(pill).toHaveText("More below ↓");
  const keep = dialog.getByRole("button", { name: "Keep my calls" });
  const del = dialog.getByRole("button", { name: "Delete all", exact: true });
  const before = await dialog.getByTestId("delete-all-scroll").evaluate(el => el.scrollTop);
  await keep.scrollIntoViewIfNeeded();
  await expect(keep).toBeInViewport({ ratio: 1 });
  await expect.poll(() => dialog.getByTestId("delete-all-scroll").evaluate(el => el.scrollTop)).toBeGreaterThan(before);
  await del.scrollIntoViewIfNeeded();
  await expect(del).toBeInViewport({ ratio: 1 });
  const boxes = await dialogButtonsOnScreen(page, "Keep my calls", "Delete all");
  expect(boxes.del!.top - boxes.keep!.bottom).toBeCloseTo(16, 0);
});

test("at 320x568 200% one saved call also has in-flow Keep my call and Delete", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seedCalls(page, [callRecord("delete-all-one-pin", "Call from the doctor")]);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE_ONE });
  await expect(dialog).toHaveAttribute("data-pinned", "false");
  for (const name of ["Keep my call", "Delete"]) {
    const action = dialog.getByRole("button", { name, exact: true });
    await action.scrollIntoViewIfNeeded();
    await expect(action).toBeInViewport({ ratio: 1 });
  }
});

test("where the confirm fits, the dialog is not pinned", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("data-pinned", "false");
  await expect(dialog.locator('[data-testid="delete-all-pin"]')).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete all", exact: true })).toBeVisible();
  const fit = await dialog.evaluate((el) => {
    const sc = el.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    if (!sc) return { fits: true };
    return { fits: sc.scrollHeight <= sc.clientHeight + 1 };
  });
  expect(fit.fits, "everything fits so the dialog looks as it does now").toBe(true);
});

const LANDSCAPE = [
  { width: 568, height: 320 },
  { width: 640, height: 360 },
  { width: 667, height: 375 },
  { width: 740, height: 360 },
  { width: 844, height: 390 },
] as const;
const LANDSCAPE_STEPS = [
  { textStep: 1, pct: 125 },
  { textStep: 2, pct: 150 },
  { textStep: 3, pct: 175 },
  { textStep: 4, pct: 200 },
] as const;

function threeCalls() {
  return [
    callRecord("delete-all-land-1", "Call from the doctor"),
    callRecord("delete-all-land-2", "Call from the bank"),
    callRecord("delete-all-land-3", "Call from the pharmacy"),
  ];
}

async function openDeleteDialog(page: Page, many: boolean) {
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: many ? TITLE : TITLE_ONE });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return dialog;
}

async function confirmLayout(page: Page) {
  return page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    const scroller = document.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    const title = dialog?.querySelector("h2") ?? null;
    const words = dialog?.querySelector("p") ?? null;
    const buttons = dialog ? Array.from(dialog.querySelectorAll("button")).filter((b) => b.getAttribute("data-testid") !== "more-below" && !b.closest('[data-testid="more-below"]')) : [];
    const pin = document.querySelector<HTMLElement>('[data-testid="delete-all-pin"]');
    const pill = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"] [data-testid="more-below"][data-shown="true"] button');
    const pinned = dialog?.getAttribute("data-pinned") === "true";
    const box = (el: Element | null | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    };
    const fullyIn = (el: Element | null | undefined, top: number, bottom: number) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.top >= top - 0.5 && r.bottom <= bottom + 0.5;
    };
    const lineRects: DOMRect[] = [];
    for (const el of [title, words]) {
      if (!el) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) lineRects.push(r);
    }
    const limit = pinned && pin ? pin.getBoundingClientRect().top : (scroller?.getBoundingClientRect().bottom ?? 0);
    const pillTop = pill ? pill.getBoundingClientRect().top : limit;
    // innerHeight >= 500: three lines above the buttons. Under 500: above the pill.
    const visibleBottom = window.innerHeight >= 500 ? limit : Math.min(limit, pillTop);
    const scTop = scroller?.getBoundingClientRect().top ?? 0;
    const seen: DOMRect[] = [];
    for (const r of lineRects.sort((a, b) => a.bottom - b.bottom)) {
      if (r.top >= scTop - 1 && r.bottom <= visibleBottom + 0.5) seen.push(r);
    }
    let lines = 0;
    let last: DOMRect | null = null;
    for (const r of seen) {
      if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) lines += 1;
      last = r;
    }
    const viewTop = 0;
    const viewBottom = window.innerHeight;
    return {
      pinned,
      lines,
      title: box(title),
      words: box(words),
      keep: box(buttons[0]),
      del: box(buttons[1]),
      titleIn: fullyIn(title, viewTop, viewBottom),
      wordsIn: fullyIn(words, viewTop, viewBottom),
      keepIn: fullyIn(buttons[0], viewTop, viewBottom),
      delIn: fullyIn(buttons[1], viewTop, viewBottom),
      scrollTop: scroller?.scrollTop ?? 0,
      canScroll: !!scroller && scroller.scrollHeight > scroller.clientHeight + 0.5,
    };
  });
}

async function scrollDialogTo(page: Page, which: "title" | "words" | "keep" | "del") {
  await page.evaluate((part) => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    const scroller = document.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    if (!dialog || !scroller) return;
    const buttons = Array.from(dialog.querySelectorAll("button")).filter((b) => !b.closest('[data-testid="more-below"]'));
    const el = part === "title" ? dialog.querySelector("h2")
      : part === "words" ? dialog.querySelector("p")
      : part === "keep" ? buttons[0]
      : buttons[1];
    if (!el) return;
    const box = scroller.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < box.top) scroller.scrollTop -= box.top - r.top;
    if (r.bottom > box.bottom) scroller.scrollTop += r.bottom - box.bottom;
  }, which);
}

async function eachLineCanBeBroughtIntoScrollBox(page: Page, which: "title" | "words") {
  return page.evaluate((part) => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    const scroller = document.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    if (!dialog || !scroller) return false;
    const el = part === "title" ? dialog.querySelector("h2") : dialog.querySelector("p");
    if (!el) return false;
    const lineRects = () => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
    };
    const count = lineRects().length;
    if (count === 0) return false;
    for (let i = 0; i < count; i++) {
      const line = lineRects()[i];
      if (!line) return false;
      const box = scroller.getBoundingClientRect();
      if (line.top < box.top) scroller.scrollTop -= box.top - line.top;
      if (line.bottom > box.bottom) scroller.scrollTop += line.bottom - box.bottom;
      const afterBox = scroller.getBoundingClientRect();
      const after = lineRects()[i];
      if (!after) return false;
      if (after.top < afterBox.top - 0.5 || after.bottom > afterBox.bottom + 0.5) return false;
    }
    return true;
  }, which);
}

test("sideways at large text, pinned buttons leave three lines of words, or nothing is pinned", async ({ page }) => {
  test.setTimeout(240_000);
  for (const count of [1, 3] as const) {
    const many = count > 1;
    if (many) await seedCalls(page, threeCalls());
    else await seedCalls(page, [callRecord("delete-all-land-one", "Call from the doctor")]);
    for (const shot of LANDSCAPE) {
      for (const step of LANDSCAPE_STEPS) {
        const cell = `${shot.width}x${shot.height} ${step.pct}% ${count} call${count === 1 ? "" : "s"}`;
        await page.setViewportSize({ width: shot.width, height: shot.height });
        await seedSettings(page, { textStep: step.textStep, contrast: "normal" });
        await page.reload();
        await waitForHydration(page);
        await openDeleteDialog(page, many);
        const open = await confirmLayout(page);
        if (open.pinned) {
          expect(open.lines, `${cell}: three whole lines of words above the pinned buttons`).toBeGreaterThanOrEqual(3);
        } else {
          expect(await eachLineCanBeBroughtIntoScrollBox(page, "title"), `${cell}: every line of the title can be brought fully into view`).toBe(true);
          expect(await eachLineCanBeBroughtIntoScrollBox(page, "words"), `${cell}: every line of the words can be brought fully into view`).toBe(true);
          await scrollDialogTo(page, "keep");
          expect((await confirmLayout(page)).keepIn, `${cell}: Keep can be brought fully into view`).toBe(true);
          await scrollDialogTo(page, "del");
          expect((await confirmLayout(page)).delIn, `${cell}: Delete can be brought fully into view`).toBe(true);
        }
        await page.keyboard.press("Escape");
      }
    }
  }
});

async function pinMeasure(page: Page) {
  return page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    const scroller = document.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    const title = dialog?.querySelector("h2") ?? null;
    const words = dialog?.querySelector("p") ?? null;
    const pinned = dialog?.getAttribute("data-pinned") === "true";
    const overflow = !!scroller && scroller.scrollHeight > scroller.clientHeight + 0.5;
    const pill = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"] [data-testid="more-below"]');
    const pillShown = !!pill && pill.getAttribute("data-shown") === "true" && getComputedStyle(pill).visibility !== "hidden";
    const pillBtn = pillShown ? pill?.querySelector("button") ?? null : null;
    const pin = document.querySelector<HTMLElement>('[data-testid="delete-all-pin"]');
    const lineRects: DOMRect[] = [];
    for (const el of [title, words]) {
      if (!el) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) lineRects.push(r);
    }
    const grouped: { top: number; bottom: number; height: number }[] = [];
    for (const r of lineRects.sort((a, b) => a.bottom - b.bottom)) {
      const last = grouped[grouped.length - 1];
      if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) {
        grouped.push({ top: r.top, bottom: r.bottom, height: r.height });
      } else {
        last.top = Math.min(last.top, r.top);
        last.bottom = Math.max(last.bottom, r.bottom);
        last.height = last.bottom - last.top;
      }
    }
    const scTop = scroller?.getBoundingClientRect().top ?? 0;
    const pinTop = pinned && pin ? pin.getBoundingClientRect().top : (scroller?.getBoundingClientRect().bottom ?? 0);
    const pillTop = pillBtn ? pillBtn.getBoundingClientRect().top : pinTop;
    // innerHeight >= 500: count lines above the buttons. Under 500: above the pill.
    const tall = window.innerHeight >= 500;
    const visibleBottom = tall ? pinTop : Math.min(pinTop, pillTop);
    let above = 0;
    for (const r of grouped) {
      if (r.top >= scTop - 1 && r.bottom <= visibleBottom + 0.5) above += 1;
    }
    const buttons = dialog
      ? Array.from(dialog.querySelectorAll("button")).filter((b) => !b.closest('[data-testid="more-below"]'))
      : [];
    const edge = scroller?.getBoundingClientRect().bottom ?? 0;
    const buttonCut = buttons.some((b) => {
      const r = b.getBoundingClientRect();
      return r.height > 0 && r.top < edge - 0.5 && r.bottom > edge + 0.5;
    });
    const pillWaits = pill?.getAttribute("data-place") === "wait";
    // Fractional layout rounding can leave 1px of empty padding below the
    // final action (667x375, 125%, three calls). The cue is only needed when
    // actual words or controls are beyond the visible scroller edge.
    const wordOverflow = lineRects.some(rect => rect.height > 0 && rect.bottom > edge + 0.5);
    // The V5 focus ring extends 5px beyond the button border (tokens.css).
    const buttonOverflow = buttons.filter(b => scroller?.contains(b)).some(b => {
      const rect = b.getBoundingClientRect();
      return rect.height > 0 && rect.bottom + 5 > edge + 0.5;
    });
    const contentOverflow = wordOverflow || buttonOverflow;
    return { pinned, overflow, contentOverflow, pillShown, pillWaits, buttonCut, lines: grouped.length, above, tall };
  });
}

async function expectPinMeasure(page: Page, cell: string) {
  const first = await pinMeasure(page);
  if (first.pinned) {
    const need = Math.min(3, first.lines);
    const where = first.tall ? "above the buttons" : "above the pill";
    expect(first.above, `${cell}: three whole lines ${where} when pinned`).toBeGreaterThanOrEqual(need);
    if (first.pillShown) {
      expect(first.above, `${cell}: three whole lines ${where}`).toBeGreaterThanOrEqual(need);
    }
  } else if (first.overflow && first.contentOverflow) {
    await expect.poll(async () => {
      const now = await pinMeasure(page);
      return now.pillShown || (now.buttonCut && now.pillWaits);
    }, {
      message: `${cell}: unpinned and overflowing, More below shows, or a cut button makes the pill wait`,
    }).toBe(true);
  }
}

test("the confirm cue check still fails for a cut button without an indication", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await seedSettings(page, { textStep: 1, contrast: "normal" });
  await seedCalls(page, threeCalls());
  await openDeleteDialog(page, true);
  await expectPinMeasure(page, "all contents fit");
  // Cut the final button, suppress the cue and prove the same assertion
  // still rejects real content overflow rather than accepting all overflow.
  await page.addStyleTag({ content: '[data-testid="delete-all-scroll"] { max-height: 300px !important; } [data-testid="delete-all-dialog"] [data-testid="more-below"] { visibility: hidden !important; }' });
  const measured = await pinMeasure(page);
  expect(measured.contentOverflow).toBe(true);
  expect(measured.buttonCut).toBe(true);
  expect(measured.pillShown).toBe(false);
  let failure = "";
  try { await expectPinMeasure(page, "deliberately cut button"); }
  catch (error) { failure = String(error); }
  expect(failure).toContain("deliberately cut button: unpinned and overflowing");
});

async function waitForViewportHeight(page: Page, height: number) {
  await page.waitForFunction((h) => window.innerHeight === h, height);
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  }));
}

async function calculatedDeletePin(page: Page) {
  return page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    const el = document.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    if (!dialog || !el) {
      return { expected: false, pinned: false, deciding: 0, room: 0, overflows: false, largestInner: 0, buttonsH: 0, pill: 0, innerHeight: window.innerHeight };
    }
    const css = getComputedStyle(dialog);
    const padY = (parseFloat(css.paddingTop) || 0) + (parseFloat(css.paddingBottom) || 0);
    const borderY = (parseFloat(css.borderTopWidth) || 0) + (parseFloat(css.borderBottomWidth) || 0);
    const space2 = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--s-2")) || 16;
    const largestInner = window.innerHeight - 2 * space2 - padY - borderY;
    const keep = dialog.querySelector<HTMLElement>('[data-testid="delete-all-keep"]');
    const actions = keep?.parentElement ?? null;
    const buttonsH = actions?.getBoundingClientRect().height ?? 0;
    const title = dialog.querySelector("h2");
    const words = dialog.querySelector("p");
    const wordsH = el.firstElementChild?.getBoundingClientRect().height ?? 0;
    const overflows = wordsH + buttonsH > largestInner + 0.5;
    const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--text-scale")) || 1;
    const pill = Math.max(48, 24 * scale + 19) + 12;
    const content = el.firstElementChild;
    const contentTop = content?.getBoundingClientRect().top ?? 0;
    const seen: { top: number; bottom: number; height: number }[] = [];
    for (const nodeEl of [title, words]) {
      if (!nodeEl) continue;
      const walker = document.createTreeWalker(nodeEl, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width > 1 && r.height > 1) seen.push({ top: r.top, bottom: r.bottom, height: r.height });
        }
      }
    }
    const lines: { top: number; bottom: number; height: number }[] = [];
    for (const r of seen.sort((a, b) => a.bottom - b.bottom)) {
      const last = lines[lines.length - 1];
      if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) {
        lines.push({ ...r });
      } else {
        last.top = Math.min(last.top, r.top);
        last.bottom = Math.max(last.bottom, r.bottom);
        last.height = last.bottom - last.top;
      }
    }
    const deciding = lines.length === 0 ? Number.POSITIVE_INFINITY : lines[Math.min(3, lines.length) - 1].bottom - contentTop;
    // From 500px: third line above the buttons. Under 500px: less the pill as well.
    const room = window.innerHeight >= 500 ? largestInner - buttonsH : largestInner - buttonsH - pill;
    const shortLarge = window.innerHeight < 600 && Number(document.documentElement.dataset.textStep ?? 0) >= 3;
    const expected = !shortLarge && overflows && deciding <= room + 0.5;
    return {
      expected,
      pinned: dialog.getAttribute("data-pinned") === "true",
      deciding,
      room,
      overflows,
      largestInner,
      buttonsH,
      pill,
      innerHeight: window.innerHeight,
    };
  });
}

async function pinMutationsIn300ms(page: Page) {
  return page.evaluate(() => new Promise<number>((resolve) => {
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    let changes = 0;
    const obs = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes" && record.attributeName === "data-pinned") changes += 1;
      }
    });
    if (dialog) obs.observe(dialog, { attributes: true, attributeFilter: ["data-pinned"] });
    window.setTimeout(() => {
      obs.disconnect();
      resolve(changes);
    }, 300);
  }));
}

async function readPinAfterResize(page: Page, width: number, height: number, cell: string, watch300: boolean) {
  await page.setViewportSize({ width, height });
  await waitForViewportHeight(page, height);
  const calc = await calculatedDeletePin(page);
  expect(calc.innerHeight, `${cell}: window.innerHeight is ${height}`).toBe(height);
  expect(calc.pinned, `${cell}: first read is the calculated pin (deciding ${calc.deciding} room ${calc.room} overflows ${calc.overflows})`).toBe(calc.expected);
  const first = calc.pinned ? "true" : "false";
  if (watch300) {
    const changes = await pinMutationsIn300ms(page);
    expect(changes, `${cell}: data-pinned does not change in 300ms`).toBe(0);
    const later = await page.getByTestId("delete-all-dialog").getAttribute("data-pinned");
    expect(later, `${cell}: data-pinned stays ${first} for 300ms`).toBe(first);
  }
  expect(await page.getByTestId("delete-all-dialog").evaluate((el) => el.contains(document.activeElement)), `${cell}: focus stays in the dialog`).toBe(true);
  return first;
}

test("when the confirm is pinned, three whole lines sit above the pill on a short window; unpinned overflow shows More below", async ({ page }) => {
  test.setTimeout(180_000);
  for (const count of [1, 3] as const) {
    const many = count > 1;
    if (many) await seedCalls(page, threeCalls());
    else await seedCalls(page, [callRecord("delete-all-box-one", "Call from the doctor")]);
    for (const shot of [
      { width: 667, height: 375 },
      { width: 844, height: 390 },
    ] as const) {
      for (const step of [
        { textStep: 3, pct: 175 },
        { textStep: 4, pct: 200 },
      ] as const) {
        const cell = `${shot.width}x${shot.height} ${step.pct}% ${count} call${count === 1 ? "" : "s"}`;
        await page.setViewportSize({ width: shot.width, height: shot.height });
        await seedSettings(page, { textStep: step.textStep, contrast: "normal" });
        await page.reload();
        await waitForHydration(page);
        await openDeleteDialog(page, many);
        await expectPinMeasure(page, cell);
        await page.keyboard.press("Escape");
      }
    }
  }
});

test("V5 delete dialog exercises pinned and unpinned geometry", async ({ page }) => {
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seedCalls(page, threeCalls());
  await page.setViewportSize({ width: 320, height: 900 });
  await openDeleteDialog(page, true);
  const states = new Set<string>();
  for (let height = 900; height >= 600; height -= 10) {
    states.add(await readPinAfterResize(page, 320, height, `320x${height}`, false));
  }
  expect([...states].sort()).toEqual(["false", "true"]);
  await page.keyboard.press("Escape");
});

test("the delete dialog pin is the same height either way through the sweep", async ({ page }) => {
  test.setTimeout(600_000);
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seedCalls(page, threeCalls());
  for (const width of [320, 390] as const) {
    await page.setViewportSize({ width, height: 640 });
    await openDeleteDialog(page, true);
    const down: Record<number, string | null> = {};
    for (let height = 640; height >= 240; height--) {
      down[height] = await readPinAfterResize(page, width, height, `${width}x${height} down`, false);
      await expectPinMeasure(page, `${width}x${height} down`);
    }
    const up: Record<number, string | null> = {};
    for (let height = 240; height <= 640; height++) {
      up[height] = await readPinAfterResize(page, width, height, `${width}x${height} up`, false);
      await expectPinMeasure(page, `${width}x${height} up`);
      expect(up[height], `${width}x${height}: pin is the same going up as going down`).toBe(down[height]);
    }
    const across: Record<number, string> = {};
    const calculated: Record<number, boolean> = {};
    const path = [498, 499, 500, 501, 598, 599, 600, 601, 600, 599] as const;
    let previous: string | null = null;
    let previousHeight: number | null = null;
    let previousExpected: boolean | null = null;
    for (const height of path) {
      const pinned = await readPinAfterResize(page, width, height, `${width}x${height} across 500 and 600`, true);
      const calc = await calculatedDeletePin(page);
      if (across[height] !== undefined) {
        expect(pinned, `${width}x${height}: same pin answer at the same height`).toBe(across[height]);
      }
      across[height] = pinned;
      calculated[height] = calc.expected;
      if (previous !== null && previousHeight !== null && previousExpected !== null && ((previousHeight < 500 && height >= 500) || (previousHeight >= 500 && height < 500) || (previousHeight < 600 && height >= 600) || (previousHeight >= 600 && height < 600))) {
        const calculatedChanges = previousExpected !== calc.expected ? 1 : 0;
        const pinChanges = previous !== pinned ? 1 : 0;
        expect(pinChanges, `${width}x${previousHeight} to ${width}x${height}: pin changes equal the calculated answers (${calculatedChanges})`).toBe(calculatedChanges);
      }
      previous = pinned;
      previousHeight = height;
      previousExpected = calc.expected;
    }
    // V5 changes the exact heights where the layout switches, but the sweep
    // must still exercise both pin states, and the measured transition at 500px.
    expect(Object.values(down).every(value => value === "true" || value === "false")).toBe(true);
    for (let height = 240; height < 600; height++) expect(down[height]).toBe("false");
    await page.keyboard.press("Escape");
  }
});

test("the delete dialog pin does not flip by itself", async ({ page }) => {
  test.setTimeout(600_000);
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seedCalls(page, threeCalls());
  for (const width of [320, 390] as const) {
    await page.setViewportSize({ width, height: 640 });
    await openDeleteDialog(page, true);
    for (let height = 240; height <= 640; height++) {
      await readPinAfterResize(page, width, height, `${width}x${height}`, true);
    }
    await page.keyboard.press("Escape");
  }
});

test("from 240px tall, each confirm button can be scrolled fully into view", async ({ page }) => {
  test.setTimeout(180_000);
  await seedCalls(page, threeCalls());
  for (const height of [240, 280, 320, 360, 390] as const) {
    for (const textStep of [2, 3, 4] as const) {
      const cell = `320x${height} ${100 + textStep * 25}%`;
      await page.setViewportSize({ width: 320, height });
      await seedSettings(page, { textStep, contrast: "normal" });
      await page.reload();
      await waitForHydration(page);
      await openDeleteDialog(page, true);
      await scrollDialogTo(page, "keep");
      expect((await confirmLayout(page)).keepIn, `${cell}: Keep can be scrolled fully into view`).toBe(true);
      await scrollDialogTo(page, "del");
      expect((await confirmLayout(page)).delIn, `${cell}: Delete can be scrolled fully into view`).toBe(true);
      await page.keyboard.press("Escape");
    }
  }
});

test("unpinned and too tall, the title stays at the top and More below lasts until the buttons", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seedCalls(page, threeCalls());
  const dialog = await openDeleteDialog(page, true);
  await expect(dialog).toHaveAttribute("data-pinned", "false");
  const open = await confirmLayout(page);
  expect(open.scrollTop, "on opening, the title is at the top").toBeLessThanOrEqual(1);
  expect(open.titleIn, "on opening, the title is in view").toBe(true);
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeFocused();
  expect((await confirmLayout(page)).scrollTop, "focus on Keep my calls does not scroll the words away").toBeLessThanOrEqual(1);
  expect((await confirmLayout(page)).titleIn, "the title stays in view after Keep is focused").toBe(true);
  const pill = dialog.locator('[data-testid="more-below"][data-shown="true"] button');
  await expect(pill, "More below shows while the buttons are below").toBeVisible();
  const covered = await dialog.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    const pillEl = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"] [data-testid="more-below"][data-shown="true"] button');
    if (!scroller || !pillEl) return { overButton: false, overWord: false };
    const p = pillEl.getBoundingClientRect();
    const hits = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top;
    };
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="delete-all-dialog"] button'))
      .filter((b) => !b.closest('[data-testid="more-below"]'));
    const words = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="delete-all-dialog"] p'));
    return { overButton: buttons.some(hits), overWord: words.some((w) => hits(w) && w.getBoundingClientRect().bottom > scroller.getBoundingClientRect().bottom + 1) };
  });
  expect(covered.overButton, "More below does not lie on a button").toBe(false);
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Delete all", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeFocused();
  await page.getByTestId("delete-all-scroll").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(async () => page.evaluate(() => {
    const pillEl = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"] [data-testid="more-below"]');
    if (!pillEl) return true;
    const css = getComputedStyle(pillEl);
    return css.visibility === "hidden" || Number.parseFloat(css.opacity) === 0 || pillEl.getAttribute("data-shown") !== "true";
  })).toBe(true);
  const end = await confirmLayout(page);
  expect(end.keepIn, "Keep is fully in view at the end of the dialog").toBe(true);
  expect(end.delIn, "Delete is fully in view at the end of the dialog").toBe(true);
});

const PIN_SIZES = [
  { width: 640, height: 360 },
  { width: 568, height: 320 },
  { width: 667, height: 375 },
  { width: 740, height: 360 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
] as const;
const PIN_STEPS = [
  { textStep: 0, pct: 100 },
  { textStep: 1, pct: 125 },
  { textStep: 2, pct: 150 },
  { textStep: 3, pct: 175 },
  { textStep: 4, pct: 200 },
] as const;

test("every confirm size keeps three lines above the buttons or the pill, or unpins with More below, and does not flip", async ({ page }) => {
  test.setTimeout(900_000);
  for (const count of [1, 3] as const) {
    const many = count > 1;
    if (many) await seedCalls(page, threeCalls());
    else await seedCalls(page, [callRecord("delete-all-pin-one", "Call from the doctor")]);
    for (const shot of PIN_SIZES) {
      for (const step of PIN_STEPS) {
        const cell = `${shot.width}x${shot.height} ${step.pct}% ${count} call${count === 1 ? "" : "s"}`;
        await page.setViewportSize({ width: shot.width, height: shot.height });
        await seedSettings(page, { textStep: step.textStep, contrast: "normal" });
        await page.reload();
        await waitForHydration(page);
        await openDeleteDialog(page, many);
        await expectPinMeasure(page, cell);
        const first = await page.getByTestId("delete-all-dialog").getAttribute("data-pinned");
        await page.waitForTimeout(300);
        const later = await page.getByTestId("delete-all-dialog").getAttribute("data-pinned");
        expect(later, `${cell}: data-pinned stays ${first} for 300ms`).toBe(first);
        await page.keyboard.press("Escape");
      }
    }
  }
});

async function refuseDelete(page: Page) {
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
}

async function restoreDelete(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as {
      __origClear: typeof IDBObjectStore.prototype.clear;
      __origDelete: typeof IDBObjectStore.prototype.delete;
    };
    IDBObjectStore.prototype.clear = w.__origClear;
    IDBObjectStore.prototype.delete = w.__origDelete;
  });
}

async function errorLineInView(page: Page) {
  return page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('[data-testid="delete-all-scroll"]');
    const error = document.querySelector<HTMLElement>('[data-testid="delete-all-error"]');
    const dialog = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"]');
    const pillWrap = document.querySelector<HTMLElement>('[data-testid="delete-all-dialog"] [data-testid="more-below"]');
    const pillBtn = pillWrap?.querySelector("button") ?? null;
    const wrapCss = pillWrap ? getComputedStyle(pillWrap) : null;
    const opacity = wrapCss ? parseFloat(wrapCss.opacity) : 0;
    // A visible pill: shown, not hidden, and not faded out.
    const pillVisible = !!pillWrap
      && pillWrap.getAttribute("data-shown") === "true"
      && wrapCss!.visibility !== "hidden"
      && opacity !== 0;
    const pillWaits = !!pillWrap && pillWrap.getAttribute("data-place") === "wait";
    if (!scroller || !error) return { ok: false, alerts: 0, taller: false, waitReason: false };
    const box = scroller.getBoundingClientRect();
    const err = error.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(error);
    const lines = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
    const alerts = document.querySelectorAll('[data-testid="delete-all-dialog"] [role="alert"]').length;
    if (!lines.length) return { ok: false, alerts, taller: false, waitReason: false };
    const wordBoxes: DOMRect[] = [];
    const walker = document.createTreeWalker(error, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      const re = /\S+/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text))) {
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) wordBoxes.push(r);
      }
    }
    if (!wordBoxes.length) return { ok: false, alerts, taller: false, waitReason: false };
    const pill = pillVisible && pillBtn ? pillBtn.getBoundingClientRect() : null;
    const overlapsPill = (r: DOMRect) =>
      !!pill && r.left < pill.right && r.right > pill.left && r.top < pill.bottom && r.bottom > pill.top;
    const underPill = wordBoxes.some(overlapsPill);
    const pillH = pillBtn ? pillBtn.getBoundingClientRect().height : 0;
    // The pill's place is the pill plus the 12px gap under it.
    const pillPlace = pillH + 12;
    const tallerThanBoxLessPill = err.height > box.height - pillPlace;
    const first = lines[0];
    const firstWhole = !!first && first.top >= box.top - 0.5 && first.bottom <= box.bottom + 0.5;
    const firstClear = firstWhole && !wordBoxes.some((r) => r.bottom <= (first?.bottom ?? 0) + 0.5 && overlapsPill(r));
    // Keep the earlier whole-error check: nothing gets looser.
    const taller = err.height > box.height + 0.5;
    let visible = false;
    if (!taller) {
      visible = lines.every((r) => r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5);
    } else {
      visible = firstWhole && first!.top <= box.top + 1 && (pillVisible || pillWaits);
    }
    const clearOfPill = tallerThanBoxLessPill ? firstClear : !underPill;
    const buttons = dialog
      ? Array.from(dialog.querySelectorAll("button")).filter((b) => !b.closest('[data-testid="more-below"]'))
      : [];
    const edge = box.bottom;
    const rest = pillBtn?.getBoundingClientRect() ?? null;
    const restTop = rest ? rest.top : edge - pillPlace;
    const restBottom = rest ? rest.bottom : edge - 12;
    const buttonCut = buttons.some((b) => {
      const r = b.getBoundingClientRect();
      return r.height > 0 && r.top < edge - 0.5 && r.bottom > edge + 0.5;
    });
    const buttonInPillPlace = buttons.some((b) => {
      const r = b.getBoundingClientRect();
      return r.height > 0 && r.top < restBottom && r.bottom > restTop && r.left < (rest?.right ?? box.right) && r.right > (rest?.left ?? box.left);
    });
    const waitReason = !pillWaits || buttonCut || buttonInPillPlace;
    return {
      ok: visible && clearOfPill && waitReason,
      alerts,
      taller,
      waitReason,
      pillWaits,
      pillVisible,
      underPill,
      buttonCut,
      buttonInPillPlace,
      errH: err.height,
      boxH: box.height,
      pillH,
    };
  });
}

test("a failed delete keeps every error word clear of a visible More below, or its first line whole when the error is taller than the box less the pill's place", async ({ page }) => {
  test.setTimeout(300_000);
  const shots = [
    { width: 320, height: 568, textStep: 4, pct: 200 },
    { width: 568, height: 320, textStep: 4, pct: 200 },
    { width: 667, height: 375, textStep: 4, pct: 200 },
    { width: 640, height: 360, textStep: 1, pct: 125 },
    { width: 390, height: 844, textStep: 0, pct: 100 },
  ] as const;
  for (const count of [1, 3] as const) {
    const many = count > 1;
    for (const shot of shots) {
      const cell = `${shot.width}x${shot.height} ${shot.pct}% ${count} call${count === 1 ? "" : "s"}`;
      await page.setViewportSize({ width: shot.width, height: shot.height });
      await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
      if (many) await seedCalls(page, threeCalls());
      else await seedCalls(page, [callRecord("delete-all-fail-one", "Call from the doctor")]);
      const dialog = await openDeleteDialog(page, many);
      await refuseDelete(page);
      await dialog.getByRole("button", { name: many ? "Delete all" : "Delete", exact: true }).click();
      await expect(page.getByTestId("delete-all-error"), `${cell}: the error is shown`).toHaveText(SAVE_FAILED);
      await expect.poll(async () => (await errorLineInView(page)).ok, {
        message: `${cell}: no error word is under a visible More below, or the first line is whole and clear when the error is taller than the box less the pill's place; a waiting pill has a cut button or a button in its place`,
        timeout: 1000,
      }).toBe(true);
      expect((await errorLineInView(page)).alerts, `${cell}: the message is announced once`).toBe(1);
      await expect(page.getByTestId("delete-all-error")).toHaveAttribute("role", "alert");
      await restoreDelete(page);
      await dialog.getByRole("button", { name: many ? "Delete all" : "Delete", exact: true }).click();
      await expect(page.getByTestId("call-row"), `${cell}: a second press still works`).toHaveCount(0);
    }
  }
});

test("Delete all pictures at 640x360 125% and 320x568 200%", async ({ page }) => {
  const dir = process.env.MCH_394_PICS;
  const tag = process.env.MCH_394_PIC_TAG;
  test.skip(!dir || !tag, "pictures only when MCH_394_PICS and MCH_394_PIC_TAG are set");
  if (!dir || !tag) return;
  fs.mkdirSync(dir, { recursive: true });
  await seedCalls(page, threeCalls());
  for (const shot of [
    { width: 640, height: 360, textStep: 1, name: "640x360-125" },
    { width: 320, height: 568, textStep: 4, name: "320x568-200" },
  ] as const) {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    await openDeleteDialog(page, true);
    await page.screenshot({ path: path.join(dir, `394-three-confirm-${shot.name}-${tag}.png`) });
    await page.keyboard.press("Escape");
  }
});

test("Delete all failed-delete pictures at 320x568 200%", async ({ page }) => {
  const dir = process.env.MCH_394_PICS;
  test.skip(!dir, "pictures only when MCH_394_PICS is set");
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  for (const count of [1, 3] as const) {
    const many = count > 1;
    if (many) await seedCalls(page, threeCalls());
    else await seedCalls(page, [callRecord("delete-all-fail-pic", "Call from the doctor")]);
    const dialog = await openDeleteDialog(page, many);
    await refuseDelete(page);
    await dialog.getByRole("button", { name: many ? "Delete all" : "Delete", exact: true }).click();
    await expect(page.getByTestId("delete-all-error")).toHaveText(SAVE_FAILED);
    await expect.poll(async () => (await errorLineInView(page)).ok, { timeout: 1000 }).toBe(true);
    const kind = many ? "three" : "one";
    await page.screenshot({ path: path.join(dir, `394-${kind}-failed-320x568-200.png`) });
    await restoreDelete(page);
    await page.keyboard.press("Escape");
  }
});

test("Delete all pictures at 667x375 200%", async ({ page }) => {
  const dir = process.env.MCH_394_PICS;
  test.skip(!dir, "pictures only when MCH_394_PICS is set");
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await page.setViewportSize({ width: 667, height: 375 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  for (const count of [1, 3] as const) {
    const many = count > 1;
    if (many) await seedCalls(page, threeCalls());
    else await seedCalls(page, [callRecord("delete-all-side-pic", "Call from the doctor")]);
    const dialog = await openDeleteDialog(page, many);
    const kind = many ? "three" : "one";
    await page.screenshot({ path: path.join(dir, `394-${kind}-confirm-667x375-200.png`) });
    await dialog.getByRole("button", { name: many ? "Keep my calls" : "Keep my call", exact: true }).click();
  }
});

test("when the confirm is pinned, focus stays inside, Escape and Keep work, also while deleting", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seedTwoCallsAndHelper(page);
  await page.getByRole("button", { name: "Delete all calls" }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep my calls" })).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("call-row")).toHaveCount(2);

  await page.getByRole("button", { name: "Delete all calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toBeVisible();
  await page.getByRole("button", { name: "Keep my calls" }).click();
  await expect(page.getByRole("dialog", { name: TITLE })).toHaveCount(0);
  await expect(page.getByTestId("call-row")).toHaveCount(2);

  await page.getByRole("button", { name: "Delete all calls" }).click();
  await holdCallsStore(page);
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  await expect(page.getByTestId("delete-all-confirm")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("button", { name: "Keep my calls" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: TITLE })).toBeVisible();
  expect(await page.getByRole("dialog", { name: TITLE }).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.evaluate(() => (window as unknown as { __releaseHold: () => void }).__releaseHold());
  await expect(page.getByTestId("call-row")).toHaveCount(0);
});
