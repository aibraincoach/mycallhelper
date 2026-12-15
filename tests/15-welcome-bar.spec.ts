import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, proofPath, waitForHydration, writeProofText } from "./helpers";

// Slice 06: Welcome's buttons in a bar pinned to the bottom of the screen.
test.use({ returningVisitor: false });

const WELCOME = "/mycallhelper/welcome";
const EDIT = "/mycallhelper/welcome?mode=edit";

async function seed(page: Page, step: number, contrast: "normal" | "high", returning: boolean) {
  await page.addInitScript(
    ({ s, c, r }) => {
      try {
        window.localStorage.setItem("mch.settings", JSON.stringify({ textStep: s, contrast: c }));
        if (r) window.localStorage.setItem("mch.firstVisitDone", "1");
      } catch {
        // about:blank: storage access is denied; nothing to seed.
      }
    },
    { s: step, c: contrast, r: returning },
  );
}

/** Where the form buttons are at load, measured from the top of the page. */
async function buttonPositions(page: Page) {
  return page.evaluate(() => {
    const vh = window.innerHeight;
    const doc = document.documentElement.scrollHeight;
    const buttons = Array.from(document.querySelectorAll('[data-testid="helper-form"] button')).map((b) => {
      const r = b.getBoundingClientRect();
      return {
        name: (b as HTMLElement).innerText.trim(),
        topFromPageTop: Math.round(r.top + window.scrollY),
        inViewAtLoad: r.top >= 0 && r.bottom <= vh,
      };
    });
    const bar = document.querySelector('[data-testid="welcome-bar"]') as HTMLElement | null;
    return { viewportHeight: vh, pageHeight: doc, buttons, barHeight: bar ? Math.round(bar.getBoundingClientRect().height) : null };
  });
}

// Run with BAR_PHASE=before on main, and again (default "after") on this branch.
const PHASE = process.env.BAR_PHASE ?? "after";

test.describe("before/after positions", () => {
  for (const c of [
    { name: "ipad-landscape-1180x820-100", width: 1180, height: 820, step: 0 },
    { name: "phone-360x780-200", width: 360, height: 780, step: 4 },
  ]) {
    test(`${PHASE}: ${c.name}`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seed(page, c.step, "normal", false);
      await page.goto(WELCOME);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForHydration(page);
      const m = await buttonPositions(page);
      writeProofText(`${PHASE}-${c.name}.json`, JSON.stringify(m, null, 2));
      await page.screenshot({ path: proofPath(`${PHASE}-${c.name}.png`) }); // the viewport: what the person sees at load
      if (PHASE === "after") {
        for (const b of m.buttons) expect(b.inViewAtLoad, `${b.name} in view at load`).toBe(true);
      }
    });
  }
});

// ---- the 48-config matrix --------------------------------------------------
// 4 surfaces x 100/200% x contrast off/on x 3 states.

const SURFACES = [
  { name: "1180x820", width: 1180, height: 820 },
  { name: "820x1180", width: 820, height: 1180 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "360x780", width: 360, height: 780 },
];
const STATES = ["first-visit", "edit", "email-error"] as const;

const barNumbers: string[] = [];

for (const state of STATES) {
  for (const surface of SURFACES) {
    for (const step of [0, 4]) {
      for (const contrast of ["normal", "high"] as const) {
        const label = `${state}-${surface.name}-${step === 0 ? 100 : 200}-${contrast}`;
        test(`matrix: ${label}`, async ({ page }) => {
          await page.setViewportSize({ width: surface.width, height: surface.height });
          await seed(page, step, contrast, state === "edit");
          await page.goto(state === "edit" ? EDIT : WELCOME);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await waitForHydration(page);
          if (state === "email-error") {
            await page.getByLabel("Their name").fill("Sarah");
            await page.getByLabel("Their email").fill("not-an-email");
            await page.getByRole("button", { name: "Save and continue" }).click();
            await expect(page.getByTestId("email-error")).toBeVisible();
            await expect(page.getByLabel("Their email")).toBeFocused();
          }

          const m = await page.evaluate(() => {
            const vh = window.innerHeight;
            const vw = window.innerWidth;
            const bar = document.querySelector('[data-testid="welcome-bar"]') as HTMLElement;
            const barRect = bar.getBoundingClientRect();
            const buttons = Array.from(bar.querySelectorAll("button")).map((b) => {
              const r = b.getBoundingClientRect();
              return { name: (b as HTMLElement).innerText.trim(), w: r.width, h: r.height, inView: r.top >= 0 && r.bottom <= vh + 0.5 && r.left >= 0 && r.right <= vw + 0.5 };
            });
            const targets = Array.from(document.querySelectorAll("button, a, input"))
              .filter((el) => el.getClientRects().length > 0)
              .map((el) => { const r = el.getBoundingClientRect(); return { name: (el as HTMLElement).innerText?.trim() || (el as HTMLInputElement).name || el.tagName, w: r.width, h: r.height }; });
            // Clipping: any element wider than its box in the bar or the form.
            const clipped = Array.from(document.querySelectorAll(".welcome-bar *, .welcome *"))
              .filter((el) => (el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1 && getComputedStyle(el).overflowX !== "visible")
              .map((el) => el.tagName);
            const err = document.querySelector('[data-testid="email-error"]');
            const errRect = err?.getBoundingClientRect();
            const field = document.activeElement as HTMLElement | null;
            const fieldRect = field?.getBoundingClientRect();
            return {
              vh,
              scrollWidth: document.documentElement.scrollWidth,
              vw,
              barHeight: barRect.height,
              barTop: barRect.top,
              buttons,
              targets,
              clipped,
              error: errRect ? { top: errRect.top, bottom: errRect.bottom } : null,
              focused: fieldRect ? { top: fieldRect.top, bottom: fieldRect.bottom } : null,
            };
          });

          expect(m.scrollWidth, "no horizontal scroll").toBeLessThanOrEqual(m.vw);
          for (const b of m.buttons) expect.soft(b.inView, `${b.name} fully in view`).toBe(true);
          for (const t of m.targets) {
            expect.soft(t.w, `${t.name} width`).toBeGreaterThanOrEqual(44);
            expect.soft(t.h, `${t.name} height`).toBeGreaterThanOrEqual(44);
          }
          expect.soft(m.clipped, "clipped elements").toEqual([]);
          expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);
          if (state === "email-error") {
            // The error and the focused field sit above the bar, not behind it.
            expect(m.error).not.toBeNull();
            expect.soft(m.error!.bottom, "email error above the bar").toBeLessThanOrEqual(m.barTop + 0.5);
            expect.soft(m.error!.top, "email error on screen").toBeGreaterThanOrEqual(0);
            expect.soft(m.focused!.top, "focused field on screen").toBeGreaterThanOrEqual(0);
          }
          if (surface.name === "360x780" && step === 4) {
            // SPEC req 5: the bar at most 35% of 780. Recorded either way; the
            // plan says report, don't shrink text.
            barNumbers.push(`${label}: bar ${Math.round(m.barHeight)}px = ${((m.barHeight / 780) * 100).toFixed(1)}% of 780, ${((m.barHeight / 700) * 100).toFixed(1)}% of 700 visible`);
          }
          await page.screenshot({ path: proofPath(`matrix-${label}.png`) });
        });
      }
    }
  }
}

test.afterAll(() => {
  if (barNumbers.length) writeProofText("phone-200-bar-height.txt", barNumbers.join("\n"));
});

// ---- errors with the bar present ----------------------------------------

test("errors: the save failure is shown above the bar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seed(page, 4, "normal", false);
  await page.goto(WELCOME);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await waitForHydration(page);
  await page.evaluate(() => {
    const fail = () => { throw new DOMException("Forced failure for the test", "QuotaExceededError"); };
    IDBObjectStore.prototype.put = fail as typeof IDBObjectStore.prototype.put;
  });
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save and continue" }).click();
  const saveError = page.getByTestId("save-error");
  await expect(saveError).toHaveText("Couldn't save. Try again");
  await expect(saveError).toHaveAttribute("role", "alert");
  const pos = await page.evaluate(() => {
    const e = document.querySelector('[data-testid="save-error"]')!.getBoundingClientRect();
    const b = document.querySelector('[data-testid="welcome-bar"]')!.getBoundingClientRect();
    return { errTop: e.top, errBottom: e.bottom, barTop: b.top };
  });
  expect(pos.errTop).toBeGreaterThanOrEqual(0);
  expect(pos.errBottom).toBeLessThanOrEqual(pos.barTop + 0.5);
  await page.screenshot({ path: proofPath("error-save-failure-phone-200.png") });
});

test("errors: the email error is shown above the bar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seed(page, 4, "normal", false);
  await page.goto(WELCOME);
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("not-an-email");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByTestId("email-error")).toHaveText("Please check the email address.");
  await expect(page.getByTestId("email-error")).toHaveAttribute("role", "alert");
  await expect(page.getByLabel("Their email")).toBeFocused();
  await page.screenshot({ path: proofPath("error-email-phone-200.png") });
});

// ---- keyboard ------------------------------------------------------------

async function tabSequence(page: Page, count: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press("Tab");
    seen.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return "(page: focus left the controls)";
        const label = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null;
        return `${el.tagName.toLowerCase()}: ${label ?? el.innerText?.trim() ?? ""}`;
      }),
    );
  }
  return seen;
}

test("tab order: fields, then the bar's buttons; the bar is a labelled region", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);
  await expect(page.getByRole("region", { name: "Welcome actions" })).toBeVisible();
  const first = await tabSequence(page, 8);
  // Top-bar readability controls come first, then the fields, then the bar.
  const formPart = first.filter((s) => !/Smallest|Smaller|Bigger|Biggest|High contrast/.test(s));
  expect(formPart.slice(0, 5)).toEqual([
    "input: Their name",
    "input: Their email",
    "input: Their phone number (optional)",
    "button: Save and continue",
    "button: Skip for now",
  ]);

  await page.evaluate(() => localStorage.setItem("mch.firstVisitDone", "1"));
  await page.goto(EDIT);
  await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
  const edit = await tabSequence(page, 9);
  const editForm = edit.filter((s) => !/Smallest|Smaller|Bigger|Biggest|High contrast|My calls/.test(s));
  expect(editForm.slice(0, 4)).toEqual([
    "input: Their name",
    "input: Their email",
    "input: Their phone number (optional)",
    "button: Save changes",
  ]);
  writeProofText("tab-order.txt", ["First visit:", ...first, "", "Edit mode:", ...edit].join("\n"));
});

// ---- SPEC req 5: the 35% limit on the phone at 200% ---------------------
// PM decision (15:29Z): on phones at 175%+ the bar's button labels stop
// growing at 150%, like the STOP word. The labels stay full and the targets
// stay >= 44x44; nothing else changes size.
for (const contrast of ["normal", "high"] as const) {
  for (const step of [3, 4]) {
    test(`req 5: bar at most 35% of 780 on the phone at ${step === 3 ? 175 : 200}%, contrast ${contrast}`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await seed(page, step, contrast, false);
      await page.goto(WELCOME);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForHydration(page);
      const m = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="welcome-bar"]') as HTMLElement;
        const buttons = Array.from(bar.querySelectorAll("button")).map((b) => {
          const r = b.getBoundingClientRect();
          return { label: (b as HTMLElement).innerText.replace(/\s+/g, " ").trim(), w: r.width, h: r.height, fontPx: parseFloat(getComputedStyle(b).fontSize) };
        });
        const body = parseFloat(getComputedStyle(document.body).fontSize);
        return { bar: bar.getBoundingClientRect().height, buttons, body };
      });
      writeProofText(
        `req5-phone-${step === 3 ? 175 : 200}-${contrast}.txt`,
        `bar ${Math.round(m.bar)}px = ${((m.bar / 780) * 100).toFixed(1)}% of 780, ${((m.bar / 700) * 100).toFixed(1)}% of 700 visible\n` +
          `body text ${m.body}px; button labels ${m.buttons.map((b) => `"${b.label}" ${b.fontPx}px, ${Math.round(b.w)}x${Math.round(b.h)}`).join("; ")}\n`,
      );
      // Labels in full, at 150% (33px), targets >= 44.
      expect(m.buttons.map((b) => b.label)).toEqual(["Save and continue", "Skip for now"]);
      for (const b of m.buttons) {
        expect(b.fontPx).toBeCloseTo(22 * 1.5, 0);
        expect(b.w).toBeGreaterThanOrEqual(44);
        expect(b.h).toBeGreaterThanOrEqual(44);
      }
      // Only the bar's buttons are capped: body text is still at its step.
      expect(m.body).toBeCloseTo(22 * (step === 3 ? 1.75 : 2), 0);
      expect(m.bar).toBeLessThanOrEqual(780 * 0.35);
    });
  }
}

// ---- focus never lands under either bar ---------------------------------
// Reviewer's finding: Shift+Tab could put a field under the sticky top bar.
// From the bottom of the page, Shift+Tab moves focus up into fields the
// browser must scroll back to; each must sit fully between the two bars.
for (const contrast of ["normal", "high"] as const) {
  test(`focus: Shift+Tab at 360x780, 200%, contrast ${contrast}, lands every field between the bars`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seed(page, 4, contrast, false);
    await page.goto(WELCOME);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await waitForHydration(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByRole("button", { name: "Skip for now" }).focus();
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press("Shift+Tab");
      const m = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const r = el.getBoundingClientRect();
        const top = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect();
        const bottom = document.querySelector('[data-testid="welcome-bar"]')!.getBoundingClientRect();
        const label = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null;
        return { name: label ?? el.innerText.trim(), tag: el.tagName, top: r.top, bottom: r.bottom, topBarBottom: top.bottom, bottomBarTop: bottom.top };
      });
      seen.push(m.name);
      if (m.tag === "INPUT") {
        expect.soft(m.top, `${m.name}: top below the top bar`).toBeGreaterThanOrEqual(m.topBarBottom - 0.5);
        expect.soft(m.bottom, `${m.name}: bottom above the Welcome bar`).toBeLessThanOrEqual(m.bottomBarTop + 0.5);
      }
    }
    expect(seen).toEqual(["Save and continue", "Their phone number (optional)", "Their email", "Their name"]);
  });
}
