import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";

/**
 * Slice 59 (issue 180, review F4): renaming a call on the Summary has visible "Save changes" and
 * "Cancel". Enter saves, Escape cancels, tapping away does nothing, Save is busy while it saves,
 * focus returns to "Change name" and the new title is announced; a failed save keeps the box open
 * with the typed name and the error line. Built from slice 52 L3's F4 (88866a7) with the PM rulings.
 */

const RENAME_PROOF = path.join(__dirname, "..", "proof", "rename");

const CALL = {
  id: "rename-save-cancel",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 240,
  title: "Call from the bank",
  about: ["A question about a card"],
  notes: [],
  fullText: "Bank: We need to check your card.",
  verdict: "careful" as const,
  reasons: [{ quote: "check your card", why: "Banks don't ask that on a call." }],
  todoStates: { "Write down the number they called from": false },
  falseAlarm: false,
  hungUp: false,
};

async function seed(page: Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (record) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.putCall(record);
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "555-0100" });
  }, CALL);
}

async function openCall(page: Page): Promise<void> {
  await page.goto(`${APP}call?id=${CALL.id}`);
  await waitForHydration(page);
  await expect(page.getByTestId("call-summary")).toBeVisible();
}

async function startRename(page: Page): Promise<void> {
  await seed(page);
  await openCall(page);
  await page.getByTestId("call-more").click();
  await page.getByTestId("change-name").click();
  await expect(page.getByTestId("call-title-input")).toBeFocused();
}

/** Every IndexedDB write from now on fails (reads still work); restoreWrites undoes it. */
async function failWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __origTx?: IDBDatabase["transaction"] };
    const original = IDBDatabase.prototype.transaction;
    w.__origTx = original;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase["transaction"]>) {
      if (args[1] === "readwrite") throw new DOMException("Injected write failure", "QuotaExceededError");
      return original.apply(this, args);
    } as IDBDatabase["transaction"];
  });
}

async function restoreWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __origTx?: IDBDatabase["transaction"] };
    if (w.__origTx) IDBDatabase.prototype.transaction = w.__origTx;
  });
}

/** Readwrite transactions commit, but their "complete" is held until __releaseSave() is called. */
async function holdSaves(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __releaseSave?: () => void };
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    w.__releaseSave = release;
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

const activeTestId = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.tagName);

async function storedTitle(page: Page): Promise<string> {
  return page.evaluate(async (id) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return (await db.getCall(id))?.title;
  }, CALL.id);
}

test.describe("issue 180: Change name has Save changes and Cancel", () => {
  test("the box and both buttons show, 44px or more, focus in the box", async ({ page }) => {
    await startRename(page);
    const save = page.getByTestId("call-title-save");
    const cancel = page.getByTestId("call-title-cancel");
    await expect(save).toHaveText("Save changes");
    await expect(cancel).toHaveText("Cancel");
    for (const b of [save, cancel]) {
      const box = (await b.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByTestId("call-title-input")).toHaveValue(CALL.title);
  });

  test("Save changes saves; the box closes, focus is on Change name and the title is announced", async ({ page }) => {
    await startRename(page);
    await page.getByTestId("call-title-input").fill("Bank call about my card");
    await page.getByTestId("call-title-save").click();
    await expect(page.getByTestId("call-title")).toHaveText("Bank call about my card");
    await expect(page.getByTestId("call-title-input")).toHaveCount(0);
    await expect.poll(() => activeTestId(page)).toBe("call-more");
    const announce = page.getByTestId("call-title-announce");
    await expect(announce).toHaveAttribute("role", "status");
    // No new words: the region reads the title and nothing else.
    await expect(announce).toHaveText("Bank call about my card");
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-title")).toHaveText("Bank call about my card");
  });

  test("Enter saves too", async ({ page }) => {
    await startRename(page);
    await page.getByTestId("call-title-input").fill("Pharmacy refill");
    await page.getByTestId("call-title-input").press("Enter");
    await expect(page.getByTestId("call-title")).toHaveText("Pharmacy refill");
    await expect.poll(() => activeTestId(page)).toBe("call-more");
    expect(await storedTitle(page)).toBe("Pharmacy refill");
  });

  test("Escape cancels: the old name, the box closed, focus on Change name", async ({ page }) => {
    await startRename(page);
    await page.getByTestId("call-title-input").fill("Something else");
    await page.getByTestId("call-title-input").press("Escape");
    await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
    await expect(page.getByTestId("call-title-input")).toHaveCount(0);
    await expect.poll(() => activeTestId(page)).toBe("call-more");
    expect(await storedTitle(page)).toBe(CALL.title);
  });

  test("Cancel: the old name, the box closed, focus on Change name", async ({ page }) => {
    await startRename(page);
    await page.getByTestId("call-title-input").fill("Something else");
    await page.getByTestId("call-title-cancel").click();
    await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
    await expect(page.getByTestId("call-title-input")).toHaveCount(0);
    await expect.poll(() => activeTestId(page)).toBe("call-more");
    expect(await storedTitle(page)).toBe(CALL.title);
  });

  test("tapping elsewhere does nothing: the box stays open with the typed text, nothing saved", async ({ page }) => {
    await startRename(page);
    await page.getByTestId("call-title-input").fill("Typed but not saved");
    await page.getByTestId("call-facts").click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId("call-title-input")).toBeVisible();
    await expect(page.getByTestId("call-title-input")).toHaveValue("Typed but not saved");
    await expect(page.getByTestId("call-title-save")).toBeVisible();
    await expect(page.getByTestId("call-title-cancel")).toBeVisible();
    // Unchanged name, tapped away: still open too.
    await page.getByTestId("call-title-input").fill(CALL.title);
    await page.getByTestId("call-facts").click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId("call-title-input")).toBeVisible();
    expect(await storedTitle(page)).toBe(CALL.title);
  });

  test("an empty name: Save validates, and Enter keeps the old name", async ({ page }) => {
    await startRename(page);
    const input = page.getByTestId("call-title-input");
    await input.fill("");
    await expect(page.getByTestId("call-title-save")).toBeEnabled();
    await input.fill("   ");
    await expect(page.getByTestId("call-title-save")).toBeEnabled();
    await input.press("Enter");
    await expect(page.getByTestId("call-title-error")).toBeVisible();
    await expect(input).toBeFocused();
    await page.getByTestId("call-title-cancel").click();
    await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
    await expect.poll(() => activeTestId(page)).toBe("call-more");
    expect(await storedTitle(page)).toBe(CALL.title);
  });

  test("while saving, Save is busy (disabled, aria-busy, same words and size) every 100 ms", async ({ page }) => {
    await startRename(page);
    const save = page.getByTestId("call-title-save");
    const before = (await save.boundingBox())!;
    await page.getByTestId("call-title-input").fill("Held save");
    await holdSaves(page);
    await save.click();
    for (let i = 0; i < 10; i += 1) {
      const s = await page.evaluate(() => {
        const b = document.querySelector<HTMLButtonElement>('[data-testid="call-title-save"]');
        const input = document.querySelector<HTMLInputElement>('[data-testid="call-title-input"]');
        const r = b?.getBoundingClientRect();
        return {
          exists: !!b,
          disabled: b?.disabled || b?.getAttribute("aria-disabled") === "true",
          busy: b?.getAttribute("aria-busy"),
          text: b?.textContent,
          w: r?.width,
          h: r?.height,
          input: input?.value,
          readOnly: input?.readOnly,
          cancelDisabled: document.querySelector<HTMLButtonElement>('[data-testid="call-title-cancel"]')?.getAttribute("aria-disabled") === "true",
        };
      });
      expect(s.exists, `sample ${i}`).toBe(true);
      expect(s.disabled, `sample ${i}: disabled`).toBe(true);
      expect(s.busy, `sample ${i}: aria-busy`).toBe("true");
      expect(s.text, `sample ${i}: same words`).toBe("Save changes");
      expect(Math.abs(s.w! - before.width), `sample ${i}: same width`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(s.h! - before.height), `sample ${i}: same height`).toBeLessThanOrEqual(0.5);
      expect(s.input, `sample ${i}: same box`).toBe("Held save");
      expect(s.readOnly, `sample ${i}: the box is read-only`).toBe(true);
      expect(s.cancelDisabled, `sample ${i}: Cancel is disabled`).toBe(true);
      await page.waitForTimeout(100);
    }
    await page.evaluate(() => (window as unknown as { __releaseSave: () => void }).__releaseSave());
    await expect(page.getByTestId("call-title")).toHaveText("Held save");
    await expect.poll(() => activeTestId(page)).toBe("call-more");
  });

  test("a failed save keeps the box with the typed name and the error line; a retry works", async ({ page }) => {
    await startRename(page);
    await page.getByTestId("call-title-input").fill("Will not save");
    await failWrites(page);
    await page.getByTestId("call-title-save").click();
    const error = page.getByTestId("call-title-error");
    await expect(error).toHaveText("I couldn't save the new name — I'm sorry. Please try again.");
    await expect(error).toHaveAttribute("role", "alert");
    const input = page.getByTestId("call-title-input");
    await expect(input).toHaveValue("Will not save");
    await expect(input).toHaveAttribute("aria-describedby", (await error.getAttribute("id"))!);
    await expect(input).toHaveAttribute("aria-invalid", "true");
    const save = page.getByTestId("call-title-save");
    await expect(save).toBeEnabled();
    await expect(save).not.toHaveAttribute("aria-busy", /.*/);
    await restoreWrites(page);
    await save.click();
    await expect(page.getByTestId("call-title")).toHaveText("Will not save");
    await expect(page.getByTestId("call-title-error")).toHaveCount(0);
  });
});

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1180, height: 820 },
];

for (const size of SIZES)
  for (const step of [0, 4])
    for (const contrast of ["normal", "high"] as const) {
      const pct = step === 4 ? 200 : 100;
      test(`edit row ${size.width}x${size.height} ${pct}% ${contrast}: fits, no sideways scroll, no mid-word breaks`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await seedSettings(page, { textStep: step, contrast });
        await startRename(page);
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate((vw) => {
          const row = document.querySelector<HTMLElement>('[data-testid="call-title-edit"]')!;
          const over: string[] = [];
          for (const el of [row, ...Array.from(row.querySelectorAll<HTMLElement>("*"))]) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && (r.right > vw + 0.5 || r.left < -0.5)) over.push(`${el.tagName} ${el.dataset.testid ?? ""}`);
          }
          const rowFont = parseFloat(getComputedStyle(row).fontSize);
          const buttons = ["call-title-save", "call-title-cancel"].map((t) => {
            const b = document.querySelector<HTMLElement>(`[data-testid="${t}"]`)!;
            const r = b.getBoundingClientRect();
            return { t, w: r.width, h: r.height, font: parseFloat(getComputedStyle(b).fontSize) };
          });
          return { sideScroll: document.documentElement.scrollWidth - vw, over, rowFont, buttons };
        }, size.width);
        expect.soft(m.sideScroll, "no sideways scroll").toBeLessThanOrEqual(0);
        expect.soft(m.over, "nothing in the edit row past the edge").toEqual([]);
        for (const b of m.buttons) {
          expect.soft(b.h, `${b.t} at least 44px tall`).toBeGreaterThanOrEqual(44);
          expect.soft(b.w, `${b.t} at least 44px wide`).toBeGreaterThanOrEqual(44);
          expect.soft(b.font, `${b.t} text not shrunk`).toBeGreaterThanOrEqual(m.rowFont - 0.01);
        }
        expect.soft(await midWordBreaks(page), "no mid-word breaks").toEqual([]);
        if (size.width === 320 && step === 4) {
          // The error line fits too.
          await page.getByTestId("call-title-input").fill("Will not save");
          await failWrites(page);
          await page.getByTestId("call-title-save").click();
          await expect(page.getByTestId("call-title-error")).toBeVisible();
          const side = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect.soft(side, "no sideways scroll with the error").toBeLessThanOrEqual(0);
          expect.soft(await midWordBreaks(page), "no mid-word breaks with the error").toEqual([]);
        }
      });
    }

// Designer on PR 187: on a phone the name box is a textarea that grows to show the whole name
// (the start is never hidden); Enter saves and line breaks are never kept. iPad and wider: one line.
const LONG_NAME = 'Call from "Northern Ontario Regional Utilities billing office" about my account';
const PHONE_CASES = [
  { width: 390, height: 844, step: 0, pct: 100 },
  { width: 360, height: 700, step: 4, pct: 200 },
  { width: 320, height: 568, step: 4, pct: 200 },
];

/**
 * midWordBreaks can't see line breaks inside a textarea, so measure each word of the box's text
 * in the box's own font: every word must fit the box's content width, so wrapping only ever
 * happens between words.
 */
async function wordsTooWide(page: Page): Promise<string[]> {
  return page.getByTestId("call-title-input").evaluate((el: HTMLTextAreaElement) => {
    const cs = getComputedStyle(el);
    const content = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const probe = document.createElement("span");
    for (const prop of ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "wordSpacing", "fontStretch", "textTransform"] as const)
      (probe.style as unknown as Record<string, string>)[prop] = cs[prop];
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.whiteSpace = "pre";
    document.body.appendChild(probe);
    const wide: string[] = [];
    for (const word of el.value.split(/\s+/).filter(Boolean)) {
      probe.textContent = word;
      const w = probe.getBoundingClientRect().width;
      if (w > content + 0.5) wide.push(`${word} (${Math.round(w)}px > ${Math.round(content)}px)`);
    }
    probe.remove();
    return wide;
  });
}

async function boxMetrics(page: Page) {
  return page.getByTestId("call-title-input").evaluate((el: HTMLTextAreaElement) => ({
    tag: el.tagName,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    height: el.getBoundingClientRect().height,
    scrollLeft: el.scrollLeft,
    font: parseFloat(getComputedStyle(el).fontSize),
  }));
}

for (const c of PHONE_CASES)
  test(`phone ${c.width}x${c.height} ${c.pct}%: the name box grows, shows the start, Enter saves, no line breaks`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: c.width, height: c.height });
    await seedSettings(page, { textStep: c.step, contrast: "normal" });
    await startRename(page);
    const input = page.getByTestId("call-title-input");
    await input.fill("Bank");
    const short = await boxMetrics(page);
    expect(short.tag).toBe("TEXTAREA");
    await input.fill(LONG_NAME);
    await page.evaluate(() => document.fonts.ready);
    const long = await boxMetrics(page);
    // The start of the name shows: nothing scrolls sideways inside the box.
    expect(long.scrollWidth, "no horizontal scroll in the box").toBeLessThanOrEqual(long.clientWidth);
    expect(long.scrollLeft).toBe(0);
    // It grows to fit, with no vertical scroll bar.
    expect(long.height, "the box grows").toBeGreaterThan(short.height + 1);
    expect(long.scrollHeight, "no vertical scroll in the box").toBeLessThanOrEqual(long.clientHeight + 1);
    // No word is wider than the box, so none breaks mid-word (the per-word check sees inside it).
    expect(await wordsTooWide(page), "every word fits the box").toEqual([]);
    // The title's own size; below 400px capped at 40px (as PR 184 caps the title).
    await page.getByTestId("call-title-cancel").click();
    const titleFont = await page
      .getByTestId("call-title")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(long.font).toBeCloseTo(20 * (1+c.step*.25),0);
    await page.getByTestId("call-more").click();
    await page.getByTestId("change-name").click();
    await input.fill(LONG_NAME);
    fs.mkdirSync(RENAME_PROOF, { recursive: true });
    await page.getByTestId("call-title-edit").screenshot({ path: path.join(RENAME_PROOF, `edit-${c.width}x${c.height}-${c.pct}.png`) });
    // A pasted line break is removed.
    await input.fill("");
    await input.focus();
    await page.evaluate(() => {
      const el = document.querySelector<HTMLTextAreaElement>('[data-testid="call-title-input"]')!;
      const data = new DataTransfer();
      data.setData("text/plain", "Pharmacy\r\nrefill");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      // The browser's default paste isn't run for a synthetic event; insert as paste does.
      document.execCommand("insertText", false, "Pharmacy\r\nrefill");
    });
    await expect(input).toHaveValue("Pharmacy refill");
    await page.keyboard.insertText("\nnotes");
    await expect(input).not.toHaveValue(/[\r\n]/);
    // Enter saves, and adds no line.
    await input.fill("Pharmacy refill");
    await input.press("Enter");
    await expect(page.getByTestId("call-title")).toHaveText("Pharmacy refill");
    expect(await storedTitle(page)).toBe("Pharmacy refill");
  });

test("1180x820: the name box is still a one-line input", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await startRename(page);
  expect((await boxMetrics(page)).tag).toBe("INPUT");
});
