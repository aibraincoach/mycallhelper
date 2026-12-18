import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, proofPath, waitForHydration, writeProofText } from "./helpers";

// Slice 14 Welcome: action buttons live inside the helper card (designer artboard).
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
    const actions = document.querySelector('[data-testid="welcome-actions"]') as HTMLElement | null;
    const buttons = Array.from(document.querySelectorAll('[data-testid="helper-form"] button')).map((b) => {
      const r = b.getBoundingClientRect();
      return {
        name: (b as HTMLElement).innerText.trim(),
        topFromPageTop: Math.round(r.top + window.scrollY),
        inViewAtLoad: r.top >= 0 && r.bottom <= vh,
      };
    });
    return {
      viewportHeight: vh,
      pageHeight: doc,
      buttons,
      actionsHeight: actions ? Math.round(actions.getBoundingClientRect().height) : null,
    };
  });
}

const PHASE = process.env.BAR_PHASE ?? "after";

test.describe("before/after positions", () => {
  for (const c of [
    { name: "ipad-landscape-1180x820-100", width: 1180, height: 820, step: 0, expectInView: true },
    { name: "phone-360x780-200", width: 360, height: 780, step: 4, expectInView: true },
  ]) {
    test(`${PHASE}: ${c.name}`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seed(page, c.step, "normal", false);
      await page.goto(WELCOME);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForHydration(page);
      const m = await buttonPositions(page);
      writeProofText(`${PHASE}-${c.name}.json`, JSON.stringify(m, null, 2));
      await page.screenshot({ path: proofPath(`${PHASE}-${c.name}.png`) });
      if (PHASE === "after" && c.expectInView) {
        // Slice 32 (#88): on a phone only "Skip for now" is pinned; "Save and continue" ends the form.
        for (const b of m.buttons)
          if (c.width >= 500 || b.name === "Skip for now") expect(b.inViewAtLoad, `${b.name} in view at load`).toBe(true);
      }
    });
  }
});

const SURFACES = [
  { name: "1180x820", width: 1180, height: 820 },
  { name: "820x1180", width: 820, height: 1180 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "360x780", width: 360, height: 780 },
];
const STATES = ["first-visit", "edit", "email-error"] as const;

const phoneButtonNotes: string[] = [];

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
            const actions = document.querySelector('[data-testid="welcome-actions"]') as HTMLElement;
            const actionsRect = actions.getBoundingClientRect();
            const buttons = Array.from(actions.querySelectorAll("button")).map((b) => {
              const r = b.getBoundingClientRect();
              return {
                name: (b as HTMLElement).innerText.trim(),
                w: r.width,
                h: r.height,
                top: r.top,
                inView: r.top >= 0 && r.bottom <= vh + 0.5 && r.left >= 0 && r.right <= vw + 0.5,
              };
            });
            const targets = Array.from(document.querySelectorAll("button, a, input"))
              .filter((el) => el.getClientRects().length > 0)
              .map((el) => {
                const r = el.getBoundingClientRect();
                return {
                  name: (el as HTMLElement).innerText?.trim() || (el as HTMLInputElement).name || el.tagName,
                  w: r.width,
                  h: r.height,
                };
              });
            const clipped = Array.from(document.querySelectorAll('[data-testid="helper-form"] *'))
              .filter((el) => {
                if (el.tagName === "INPUT") return false;
                const node = el as HTMLElement;
                return node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== "visible";
              })
              .map((el) => el.tagName);
            const err = document.querySelector('[data-testid="email-error"]');
            const errRect = err?.getBoundingClientRect();
            const field = document.activeElement as HTMLElement | null;
            const fieldRect = field?.getBoundingClientRect();
            return {
              vh,
              scrollWidth: document.documentElement.scrollWidth,
              vw,
              actionsTop: actionsRect.top,
              actionsHeight: actionsRect.height,
              buttons,
              targets,
              clipped,
              error: errRect ? { top: errRect.top, bottom: errRect.bottom } : null,
              focused: fieldRect ? { top: fieldRect.top, bottom: fieldRect.bottom } : null,
            };
          });

          expect(m.scrollWidth, "no horizontal scroll").toBeLessThanOrEqual(m.vw);
          for (const t of m.targets) {
            expect.soft(t.w, `${t.name} width`).toBeGreaterThanOrEqual(44);
            expect.soft(t.h, `${t.name} height`).toBeGreaterThanOrEqual(44);
          }
          expect.soft(m.clipped, "clipped elements").toEqual([]);
          expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);
          if (state === "email-error") {
            expect(m.error).not.toBeNull();
            expect.soft(m.error!.bottom, "email error above actions").toBeLessThanOrEqual(m.actionsTop + 0.5);
            expect.soft(m.error!.top, "email error on screen").toBeGreaterThanOrEqual(0);
            expect.soft(m.focused!.top, "focused field on screen").toBeGreaterThanOrEqual(0);
          }
          if (surface.name === "360x780" && step === 4) {
            const storage = await page.getByTestId("good-to-know").innerText();
            expect(storage).toContain("this phone only");
            phoneButtonNotes.push(
              `${label}: dock buttons in view: ${m.buttons.map((b) => `${b.name}=${b.inView}`).join(", ")}`,
            );
          }
          await page.screenshot({ path: proofPath(`matrix-${label}.png`) });
        });
      }
    }
  }
}

test.afterAll(() => {
  if (phoneButtonNotes.length) writeProofText("phone-360-button-position.txt", phoneButtonNotes.join("\n"));
});

test("errors: the save failure is shown in the helper card", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seed(page, 4, "normal", false);
  await page.goto(WELCOME);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await waitForHydration(page);
  await page.evaluate(() => {
    const fail = () => {
      throw new DOMException("Forced failure for the test", "QuotaExceededError");
    };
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
    const a = document.querySelector('[data-testid="welcome-actions"]')!.getBoundingClientRect();
    return { errTop: e.top, errBottom: e.bottom, actionsTop: a.top };
  });
  expect(pos.errTop).toBeGreaterThanOrEqual(0);
  expect(pos.errBottom).toBeLessThanOrEqual(pos.actionsTop + 0.5);
  await page.screenshot({ path: proofPath("error-save-failure-phone-200.png") });
});

test("errors: the email error is shown above the actions", async ({ page }) => {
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

test("tab order: fields, then Save and Skip inside the helper card", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);
  await expect(page.getByTestId("welcome-actions")).toBeVisible();
  const first = await tabSequence(page, 9);
  // Slice 41 step 1: the bar's controls are one "Aa" button; it is filtered out like the old labels.
  const formPart = first.filter((s) => !/Smallest|Smaller|Bigger|Biggest|High contrast|: Aa$/.test(s));
  // Slice 53 (issue 171): the person's own first name comes after the helper's fields.
  expect(formPart.slice(0, 6)).toEqual([
    "input: Their name",
    "input: Their email",
    "input: Their phone number (optional)",
    "input: Your first name (optional)",
    "button: Save and continue",
    "button: Skip for now",
  ]);

  await page.evaluate(() => localStorage.setItem("mch.firstVisitDone", "1"));
  await page.goto(EDIT);
  await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
  const edit = await tabSequence(page, 10);
  const editForm = edit.filter((s) => !/Smallest|Smaller|Bigger|Biggest|High contrast|My calls|: Aa$/.test(s));
  expect(editForm.slice(0, 5)).toEqual([
    "input: Their name",
    "input: Their email",
    "input: Their phone number (optional)",
    "input: Your first name (optional)",
    "button: Save changes",
  ]);
  writeProofText("tab-order.txt", ["First visit:", ...first, "", "Edit mode:", ...edit].join("\n"));
});

for (const contrast of ["normal", "high"] as const) {
  for (const step of [3, 4]) {
    test(`phone ${step === 3 ? 175 : 200}%: inline card buttons meet 44px targets, contrast ${contrast}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await seed(page, step, contrast, false);
      await page.goto(WELCOME);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForHydration(page);
      const m = await page.evaluate(() => {
        const actions = document.querySelector('[data-testid="welcome-actions"]') as HTMLElement;
        const buttons = Array.from(actions.querySelectorAll("button")).map((b) => {
          const r = b.getBoundingClientRect();
          return {
            label: (b as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
            w: r.width,
            h: r.height,
            top: r.top,
            fontPx: parseFloat(getComputedStyle(b).fontSize),
          };
        });
        const body = parseFloat(getComputedStyle(document.body).fontSize);
        return { buttons, body, vh: window.innerHeight };
      });
      writeProofText(
        `card-actions-phone-${step === 3 ? 175 : 200}-${contrast}.txt`,
        `button tops: ${m.buttons.map((b) => `${b.label} @${Math.round(b.top)}px ${b.fontPx}px ${Math.round(b.w)}x${Math.round(b.h)}`).join("; ")}\nbody ${m.body}px\n`,
      );
      expect(m.buttons.map((b) => b.label)).toEqual(["Save and continue", "Skip for now"]);
      for (const b of m.buttons) {
        expect(b.w).toBeGreaterThanOrEqual(44);
        expect(b.h).toBeGreaterThanOrEqual(44);
      }
      expect(m.body).toBeCloseTo(22 * (step === 3 ? 1.75 : 2), 0);
    });
  }
}

for (const contrast of ["normal", "high"] as const) {
  test(`focus: Shift+Tab from actions at 360x780, 200%, contrast ${contrast}, scrolls fields below top bar`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seed(page, 4, contrast, false);
    await page.goto(WELCOME);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await waitForHydration(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByRole("button", { name: "Skip for now" }).focus();
    const seen: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press("Shift+Tab");
      const m = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const r = el.getBoundingClientRect();
        const top = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect();
        const label = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null;
        return { name: label ?? el.innerText.trim(), tag: el.tagName, top: r.top, bottom: r.bottom, topBarBottom: top.bottom };
      });
      seen.push(m.name);
      if (m.tag === "INPUT") {
        expect.soft(m.top, `${m.name}: top below the top bar`).toBeGreaterThanOrEqual(m.topBarBottom - 0.5);
      }
    }
    // Slice 53 (issue 171): the person's own first name sits after the helper's fields.
    expect(seen).toEqual([
      "Save and continue",
      "Your first name (optional)",
      "Their phone number (optional)",
      "Their email",
      "Their name",
    ]);
  });
}