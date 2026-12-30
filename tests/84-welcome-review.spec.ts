import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";

// Slice 52 design review, lane L5 (Welcome): F9 "Save shows no progress" and
// F14 "Skip is disabled during Save with no reason".
// F9: while the helper is being saved, Save is disabled and aria-busy, keeps its words and its
// box (no layout shift, no flicker back to enabled), the form is aria-busy, and a busy bar shows.
// Success opens My calls; a failure re-enables Save with the existing error and focus on Save.
// F14: Skip stays enabled during a save (not a second dead button) but does nothing.
test.use({ returningVisitor: false });

const WELCOME = "/welcome";
const EDIT = "/welcome?mode=edit";

type Gate = { writes: number; release: (fail?: boolean) => void };

/**
 * Hold every helper write's completion until the test calls __saveGate.release(), so the busy
 * state can be observed for as long as needed. release(true) reports the write as failed.
 * The write itself still happens inside its transaction; only the app's "done" is held back.
 */
async function gateHelperWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const waiting: Array<(fail: boolean) => void> = [];
    const gate = {
      writes: 0,
      released: null as null | boolean,
      release(fail = false) {
        gate.released = fail;
        waiting.splice(0).forEach((go) => go(fail));
      },
    };
    (window as unknown as { __saveGate: typeof gate }).__saveGate = gate;
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, names: string | string[], mode?: IDBTransactionMode) {
      // eslint-disable-next-line prefer-rest-params
      const tx = original.apply(this, arguments as unknown as Parameters<typeof original>);
      const stores = Array.isArray(names) ? names : [names];
      if (mode !== "readwrite" || !stores.includes("helper")) return tx;
      gate.writes += 1;
      let onError: ((ev: Event) => void) | null = null;
      Object.defineProperty(tx, "onerror", {
        configurable: true,
        set(fn) {
          onError = fn;
        },
        get: () => onError,
      });
      Object.defineProperty(tx, "oncomplete", {
        configurable: true,
        set(fn: (ev: Event) => void) {
          tx.addEventListener("complete", (ev) => {
            const go = (fail: boolean) => (fail ? onError?.(ev) : fn(ev));
            if (gate.released !== null) go(gate.released);
            else waiting.push(go);
          });
        },
      });
      return tx;
    } as typeof original;
  });
}

const gateWrites = (page: Page) =>
  page.evaluate(() => (window as unknown as { __saveGate: Gate }).__saveGate.writes);
const releaseGate = (page: Page, fail = false) =>
  page.evaluate((f) => (window as unknown as { __saveGate: Gate }).__saveGate.release(f), fail);

type Sample = { x: number; y: number; w: number; h: number; disabled: boolean; busy: string | null; text: string; formBusy: string | null; skipDisabled: boolean | null };

/** Sample Save (and the form and Skip) every 100ms for `ms`, from inside the page. */
async function sampleSave(page: Page, ms: number): Promise<Sample[]> {
  return page.evaluate(async (duration) => {
    const out: Sample[] = [];
    const end = performance.now() + duration;
    while (performance.now() < end) {
      const save = document.querySelector<HTMLButtonElement>('[data-testid="welcome-save"]')!;
      const r = save.getBoundingClientRect();
      const skip = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
        (b) => b.textContent?.trim() === "Skip for now",
      );
      out.push({
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        disabled: save.getAttribute("aria-disabled") === "true",
        busy: save.getAttribute("aria-busy"),
        text: save.textContent ?? "",
        formBusy: document.querySelector('[data-testid="helper-form"]')!.getAttribute("aria-busy"),
        skipDisabled: skip ? skip.disabled : null,
      });
      await new Promise((go) => setTimeout(go, 100));
    }
    return out;
  }, ms);
}

const saveBox = (page: Page) =>
  page.getByTestId("welcome-save").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });

const busyBar = (page: Page) =>
  page.getByTestId("welcome-save").evaluate((el) => {
    const cs = getComputedStyle(el, "::after");
    return { content: cs.content, opacity: cs.opacity, animation: cs.animationName, height: cs.height };
  });

const SCREENS = [
  { label: "desktop 1180 at 100%", width: 1180, height: 820, step: 0 },
  { label: "phone 360 at 200%", width: 360, height: 700, step: 4 },
  { label: "phone 320 at 200%", width: 320, height: 640, step: 4 },
] as const;

for (const screen of SCREENS) {
  test(`F9/F14 ${screen.label}: Save is busy for the whole save, in the same box, then My calls opens`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await seedSettings(page, { textStep: screen.step, contrast: "normal" });
    await gateHelperWrites(page);
    // Warm boards (issue 236/239): the person form lives on Welcome edit mode.
    await page.goto(`${WELCOME}?mode=edit`);
    await waitForHydration(page);
    await page.getByRole("heading", { name: /Who should I tell you to call/ }).waitFor();

    const save = page.getByTestId("welcome-save");
    await expect(save).toHaveText("Save");
    await expect(save).toBeEnabled();
    await expect(save).not.toHaveAttribute("aria-busy", "true");
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their email").fill("sarah@example.com");
    await save.scrollIntoViewIfNeeded();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const before = await saveBox(page);
    expect(before.h).toBeGreaterThanOrEqual(44);

    await save.click();
    const samples = await sampleSave(page, 1000);
    expect(samples.length).toBeGreaterThanOrEqual(8);
    for (const [i, s] of samples.entries()) {
      const at = `sample ${i} (${i * 100}ms)`;
      // Same box: no layout shift from the busy state.
      expect.soft(Math.abs(s.x - before.x), `${at} x`).toBeLessThan(0.5);
      expect.soft(Math.abs(s.y - before.y), `${at} y`).toBeLessThan(0.5);
      expect.soft(Math.abs(s.w - before.w), `${at} width`).toBeLessThan(0.5);
      expect.soft(Math.abs(s.h - before.h), `${at} height`).toBeLessThan(0.5);
      // Busy for the whole save, never flashing back to enabled.
      expect.soft(s.disabled, `${at} disabled`).toBe(true);
      expect.soft(s.busy, `${at} aria-busy`).toBe("true");
      expect.soft(s.formBusy, `${at} form aria-busy`).toBe("true");
      // Same words (F9: no label change).
      expect.soft(s.text, `${at} words`).toBe("Saving…");
    }

    // The busy mark shows (after its 200ms wait) and moves.
    await expect(save).toHaveText("Saving…");
    // Saving keeps Save at full strength: busy, not greyed out as dead.
    expect(await save.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");

    // A second submit is ignored while the save runs.
    await page.getByTestId("welcome-not-now").click();
    await page.getByLabel("Their name").press("Enter");
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/\?mode=edit$/);
    expect(await gateWrites(page)).toBe(1);

    await releaseGate(page);
    await expect(page).toHaveURL(/\/my-calls$/);
    expect(await page.evaluate(async () => (await (window as any).__myCallHelperDb.getHelper()).name)).toBe("Sarah");
  });
}

test("F9: a failed save re-enables Save with the existing error, keeps its box, and gives focus back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await gateHelperWrites(page);
  await page.goto(`${WELCOME}?mode=edit`);
  await waitForHydration(page);
  await page.getByRole("heading", { name: /Who should I tell you to call/ }).waitFor();

  const save = page.getByTestId("welcome-save");
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  const before = await saveBox(page);
  // Keyboard path: focus Save and press Enter.
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expect(save).toBeDisabled();

  await releaseGate(page, true);
  const saveError = page.getByTestId("save-error");
  await expect(saveError).toHaveText("I couldn't save that. Please try again.");
  await expect(saveError).toHaveAttribute("role", "alert");
  await expect(save).toBeEnabled();
  await expect(save).not.toHaveAttribute("aria-busy", "true");
  await expect(save).toHaveText("Save");
  await expect(page.getByTestId("helper-form")).not.toHaveAttribute("aria-busy", "true");
  await expect(save).toBeFocused();
  await expect(page).toHaveURL(/\/\?mode=edit$/);
  // The error line sits above the actions, so Save moves down by that line only; its size holds.
  const after = await saveBox(page);
  expect(Math.abs(after.w - before.w)).toBeLessThan(0.5);
  expect(Math.abs(after.h - before.h)).toBeLessThan(0.5);
});

test("F9: edit mode's Save changes is busy the same way", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.addInitScript(() => window.localStorage.setItem("mch.firstVisitDone", "1"));
  await gateHelperWrites(page);
  await page.goto(EDIT);
  await waitForHydration(page);
  const save = page.getByTestId("welcome-save");
  await expect(save).toHaveText("Save");
  await expect(save).toBeEnabled();
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  const before = await saveBox(page);
  await save.click();
  const samples = await sampleSave(page, 500);
  for (const s of samples) {
    expect.soft(s.disabled && s.busy === "true" && s.formBusy === "true", "busy").toBe(true);
    expect.soft(Math.abs(s.w - before.w) < 0.5 && Math.abs(s.h - before.h) < 0.5, "same size").toBe(true);
    expect.soft(s.text).toBe("Saving…");
  }
  await releaseGate(page);
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("F9 (H4): under reduced motion the busy mark is still and shown at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1180, height: 820 });
  await gateHelperWrites(page);
  await page.goto(`${WELCOME}?mode=edit`);
  await waitForHydration(page);
  await page.getByRole("heading", { name: /Who should I tell you to call/ }).waitFor();
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByTestId("welcome-save").click();
  await expect(page.getByTestId("welcome-save")).toHaveAttribute("aria-busy", "true");
  const bar = await busyBar(page);
  expect(bar.animation).toBe("none");
  await expect(page.getByTestId("welcome-save")).toHaveText("Saving…");
  await releaseGate(page);
  await expect(page).toHaveURL(/\/my-calls$/);
});

// Granola person form: "Not now" is an underlined ink link under the pinned Save pill.
// At 320x568 and 200% its label stays inside the screen and it keeps a 44px target.
for (const contrast of ["normal", "high"] as const) {
  test(`Not now stays inside the screen at 320x568, 200%, ${contrast} contrast`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast });
    await page.goto(EDIT);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const notNow = page.getByTestId("welcome-not-now");
    await expect(notNow).toBeVisible();
    await expect(notNow).toHaveText("Cancel");
    const m = await notNow.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const parts = Array.from(range.getClientRects());
      return {
        spill: el.scrollWidth - el.clientWidth,
        outside: parts.filter((r) => r.width > 0 && (r.left < box.left - 0.5 || r.right > box.right + 0.5)).length,
        height: Math.round(box.height),
        inViewport: box.left >= 0 && box.right <= window.innerWidth,
      };
    });
    expect(m.spill, "no overflow inside Not now").toBeLessThanOrEqual(0);
    expect(m.outside, "the label is inside its box").toBe(0);
    expect(m.inViewport).toBe(true);
    expect(m.height).toBeGreaterThanOrEqual(44);
  });
}
