import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { auditTextTargets } from "./press-proof";
import { midWordBreaks, proofPath, waitForHydration, writeProofText } from "./helpers";

// Issue 263 (designer direction 18:14Z): the Welcome front page. Kitchen-table scene, one
// olive Try a sample call button, real Listening and STOP captures, and three rows with icons
// and brown numerals; the person form lives on Welcome edit mode.
test.use({ returningVisitor: false });

const WELCOME = "/";
const EDIT = "/?mode=edit";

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
            const scope = document.querySelector<HTMLElement>('[data-testid="welcome-actions"], [data-testid="front-page"] [data-v5-page-dock]')!;
            // Split state's bar twin is display:none, so it has no client rects and is left out here.
            // The More below pill is a button by design, but it is not one of the page's
            // actions, so names skip it (the 44px targets below still count it).
            const buttons = Array.from(scope.querySelectorAll<HTMLElement>("button, a"))
              .filter((b) => b.getClientRects().length > 0 && !b.closest('[data-testid="more-below"]'))
              .map((b) => {
                const r = b.getBoundingClientRect();
                return {
                  name: b.innerText.replace(/\s+/g, " ").trim(),
                  w: r.width,
                  h: r.height,
                  top: r.top,
                  inView: r.top >= 0 && r.bottom <= vh + 0.5 && r.left >= 0 && r.right <= vw + 0.5,
                };
              });
            const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-v5-button], input"))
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
            // #438: the real-call button is "Start a real call", and the scope
            // also holds the "Questions? Read the help" link.
            expect(m.buttons.map((b) => b.name)).toHaveLength(2);
            expect(m.buttons.map((b) => b.name)).toEqual(
              expect.arrayContaining(["Try a sample call", "Start a real call"]),
            );
            // At 100% on a phone the two main actions fit the first screen.
            if (surface.name === "360x780" && step === 0) {
              for (const b of m.buttons.filter((x) => x.name !== "Questions? Read the help"))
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
          await auditTextTargets(page,label);
        });
      }
    }
  }
}

test("front-page order: opening, example, figures, privacy and lost money", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(WELCOME);
  await waitForHydration(page);
  const front = page.getByTestId("front-page");
  await expect(front.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(front.locator("[data-v5-page-dock] [data-v5-button]")).toHaveText(["Try a sample call", "Start a real call"]);
  const example = front.getByTestId("front-example");
  await expect(example.getByTestId("front-example-stop")).toContainText("Hang up now.");
  await expect(example.locator('[data-testid="front-example-note"]:visible')).toHaveCount(1);
  await expect(front.getByTestId("front-stat")).toHaveCount(3);
  const order = await front.evaluate(el => ["front-example", "front-why", "front-privacy", "front-lost-money"].map(id =>
    el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top));
  expect(order).toEqual([...order].sort((a,b) => a-b));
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
  await expect(saveError).toHaveText("I couldn't save that. Please try again.");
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
    if(seen.at(-1)==="(page: focus left the controls)")break;
  }
  return seen;
}

test("tab order: Try a sample call; then the person form in edit mode", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);
  await expect(page.getByTestId("front-page")).toBeVisible();
  const first = await tabSequence(page, 30);
  expect(first).toEqual([
    "a: My Call Helper","a: Help","button: Text size","a: Try a sample call","button: Start a real call",
    "a: FBI Internet Crime Complaint Center, reported by AARP","a: FTC report to Congress, December 2025",
    "a: Canadian Anti-Fraud Centre, March 2026","a: holdoncheckfirst.org","a: ReportFraud.ftc.gov",
    "a: 1-877-908-3360","a: 1-888-495-8501","a: Privacy","(page: focus left the controls)"
  ]);
  // Issue 468: the scroll box is a tab stop only while it scrolls; at 1180x820
  // everything fits, so the first stops are the Help link and the two actions.
  expect(first.indexOf("a: Try a sample call")).toBeGreaterThanOrEqual(0);
  expect(first.indexOf("button: Start a real call")).toBeGreaterThan(first.indexOf("a: Try a sample call"));

  await page.evaluate(() => localStorage.setItem("mch.firstVisitDone", "1"));
  await page.goto(EDIT);
  await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  const edit = await tabSequence(page, 30);
  expect(edit).toEqual([
    "a: My Call Helper","a: Help","button: Text size","input: Their name",
    "input: Their phone number (optional)","input: Their email","input: Your first name (optional)",
    "button: Save","a: Cancel","a: Privacy","(page: focus left the controls)"
  ]);
  const editForm = edit.filter((s) => !/My calls|: Aa$/.test(s));
  // Issue 468: the Help link is a stop ahead of the form.
  expect(editForm.filter(s => s.startsWith("input:") || s === "button: Save")).toEqual(["input: Their name", "input: Their phone number (optional)", "input: Their email", "input: Your first name (optional)", "button: Save"]);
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
        const scope = document.querySelector('[data-testid="front-page"] [data-v5-page-dock]') as HTMLElement;
        const buttons = Array.from(scope.querySelectorAll<HTMLElement>("button, a")).map((b) => {
          const r = b.getBoundingClientRect();
          return {
            label: b.innerText.replace(/\s+/g, " ").trim(),
            pill: !!b.closest('[data-testid="more-below"]'),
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
      // #438: the real-call button is "Start a real call", plus the help link.
      // The More below pill is left out of the names (44px targets still count it).
      const labels = m.buttons.filter((b) => !b.pill).map((b) => b.label);
      expect(labels).toHaveLength(2);
      expect(labels).toEqual(
        expect.arrayContaining(["Try a sample call", "Start a real call"]),
      );
      for (const b of m.buttons) {
        expect(b.w).toBeGreaterThanOrEqual(44);
        expect(b.h).toBeGreaterThanOrEqual(44);
      }
      expect(m.body).toBeCloseTo(20 * (step === 3 ? 1.75 : 2), 0);
    });
  }
}
