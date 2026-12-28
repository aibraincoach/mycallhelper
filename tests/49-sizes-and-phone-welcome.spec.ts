import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, proofPath, seedSettings, waitForHydration, writeProofText } from "./helpers";

// Slice 32 (Issue 87, 94, 88, 89). Sizes come from the signed canvas boards in
// design/canvas/ and the phone Welcome fix boards in design/fixes/ (welcome.py).

const WELCOME = "/welcome";
const EDIT = "/welcome?mode=edit";
const MIC = "/allow-microphone";
const BODY = 22;

// Issue 282: Start listening is 27px on phones and 22px on wider surfaces at 100%.
// Issue 472 / PR 474: at 200%, it is 32px at every width. Top-bar controls
// do not grow (18 px, 17 px on Welcome's wide bar as the board draws it).
const SURFACES = [
  { name: "phone-360x700", width: 360, height: 700 },
  { name: "padL-1180x740", width: 1180, height: 740 },
  { name: "padP-820x1100", width: 820, height: 1100 },
  { name: "lap-1366x630", width: 1366, height: 630 },
] as const;

/** Every visible button, input label and link-button outside the top bar, with its font size. */
async function controlSizes(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="top-bar"]');
    return Array.from(document.querySelectorAll("button, label"))
      // Issue 406: the More below pill is 16px text by design, like the Block link.
      .filter((el) => !el.closest('[data-testid="more-below"]'))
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

      test(`my calls ${s.name} ${pct}%: Start listening follows the approved sizes; other buttons and labels at body size or more`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: s.width, height: s.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        const start = page.getByRole("button", { name: "Start listening" });
        await expect(start).toBeVisible();
        const startPx = await start.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        // Issue 282 sets the 100% sizes; designer issue 472 / PR 474 sets 32px everywhere at 200%.
        const wantStart = step === 4 ? 32 : s.width < 500 ? 27 : 22;
        expect(Math.abs(startPx - wantStart), `Start listening ${startPx}px`).toBeLessThanOrEqual(1);
        const sizes = await controlSizes(page);
        const names = sizes.map((c) => c.name);
        // Issue 263: with no saved calls there is nothing to search, so the search box is hidden.
        expect(names).not.toContain("Find a call");
        for (const c of sizes) {
          // Issue 472: Start listening retains the exact approved size. The two secondary
          // links retain PR 277's 28px cap at 175%+ so 360x780 200% fits.
          if (c.name === "Start listening") {
            expect.soft(Math.abs(c.px - wantStart), `${c.name} ${c.px}px`).toBeLessThanOrEqual(1);
            continue;
          }
          if ((c.name === "Try a sample call" || c.name === "How to use this") && step === 4) {
            expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(28 - 0.1);
            continue;
          }
          expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
        }
        // With a saved call the search box is shown at body size or more.
        await page.evaluate(async () => {
          const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
          await db.putCall({
            id: "s49-ok",
            startTime: new Date().toISOString(),
            length: 120,
            title: "Dr. Patel's office",
            about: ["Appointment confirmed."],
            notes: [],
            fullText: "Your appointment is confirmed.",
            verdict: "ok",
            reasons: [],
            todoStates: {},
            falseAlarm: false,
            hungUp: true,
          });
        });
        await page.reload();
        await waitForHydration(page);
        await expect(page.getByTestId("call-row")).toBeVisible();
        const withCall = await controlSizes(page);
        // Issue 282: search opens in place from the round button; the label/hint block is gone.
        const searchButton = page.getByTestId("search-button");
        await expect(searchButton).toBeVisible();
        await expect(searchButton).toHaveAccessibleName("Find a call");
        await searchButton.click();
        const searchInput = page.getByTestId("call-search-input");
        await expect(searchInput).toBeVisible();
        const inputPx = await searchInput.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(inputPx, `search input ${inputPx}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
        await expect(page.getByTestId("call-search-hint")).toHaveCount(0);
        // Close search again so the title row (and the person row) is back.
        await page.getByRole("button", { name: "Cancel" }).click();
        for (const c of withCall) {
          if (c.name === "Start listening") {
            expect.soft(Math.abs(c.px - wantStart), `${c.name} ${c.px}px`).toBeLessThanOrEqual(1);
            continue;
          }
          if ((c.name === "Try a sample call" || c.name === "How to use this") && step === 4) {
            expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(28 - 0.1);
            continue;
          }
          expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
        }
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

      test(`welcome ${s.name} ${pct}%: front-page button and reading text follow designer sizes`, async ({ page }) => {
        await page.setViewportSize({ width: s.width, height: s.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(WELCOME);
        await waitForHydration(page);
        const sizes = await controlSizes(page);
        // Issue 278 (one-second test): olive Try a sample call pill + outline Start on a real call pill.
        // Issue 375: exact sizes, from the CSS. Phones grow 18px with the step; wide
        // screens grow 20px with the step, from their own 100% base (18px under
        // 1220px, 19px up to 1400px, 20px above).
        const samplePx = await page.getByRole("link", { name: "Try a sample call" }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        const base100 =
          s.width < 600 ? 18 : s.width < 1024 ? 20 : s.width < 1220 ? 18 : s.width < 1400 ? 19 : 20;
        const wantSample = step === 0 ? base100 : s.width < 600 ? 18 * scale : 20 * scale;
        expect(samplePx, `Try a sample call ${samplePx}px`).toBeCloseTo(wantSample, 0);
        const rowPx = await page.getByTestId("onboarding-row-speaker").evaluate((el) => {
          const title = el.querySelector("[class*='howRowTitle']");
          return title ? parseFloat(getComputedStyle(title).fontSize) : 0;
        });
        expect(rowPx, `How-it-works row ${rowPx}px`).toBeGreaterThanOrEqual(15 - 0.1);
        for (const c of sizes) {
          if (c.name === "Try a sample call" || c.name === "Start on a real call") {
            expect.soft(c.px, `${c.name} ${c.px}px`).toBeCloseTo(wantSample, 0);
          } else if (c.name === "Questions? Read the help") {
            // Issue 283: 16px link under the privacy line (20px on phone 200%, 26px on wide 200%).
            expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(16 - 0.1);
          } else {
            expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
          }
        }
        for (const b of await topBarSizes(page)) expect.soft(b.px, `top bar ${b.name} stays put`).toBeLessThanOrEqual(18);
        await noSideScroll(page);
        expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);
      });

      test(`allow microphone ${s.name} ${pct}%: Allow the microphone at body size or more`, async ({ page }) => {
        await page.setViewportSize({ width: s.width, height: s.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(MIC);
        await waitForHydration(page);
        const sizes = await controlSizes(page);
        expect(sizes.map((c) => c.name)).toContain("Allow the microphone");
        for (const c of sizes) {
          if (c.name === "I pressed Block by mistake") {
            // Mic step frame 10 (planner ruling): the secondary link under the button is
            // 16px * text scale (16px at 100%, 32px at 200%), like welcome's help link.
            expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(16 * scale - 0.1);
            continue;
          }
          expect.soft(c.px, `${c.name} ${c.px}px`).toBeGreaterThanOrEqual(BODY * scale - 0.1);
        }
        await noSideScroll(page);
      });
    }
  }
});

test.describe("Welcome front page (issue 263)", () => {
  test.use({ returningVisitor: false });

  for (const width of [360, 320]) {
    for (const step of [0, 4] as const) {
      const pct = step === 0 ? 100 : 200;
      test(`${width}px ${pct}%: hero buttons 44px, no word breaks, no side scroll`, async ({ page }) => {
        await page.setViewportSize({ width, height: 700 });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(WELCOME);
        await waitForHydration(page);
        await page.getByTestId("welcome-onboarding").waitFor();
        const buttons = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('[data-testid="welcome-onboarding"] button, [data-testid="welcome-onboarding"] a'))
            .filter((b) => b.getBoundingClientRect().width > 0 && !b.closest('[data-testid="more-below"]'))
            .map((b) => {
              const r = b.getBoundingClientRect();
              return { label: b.innerText.replace(/\s+/g, " ").trim(), w: r.width, h: r.height };
            }),
        );
        // Designer ruling (Dec 25, 22:57 UTC): the help link stays at every size. Issue 375: where the
        // words scroll, it's the last of them, so it comes before the buttons.
        const fits = (await page.getByTestId("welcome-onboarding").getAttribute("data-bar-fit")) === "fits";
        const [help, ...actions] = ["Questions? Read the help", "Try a sample call", "Start on a real call"];
        expect(buttons.map((b) => b.label)).toEqual(fits ? [...actions, help] : [help, ...actions]);
        for (const b of buttons) {
          expect(b.w, `${b.label} width`).toBeGreaterThanOrEqual(44);
          expect(b.h, `${b.label} height`).toBeGreaterThanOrEqual(44);
        }
        expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);
        await noSideScroll(page);
        await page.screenshot({ path: proofPath(`s32-phone-welcome-${width}-${pct}-top.png`) });
      });
    }
  }

  test("Try a sample call starts the sample and marks the first visit; the person form saves from edit mode", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/(demo|listening)/, { timeout: 15_000 });
    expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");

    await page.goto(EDIT);
    await waitForHydration(page);
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their email").fill("sarah@example.com");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await expect(page.getByTestId("helper-line")).toContainText("Sarah");
  });

  test("wide: the person form keeps hint lines above the boxes and no placeholders", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(EDIT);
    await waitForHydration(page);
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
  });
});
