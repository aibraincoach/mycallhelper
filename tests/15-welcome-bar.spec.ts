import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, proofPath, waitForHydration, writeProofText } from "./helpers";

// Issue 263 (designer direction 18:14Z): the Welcome front page. Kitchen-table scene, one
// olive Try a sample call button, real Listening and STOP captures, and three rows with icons
// and brown numerals; the person form lives on Welcome edit mode.
test.use({ returningVisitor: false });

const WELCOME = "/welcome";
const EDIT = "/welcome?mode=edit";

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

const SURFACES = [
  { name: "1180x820", width: 1180, height: 820 },
  { name: "820x1180", width: 820, height: 1180 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "360x780", width: 360, height: 780 },
];
const STATES = ["first-visit", "edit", "email-error"] as const;

for (const state of STATES) {
  for (const surface of SURFACES) {
    for (const step of [0, 4]) {
      for (const contrast of ["normal", "high"] as const) {
        const label = `${state}-${surface.name}-${step === 0 ? 100 : 200}-${contrast}`;
        test(`matrix: ${label}`, async ({ page }) => {
          await page.setViewportSize({ width: surface.width, height: surface.height });
          await seed(page, step, contrast, state !== "first-visit");
          await page.goto(state === "first-visit" ? WELCOME : EDIT);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await waitForHydration(page);
          if (state === "email-error") {
            await page.getByLabel("Their name").fill("Sarah");
            await page.getByLabel("Their email").fill("not-an-email");
            await page.getByRole("button", { name: "Save" }).click();
            await expect(page.getByTestId("email-error")).toBeVisible();
            await expect(page.getByLabel("Their email")).toBeFocused();
          }

          const m = await page.evaluate(() => {
            const vh = window.innerHeight;
            const vw = window.innerWidth;
            const scope = document.querySelector<HTMLElement>('[data-testid="welcome-actions"], [data-testid="welcome-onboarding"]')!;
            const buttons = Array.from(scope.querySelectorAll<HTMLElement>("button, a")).map((b) => {
              const r = b.getBoundingClientRect();
              return {
                // Split state keeps the bar's twin button display:none: it has no words.
              name: (b.innerText ?? "").replace(/\s+/g, " ").trim(),
                w: r.width,
                h: r.height,
                top: r.top,
                inView: r.top >= 0 && r.bottom <= vh + 0.5 && r.left >= 0 && r.right <= vw + 0.5,
              };
            });
            const targets = Array.from(document.querySelectorAll<HTMLElement>("button, a, input"))
              .filter((el) => el.getClientRects().length > 0)
              .map((el) => {
                const r = el.getBoundingClientRect();
                return { name: el.innerText?.trim() || (el as HTMLInputElement).name || el.tagName, w: r.width, h: r.height };
              });
            const err = document.querySelector('[data-testid="email-error"]');
            const errRect = err?.getBoundingClientRect();
            const field = document.activeElement as HTMLElement | null;
            const fieldRect = field?.getBoundingClientRect();
            const actions = document.querySelector('[data-testid="welcome-actions"]')?.getBoundingClientRect();
            return {
              vh,
              scrollWidth: document.documentElement.scrollWidth,
              vw,
              buttons,
              targets,
              actionsTop: actions ? actions.top : null,
              error: errRect ? { top: errRect.top, bottom: errRect.bottom } : null,
              focused: fieldRect ? { top: fieldRect.top, bottom: fieldRect.bottom } : null,
            };
          });

          expect(m.scrollWidth, "no horizontal scroll").toBeLessThanOrEqual(m.vw);
          for (const t of m.targets) {
            expect.soft(t.w, `${t.name} width`).toBeGreaterThanOrEqual(44);
            expect.soft(t.h, `${t.name} height`).toBeGreaterThanOrEqual(44);
          }
          expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);
          if (state === "first-visit") {
            // #438: the real-call button is "Start on a real call"; drop the hidden twin.
            expect(m.buttons.map((b) => b.name).filter((n) => n)).toEqual(["Try a sample call", "Start on a real call"]);
            // At 100% on a phone the one main action fits the first screen.
            if (surface.name === "360x780" && step === 0) {
              for (const b of m.buttons)
                expect(b.inView, `${b.name} in view at 100% on a phone`).toBe(true);
            }
          }
          if (state === "email-error") {
            expect(m.error).not.toBeNull();
            expect.soft(m.error!.bottom, "email error above actions").toBeLessThanOrEqual(m.actionsTop! + 0.5);
            expect.soft(m.error!.top, "email error on screen").toBeGreaterThanOrEqual(0);
            expect.soft(m.focused!.top, "focused field on screen").toBeGreaterThanOrEqual(0);
          }
          await page.screenshot({ path: proofPath(`matrix-${label}.png`) });
        });
      }
    }
  }
}

test("front-page order: hero (headline, subline, Try a sample call, real-call link, privacy), capture, How it works rows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(WELCOME);
  await waitForHydration(page);
  const order = await page.evaluate(() => {
    const front = document.querySelector('[data-testid="welcome-onboarding"]')!;
    const scroll = front.querySelector('[data-testid="welcome-scroll"]')!;
    const actions = front.querySelectorAll('[data-testid="welcome-try-sample"], [data-testid="welcome-start-real-call"]');
    return {
      headline: scroll.querySelector("h1")?.textContent?.trim() ?? null,
      subline: !!scroll.querySelector('[data-testid="onboarding-subline"]'),
      actions: Array.from(actions).map((el) => `${el.tagName.toLowerCase()}: ${(el.textContent ?? "").trim()}`),
      privacy: !!front.querySelector('[data-testid="onboarding-privacy"]'),
      rows: front.querySelectorAll("ol > li").length,
      picture: !!front.querySelector('[data-testid="onboarding-capture"]'),
    };
  });
  // #438: the hero is the intro (headline, words, then the pinned bar with the
  // two actions) plus the tablet picture; privacy and the three rows follow the bar.
  expect(order.headline).toBeTruthy();
  expect(order.subline).toBe(true);
  expect(order.actions).toEqual(["a: Try a sample call", "button: Start on a real call"]);
  expect(order.privacy).toBe(true);
  expect(order.rows).toBe(3);
  expect(order.picture).toBe(true);
  writeProofText("hero-order.txt", JSON.stringify(order));
});

test("errors: the save failure is shown in the person form (edit mode)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seed(page, 4, "normal", true);
  await page.goto(EDIT);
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
  await page.getByRole("button", { name: "Save" }).click();
  const saveError = page.getByTestId("save-error");
  await expect(saveError).toHaveText("Couldn't save. Try again.");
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

test("tab order: Try a sample call; then the person form in edit mode", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);
  await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
  const first = (await tabSequence(page, 6)).filter((s) => !/: Aa$/.test(s));
  expect(first.slice(0, 2)).toEqual(["a: Try a sample call", "button: Start on a real call"]);

  await page.evaluate(() => localStorage.setItem("mch.firstVisitDone", "1"));
  await page.goto(EDIT);
  await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  const edit = await tabSequence(page, 10);
  const editForm = edit.filter((s) => !/My calls|: Aa$/.test(s));
  expect(editForm.slice(0, 5)).toEqual([
    "input: Their name",
    "input: Their email",
    "input: Their phone number (optional)",
    "input: Your first name (optional)",
    "button: Save",
  ]);
  writeProofText("tab-order.txt", ["First visit:", ...first, "", "Edit mode:", ...edit].join("\n"));
});

for (const contrast of ["normal", "high"] as const) {
  for (const step of [3, 4]) {
    test(`phone ${step === 3 ? 175 : 200}%: hero buttons meet 44px targets, contrast ${contrast}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await seed(page, step, contrast, false);
      await page.goto(WELCOME);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForHydration(page);
      const m = await page.evaluate(() => {
        const scope = document.querySelector('[data-testid="welcome-onboarding"]') as HTMLElement;
        const buttons = Array.from(scope.querySelectorAll<HTMLElement>("button, a")).map((b) => {
          const r = b.getBoundingClientRect();
          return {
            label: b.innerText.replace(/\s+/g, " ").trim(),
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
      // #438: the real-call button is "Start on a real call".
      expect(m.buttons.map((b) => b.label).filter((n) => n)).toEqual(["Try a sample call", "Start on a real call"]);
      for (const b of m.buttons) {
        expect(b.w).toBeGreaterThanOrEqual(44);
        expect(b.h).toBeGreaterThanOrEqual(44);
      }
      expect(m.body).toBeCloseTo(22 * (step === 3 ? 1.75 : 2), 0);
    });
  }
}
