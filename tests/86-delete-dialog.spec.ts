import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { messages } from "../lib/i18n";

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
  await page.goto(MY_CALLS);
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
  await page.getByTestId("call-more").click();
  await page.getByTestId("delete-call").click();
  const dialog = page.getByTestId("delete-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Hold the calls store: a read-write transaction kept alive, so the app's delete waits behind it
 *  until `window.__releaseHold()`. */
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

const OUT = path.join(__dirname, "..", "proof", "delete-dialog");
// Designer ruling (PR 181): at these sizes, both buttons show in full without scrolling the dialog.
const NO_SCROLL = ["360x700", "320x568"];
// Designer ruling (PR 181): the captures.
const CAPTURES = ["390x844-100", "360x700-200", "320x568-200"];

const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 360, height: 700 },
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
        expect(m.labelledBy, "named by the existing sentence").toBe("Delete this call? This can't be undone, so please be sure.");
        // The backdrop exists and is a tint, not transparent.
        expect(m.backdrop).not.toBe("rgba(0, 0, 0, 0)");
        expect(m.backdrop).not.toBe("transparent");
        expect(await focusedTestId(page), "focus on Keep it").toBe("delete-keep");
        // Both buttons are 44px or more, and their words aren't clipped.
        for (const id of ["delete-confirm", "delete-keep"]) {
          const b = await page.getByTestId(id).evaluate((el) => ({
            h: el.getBoundingClientRect().height,
            clipped: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
          }));
          expect(b.h, `${id} height`).toBeGreaterThanOrEqual(44);
          expect(b.clipped, `${id} words not clipped`).toBe(false);
        }
        // Designer ruling (PR 181): "Keep it" comes first, on top when the buttons stack.
        const order = await dialog.evaluate((el) => {
          const keep = el.querySelector('[data-testid="delete-keep"]')!;
          const del = el.querySelector('[data-testid="delete-confirm"]')!;
          const k = keep.getBoundingClientRect();
          const d = del.getBoundingClientRect();
          return {
            domFirst: !!(keep.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING),
            visuallyFirst: k.bottom <= d.top + 0.5 || (Math.abs(k.top - d.top) < 1 && k.right <= d.left + 0.5),
          };
        });
        expect(order.domFirst, "Keep it before Delete").toBe(true);
        expect(order.visuallyFirst, "Keep it left of, or above, Delete").toBe(true);
        const key = `${size.width}x${size.height}`;
        if (step === 4 && NO_SCROLL.includes(key)) {
          const fit = await dialog.evaluate((el) => {
            const d = el.getBoundingClientRect();
            const inside = (id: string) => {
              const r = el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
              return r.top >= d.top && r.bottom <= d.bottom && r.left >= d.left && r.right <= d.right;
            };
            return {
              scrolls: el.scrollHeight > el.clientHeight + 1,
              keepInside: inside("delete-keep"),
              deleteInside: inside("delete-confirm"),
            };
          });
          expect(fit.scrolls, "the dialog doesn't need to scroll").toBe(false);
          expect(fit.keepInside, "Keep it fully visible").toBe(true);
          expect(fit.deleteInside, "Delete fully visible").toBe(true);
        }
        if (contrast === "normal" && CAPTURES.includes(`${key}-${pct}`)) {
          fs.mkdirSync(OUT, { recursive: true });
          await page.screenshot({ path: path.join(OUT, `${key}-${pct}.png`) });
        }
        // #308: at 320x568 200% the French and Spanish delete buttons must be whole
        // on screen, or reachable, as they are in English.
        if (size.width === 320 && size.height === 568 && step === 4) {
          for (const lang of ["fr", "es"] as const) {
            await previewLang(page, lang);
            await seedSettings(page, { textStep: step, contrast });
            await page.goto(`${MY_CALLS}?lang=${lang}`);
            await waitForHydration(page);
            await page.evaluate(async (call) => {
              const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
              await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
              await db.putCall(call);
            }, { ...CALL, lang });
            await page.goto(`${APP}call?id=${CALL.id}&lang=${lang}`);
            await waitForHydration(page);
            await expect(page.getByTestId("verdict-card")).toBeVisible();
            const other = await openDialog(page);
            await expect(other).toContainText(messages(lang).summary.deleteConfirmText);
            const fit = await other.evaluate((el) => {
              const d = el.getBoundingClientRect();
              const vh = window.innerHeight;
              const vw = document.documentElement.clientWidth;
              const button = (id: string) => {
                const r = el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
                const whole = r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw && r.height >= 44;
                return { whole, top: r.top, bottom: r.bottom };
              };
              return {
                dialogOnScreen: d.top >= 0 && d.bottom <= vh && d.left >= 0 && d.right <= vw,
                scrolls: (() => {
                  const scroll = el.querySelector('[data-testid="delete-scroll"]') ?? el.querySelector('[class*="deleteDialogScroll"]') ?? el;
                  return scroll.scrollHeight > scroll.clientHeight + 1;
                })(),
                keep: button("delete-keep"),
                del: button("delete-confirm"),
              };
            });
            expect(fit.dialogOnScreen, `${lang} dialog on screen`).toBe(true);
            for (const [name, button] of [["keep", fit.keep], ["delete", fit.del]] as const) {
              if (button.whole) continue;
              expect(fit.scrolls, `${lang} ${name} reachable by scrolling the dialog`).toBe(true);
              await other.evaluate((el, id) => {
                el.querySelector(`[data-testid="${id}"]`)!.scrollIntoView({ block: "nearest" });
              }, name === "keep" ? "delete-keep" : "delete-confirm");
              const after = await page.getByTestId(name === "keep" ? "delete-keep" : "delete-confirm").evaluate((el) => {
                const r = el.getBoundingClientRect();
                return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= document.documentElement.clientWidth;
              });
              expect(after, `${lang} ${name} whole after scrolling`).toBe(true);
            }
          }
        }
      });
    }

test("Escape closes the dialog and focus goes back to Delete this call", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("delete-dialog")).toHaveCount(0);
  await expect.poll(() => focusedTestId(page)).toBe("call-more");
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
  await expect.poll(() => focusedTestId(page)).toBe("call-more");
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
  await expect(page).toHaveURL(/\/my-calls$/);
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

test("Delete is busy (aria-disabled, aria-busy, same box) while the delete is held", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  const button = page.getByTestId("delete-confirm");
  const before = await button.boundingBox();
  const words = await button.innerText();
  await holdCallsStore(page);
  await button.click();
  const samples: { disabled: string | null; busy: string | null; w: number; h: number; text: string }[] = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(100);
    samples.push(
      await button.evaluate((el: HTMLButtonElement) => {
        const r = el.getBoundingClientRect();
        return { disabled: el.getAttribute("aria-disabled"), busy: el.getAttribute("aria-busy"), w: r.width, h: r.height, text: el.innerText };
      }),
    );
  }
  for (const [i, s] of samples.entries()) {
    expect(s.disabled, `sample ${i}: aria-disabled`).toBe("true");
    expect(s.busy, `sample ${i}: aria-busy`).toBe("true");
    expect(s.text, `sample ${i}: same words`).toBe(words);
    expect(Math.abs(s.w - before!.width), `sample ${i}: same width`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(s.h - before!.height), `sample ${i}: same height`).toBeLessThanOrEqual(0.5);
  }
  await expect(button).toBeFocused();
  // V5 keeps a busy action in the focus order; a real repeated click is
  // still prevented by its event handler.
  expect(await button.evaluate(el => !el.dispatchEvent(new MouseEvent("click", {
    bubbles: true, cancelable: true, detail: 1,
  })))).toBe(true);
  await expect(page).toHaveURL(new RegExp(CALL.id));
  await page.evaluate(() => (window as unknown as { __releaseHold: () => void }).__releaseHold());
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("the browser closing the dialog mid-delete keeps the page in step, and the delete still finishes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  await holdCallsStore(page);
  await page.getByTestId("delete-confirm").click();
  await expect(page.getByTestId("delete-confirm")).toHaveAttribute("aria-busy", "true");
  // A close the page can't stop (as a repeated Escape is in Chromium).
  await page.getByTestId("delete-dialog").evaluate((el: HTMLDialogElement) => el.close());
  await expect(page.getByTestId("delete-dialog")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __releaseHold: () => void }).__releaseHold());
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("a failed delete keeps the dialog open with focus back on Delete", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSummary(page, { textStep: 0, contrast: "normal" });
  await openDialog(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.delete = () => {
      throw new Error("delete refused (test)");
    };
  });
  await page.getByTestId("delete-confirm").click();
  await expect(page.getByTestId("delete-confirm")).toBeEnabled();
  await expect(page.getByTestId("delete-confirm")).not.toHaveAttribute("aria-busy", "true");
  expect(await page.getByTestId("delete-dialog").evaluate((el) => el.matches(":modal"))).toBe(true);
  await expect.poll(() => focusedTestId(page)).toBe("delete-confirm");
  expect(page.url()).toContain(CALL.id);
  const kept = await page.evaluate(async (id) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return !!(await db.getCall(id));
  }, CALL.id);
  expect(kept, "the call is still saved").toBe(true);
});
