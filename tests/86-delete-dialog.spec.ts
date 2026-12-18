import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

// Slice 58 (issue 179, slice 52 F6): the Summary's delete confirmation is a real modal. It opens
// centred and fully on screen at every size, takes focus on "Keep it", Escape and "Keep it" give
// focus back to "Delete this call", the page behind is dimmed, Delete is busy while the delete
// runs, and after a delete Back doesn't land on the deleted call.

const CALL = {
  id: "delete-dialog-call",
  // Within the last 24 h, so the summary looks as it does right after a call.
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 360,
  title: 'Call from "the phone company"',
  about: ["Said the account would be cut off today."],
  notes: [],
  fullText: "Caller: your account will be cut off today.",
  verdict: "careful" as const,
  reasons: [{ quote: "cut off today", why: "Real companies don't rush you like this." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

async function openSummary(page: Page, settings: { textStep: number; contrast: "normal" | "high" }) {
  await seedSettings(page, settings);
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async (call) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall(call);
  }, CALL);
  await page.goto(`${APP}call?id=${CALL.id}`);
  await waitForHydration(page);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function openDialog(page: Page) {
  await page.getByTestId("delete-call").click();
  const dialog = page.getByTestId("delete-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

const focusedTestId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);

const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
  { width: 1180, height: 820 },
];

for (const size of SIZES)
  for (const step of [0, 4])
    for (const contrast of ["normal", "high"] as const) {
      const pct = step === 4 ? 200 : 100;
      test(`${size.width}x${size.height} ${pct}% ${contrast}: the dialog opens centred, modal, fully on screen, focus on Keep it`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await openSummary(page, { textStep: step, contrast });
        const dialog = await openDialog(page);
        const m = await dialog.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const backdrop = getComputedStyle(el, "::backdrop").backgroundColor;
          return {
            modal: el.matches(":modal"),
            top: r.top,
            left: r.left,
            bottom: r.bottom,
            right: r.right,
            cx: r.left + r.width / 2,
            cy: r.top + r.height / 2,
            vw: document.documentElement.clientWidth,
            vh: window.innerHeight,
            labelledBy: document.getElementById(el.getAttribute("aria-labelledby") ?? "")?.textContent ?? null,
            backdrop,
          };
        });
        expect(m.modal, "opened with showModal()").toBe(true);
        expect(m.top, "top inside the screen").toBeGreaterThanOrEqual(0);
        expect(m.left, "left inside the screen").toBeGreaterThanOrEqual(0);
        expect(m.bottom, "bottom inside the screen").toBeLessThanOrEqual(m.vh);
        expect(m.right, "right inside the screen").toBeLessThanOrEqual(m.vw);
        expect(Math.abs(m.cx - m.vw / 2), "centred across").toBeLessThanOrEqual(2);
        expect(Math.abs(m.cy - m.vh / 2), "centred down").toBeLessThanOrEqual(2);
        expect(m.labelledBy, "named by the existing sentence").toBe("Delete this call? You can't undo this.");
        // The backdrop exists and is a tint, not transparent.
        expect(m.backdrop).not.toBe("rgba(0, 0, 0, 0)");
        expect(m.backdrop).not.toBe("transparent");
        expect(await focusedTestId(page), "focus on Keep it").toBe("delete-keep");
        // Both buttons are 44px or more.
        for (const id of ["delete-confirm", "delete-keep"]) {
          const box = await page.getByTestId(id).boundingBox();
          expect(box!.height, `${id} height`).toBeGreaterThanOrEqual(44);
        }
      });
    }

test("Escape closes the dialog and focus goes back to Delete this call", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("delete-dialog")).toHaveCount(0);
  await expect.poll(() => focusedTestId(page)).toBe("delete-call");
  // It opens again after an Escape.
  await openDialog(page);
  expect(await focusedTestId(page)).toBe("delete-keep");
});

test("Keep it closes the dialog and focus goes back to Delete this call", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  await page.getByTestId("delete-keep").click();
  await expect(page.getByTestId("delete-dialog")).toHaveCount(0);
  await expect.poll(() => focusedTestId(page)).toBe("delete-call");
});

test("Tab stays inside the open dialog", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() => {
      const a = document.activeElement;
      // Chromium may pass focus to the browser chrome between the two buttons; never to the page behind.
      return !a || a === document.body || !!a.closest("dialog");
    });
    expect(inside, `Tab ${i + 1} stays in the dialog`).toBe(true);
  }
});

test("Delete goes to My calls and Back doesn't land on the deleted call", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  await page.getByTestId("delete-confirm").click();
  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByTestId("my-calls-screen")).toBeVisible();
  const count = await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return (await db.getAllCalls()).length;
  });
  expect(count).toBe(0);
  await page.goBack();
  await waitForHydration(page);
  expect(page.url()).not.toContain(CALL.id);
  await expect(page.getByTestId("call-not-found")).toHaveCount(0);
});

test("Delete is busy (disabled, aria-busy, same box) while the delete is held", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  const button = page.getByTestId("delete-confirm");
  const before = await button.boundingBox();
  const words = await button.innerText();
  // Hold the calls store: a read-write transaction kept alive, so the app's delete waits behind it.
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
  await button.click();
  const samples: { disabled: boolean; busy: string | null; w: number; h: number; text: string }[] = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(100);
    samples.push(
      await button.evaluate((el: HTMLButtonElement) => {
        const r = el.getBoundingClientRect();
        return { disabled: el.disabled, busy: el.getAttribute("aria-busy"), w: r.width, h: r.height, text: el.innerText };
      }),
    );
  }
  for (const [i, s] of samples.entries()) {
    expect(s.disabled, `sample ${i}: disabled`).toBe(true);
    expect(s.busy, `sample ${i}: aria-busy`).toBe("true");
    expect(s.text, `sample ${i}: same words`).toBe(words);
    expect(Math.abs(s.w - before!.width), `sample ${i}: same width`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(s.h - before!.height), `sample ${i}: same height`).toBeLessThanOrEqual(0.5);
  }
  await expect(page).toHaveURL(new RegExp(CALL.id));
  await page.evaluate(() => (window as unknown as { __releaseHold: () => void }).__releaseHold());
  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
});
