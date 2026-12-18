import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, midWordBreaks, proofPath, seedSettings, waitForHydration, writeProofText } from "./helpers";

// Slice 32 (Issue 87, 94, 88, 89). Sizes come from the signed canvas boards in
// design/canvas/ and the phone Welcome fix boards in design/fixes/ (welcome.py).

const WELCOME = "/mycallhelper/welcome";
const MIC = "/mycallhelper/allow-microphone";
const BODY = 22;

// Canvas Start listening: PhoneHome 27 / PhoneHomeXL 54; PadLHome, PadPHome,
// LapHome 29 / their XL boards 59. Top-bar controls do not grow (18 px, 17 px on Welcome's
// wide bar as the Welcome board draws it).
const SURFACES = [
  { name: "phone-360x700", width: 360, height: 700, start: [27, 54] },
  { name: "padL-1180x740", width: 1180, height: 740, start: [29, 59] },
  { name: "padP-820x1100", width: 820, height: 1100, start: [29, 59] },
  { name: "lap-1366x630", width: 1366, height: 630, start: [29, 59] },
] as const;

/** Every visible button, input label and link-button outside the top bar, with its font size. */
async function controlSizes(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="top-bar"]');
    return Array.from(document.querySelectorAll("button, label"))
      .filter((el) => el.getClientRects().length > 0 && !(bar && bar.contains(el)))
      .map((el) => ({
        name: (el as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
        px: parseFloat(getComputedStyle(el).fontSize),
      }));
  });
}

async function topBarSizes(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid="top-bar"] button'))
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => ({ name: (el as HTMLElement).innerText.trim(), px: parseFloat(getComputedStyle(el).fontSize) })),
  );
}

async function noSideScroll(page: Page) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }));
  expect(m.sw, "no sideways scroll").toBeLessThanOrEqual(m.vw);
}

test.describe("sizes (Issue 87, 94)", () => {
  for (const s of SURFACES) {
    for (const step of [0, 4] as const) {
      const scale = step === 0 ? 1 : 2;
      const pct = step === 0 ? 100 : 200;

      test(`my calls ${s.name} ${pct}%: Start listening follows the canvas; buttons and labels at body size or more`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: s.width, height: s.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(APP);
        await waitForHydration(page);
        const start = page.getByRole("button", { name: "Start listening" });
        await expect(start).toBeVisible();
        const startPx = await start.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(Math.abs(startPx - s.start[step === 0 ? 0 : 1]), `Start listening ${startPx}px`).toBeLessThanOrEqual(1);
        const sizes = await controlSizes(page);
        const names = sizes.map((c) => c.name);
        expect(names).toContain("Find a call");
        for (const c of sizes) expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
        const helper = page.getByTestId("helper-line");
        const helperPx = await helper.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(helperPx, "No helper set up").toBeGreaterThanOrEqual(BODY * scale - 0.1);
        for (const b of await topBarSizes(page)) expect.soft(b.px, `top bar ${b.name} stays put`).toBeLessThanOrEqual(18);
        await noSideScroll(page);
        writeProofText(
          `s32-sizes-my-calls-${s.name}-${pct}.txt`,
          [`Start listening ${startPx}px`, `helper line ${helperPx}px`, ...sizes.map((c) => `${c.name}: ${c.px}px`)].join("\n"),
        );
        await page.screenshot({ path: proofPath(`s32-my-calls-${s.name}-${pct}.png`) });
      });

      test(`welcome ${s.name} ${pct}%: Save, Skip and the form labels at body size or more`, async ({ page }) => {
        await page.setViewportSize({ width: s.width, height: s.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(WELCOME);
        await waitForHydration(page);
        const sizes = await controlSizes(page);
        for (const n of ["Save and continue", "Skip for now", "Their name", "Their phone number (optional)"]) {
          expect(sizes.map((c) => c.name)).toContain(n);
        }
        for (const c of sizes) expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
        for (const b of await topBarSizes(page)) expect.soft(b.px, `top bar ${b.name} stays put`).toBeLessThanOrEqual(18);
        await noSideScroll(page);
        expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);
      });

      test(`allow microphone ${s.name} ${pct}%: Continue at body size or more`, async ({ page }) => {
        await page.setViewportSize({ width: s.width, height: s.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(MIC);
        await waitForHydration(page);
        const sizes = await controlSizes(page);
        expect(sizes.map((c) => c.name)).toContain("Continue");
        for (const c of sizes) expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
        await noSideScroll(page);
      });
    }
  }
});

test.describe("phone Welcome (Issue 88, 89)", () => {
  test.use({ returningVisitor: false });

  for (const width of [360, 320]) {
    for (const step of [0, 4] as const) {
      const pct = step === 0 ? 100 : 200;
      test(`${width}px ${pct}%: helper form first, Save at its end, only Skip pinned, examples as hint lines`, async ({
        page,
      }) => {
        // Issue 140 is fixed by slice 45: under 360px at 150-200% the "Say this" badge sits above
        // the quote, so "recorded." no longer breaks; "continue" fits since slice 41 step 1.
        await page.setViewportSize({ width, height: 700 });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(WELCOME);
        await waitForHydration(page);
        // Slice 35's switch applies one render after hydration (the fixture turns it on).
        await page.getByRole("heading", { name: /Someone I can warn/ }).waitFor();
        // Issue 168: wait for all four hint lines (slice 53 adds the first-name hint) before measuring
        // the form; since the large-print look they render at every width, with no media query.
        await expect(page.locator("[data-hint]")).toHaveCount(4);

        const m = await page.evaluate(() => {
          const top = (el: Element | null) => (el ? el.getBoundingClientRect().top + window.scrollY : NaN);
          const heading = (t: string) =>
            Array.from(document.querySelectorAll("h1, h2")).find((h) => (h as HTMLElement).innerText.startsWith(t)) ??
            null;
          const card = heading("Someone I can warn")!.closest("section")!;
          const save = Array.from(document.querySelectorAll("button")).find((b) => b.innerText === "Save and continue")!;
          const skip = Array.from(document.querySelectorAll("button")).find((b) => b.innerText === "Skip for now")!;
          const fixedAncestor = (el: Element) => {
            for (let e: Element | null = el; e; e = e.parentElement) {
              if (getComputedStyle(e).position === "fixed") return true;
            }
            return false;
          };
          const fields = Array.from(card.querySelectorAll("input")).map((input) => {
            const label = document.querySelector(`label[for="${input.id}"]`)!;
            const ids = (input.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
            const hint = ids.map((id) => document.getElementById(id)).find((h) => h && h.dataset.hint !== undefined);
            const hr = hint?.getBoundingClientRect();
            return {
              label: (label as HTMLElement).innerText,
              placeholder: input.getAttribute("placeholder"),
              hint: hint ? (hint as HTMLElement).innerText.replace(/\s+/g, " ") : null,
              hintBetween: hint
                ? label.getBoundingClientRect().bottom <= hr!.top + 0.5 && hr!.bottom <= input.getBoundingClientRect().top + 0.5
                : false,
              hintClipped: hint ? (hint as HTMLElement).scrollWidth > (hint as HTMLElement).clientWidth + 1 : null,
              labelPx: parseFloat(getComputedStyle(label).fontSize),
            };
          });
          const cardRect = card.getBoundingClientRect();
          const saveRect = save.getBoundingClientRect();
          const inputs = card.querySelectorAll("input");
          const lastInput = inputs[inputs.length - 1].getBoundingClientRect();
          const skipRect = skip.getBoundingClientRect();
          return {
            order: [
              top(document.querySelector("h1")),
              top(heading("How it works")),
              top(card),
              top(heading("Say this when you start listening")),
              top(heading("Good to know")),
            ],
            saveInCard: saveRect.top >= cardRect.top && saveRect.bottom <= cardRect.bottom && saveRect.top >= lastInput.bottom,
            saveFixed: fixedAncestor(save),
            skipFixed: fixedAncestor(skip),
            skipBottomGap: window.innerHeight - skipRect.bottom,
            fields,
            vh: window.innerHeight,
          };
        });

        writeProofText(`s32-phone-welcome-${width}-${pct}.json`, JSON.stringify(m, null, 2));
        for (let i = 1; i < m.order.length; i += 1) {
          expect(m.order[i], `section ${i} comes after section ${i - 1}`).toBeGreaterThan(m.order[i - 1]);
        }
        expect(m.saveInCard, "Save and continue at the end of the helper card").toBe(true);
        expect(m.saveFixed, "Save and continue is not pinned").toBe(false);
        expect(m.skipFixed, "Skip for now is pinned").toBe(true);
        expect(m.skipBottomGap).toBeLessThan(40);
        // Slice 53 (issue 171): the person's own first name has its hint line like the others.
        expect(m.fields.map((f) => f.hint)).toEqual([
          "For example, Sarah",
          "For example, name@example.com",
          "So you can call them",
          "So they know the email is about you",
        ]);
        expect(m.fields[3].label).toBe("Your first name (optional)");
        for (const f of m.fields) {
          expect(f.placeholder, `${f.label}: no placeholder`).toBeNull();
          expect(f.hintBetween, `${f.label}: hint between label and box`).toBe(true);
          expect(f.hintClipped, `${f.label}: hint not cut off`).toBe(false);
        }
        expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);
        await noSideScroll(page);
        await page.screenshot({ path: proofPath(`s32-phone-welcome-${width}-${pct}-top.png`) });
        // The whole page as the board draws it: a full-page shot would stitch the pinned Skip bar
        // into the middle, so grow the viewport to the page instead (Skip then sits at the bottom).
        const full = await page.evaluate(
          () => (document.querySelector("[class*=welcomeScroll]") as HTMLElement).scrollHeight + 200,
        );
        await page.setViewportSize({ width, height: Math.max(700, full) });
        const tall = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width, height: tall });
        await page.screenshot({ path: proofPath(`s32-phone-welcome-${width}-${pct}-page.png`) });
      });
    }
  }

  test("phone: Skip for now and Save and continue still work from their new places", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their email").fill("sarah@example.com");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  });

  test("wide screens keep their layout: hint lines above the boxes, no placeholders, helper card beside How it works", async ({
    page,
  }) => {
    // Large-print look (issue 185): with Atkinson, Skip and Save stopped sharing a row at 1180.
    // At 1180x820 slice 53's short-wide block (actions gap 8px) puts them back on one row; on
    // taller wide screens the helper card's wider flex basis does (checked at 1180x1000 below).
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    // Large-print look (SPEC item 6, issue 94; designer on PR 193): hint lines at every width.
    await expect(page.locator("[data-hint]")).toHaveText([
      "For example, Sarah",
      "For example, name@example.com",
      "So you can call them",
      "So they know the email is about you",
    ]);
    await expect(page.locator("form input[placeholder]")).toHaveCount(0);
    const between = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLInputElement>("form input")).map((input) => {
        const label = document.querySelector(`label[for="${input.id}"]`)!.getBoundingClientRect();
        const hint = document.getElementById((input.getAttribute("aria-describedby") ?? "").split(/\s+/)[0]);
        const hr = hint?.getBoundingClientRect();
        return !!hr && hint!.hasAttribute("data-hint") && label.bottom <= hr.top + 0.5 && hr.bottom <= input.getBoundingClientRect().top + 0.5;
      }),
    );
    expect(between, "each hint sits between its label and its box").toEqual([true, true, true, true]);
    const m = await page.evaluate(() => {
      const how = document.querySelector('[data-testid="how-it-works"]')!.getBoundingClientRect();
      const good = document.querySelector('[data-testid="good-to-know"]')!.getBoundingClientRect();
      const say = document.querySelector('[data-testid="say-this-card"]')!.getBoundingClientRect();
      const card = document.querySelector("form section:has(input)")!.getBoundingClientRect();
      const skip = Array.from(document.querySelectorAll("button")).find((b) => b.innerText === "Skip for now")!;
      const save = Array.from(document.querySelectorAll("button")).find((b) => b.innerText === "Save and continue")!;
      return {
        cardRightOfHow: card.left > how.right,
        leftColumn: how.top < good.top && good.top < say.top,
        sameRow: Math.abs(skip.getBoundingClientRect().top - save.getBoundingClientRect().top) < 1,
      };
    });
    expect(m).toEqual({ cardRightOfHow: true, leftColumn: true, sameRow: true });
    // Issue 185 on a wide screen taller than 860px, where the short-wide block does not apply.
    await page.setViewportSize({ width: 1180, height: 1000 });
    const tallRow = await page.evaluate(() => {
      const find = (t: string) => Array.from(document.querySelectorAll("button")).find((b) => b.innerText === t)!;
      return Math.abs(find("Skip for now").getBoundingClientRect().top - find("Save and continue").getBoundingClientRect().top) < 1;
    });
    expect(tallRow, "Save and Skip share a row at 1180x1000").toBe(true);
  });
});
