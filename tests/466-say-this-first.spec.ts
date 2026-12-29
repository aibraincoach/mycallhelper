import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, settledCallPress } from "./listening-script";

// Issue 466, the designer's ruling on issue 16: on a real call "Say this first" has the calm card's
// place until "I said it". V5 section 11: warnings and problems replace it. Notes never wait for it.

type Lang = "en" | "fr" | "es";
const SENTENCE = "“Just so you know, this call is being recorded.”";
const SIZES = [[320, 568], [360, 640], [390, 844], [412, 732], [844, 390], [1151, 691], [1366, 480], [1366, 768]] as const;

// Issue 461: after a size or text-size change, wait until the pill's kind, place
// and box and the card's box are the same on looks 100 ms apart for 300 ms
// (2.5 s at most), then check once. An overlap that stays still fails.
async function waitPillAndCardSettled(page: Page, cardSel: string) {
  const look = () =>
    page.evaluate((sel) => {
      const round = (n: number) => Math.round(n * 100) / 100;
      const boxOf = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return [round(r.x), round(r.y), round(r.width), round(r.height)];
      };
      const frame = document.querySelector<HTMLElement>('[data-testid="more-below"]');
      return {
        kind: frame?.dataset.kind ?? "",
        place: frame?.dataset.place ?? "",
        pill: boxOf(frame?.querySelector("button") ?? null),
        card: boxOf(document.querySelector(sel)),
      };
    }, cardSel);
  const deadline = Date.now() + 2500;
  let prev = JSON.stringify(await look());
  let held = 0;
  while (Date.now() < deadline) {
    await page.waitForTimeout(100);
    const now = JSON.stringify(await look());
    if (now === prev) {
      held += 100;
      if (held >= 300) return;
    } else {
      held = 0;
      prev = now;
    }
  }
}

async function open(page: Page, width: number, height: number, textStep: 0 | 1 | 2 | 3 | 4, lang: Lang = "en", contrast: "normal" | "high" = "normal") {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep, contrast });
  if (lang !== "en") await previewLang(page, lang);
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: true });
}
const script = (page: Page, call: "problem" | "hearing", arg: string) =>
  page.evaluate(([c, a]) => (window as unknown as { __myCallHelperScript: Record<string, (x: string) => void> }).__myCallHelperScript[c](a), [call, arg]);

test("it is there from the first second, notes start under it, and one press brings the calm card", async ({ page }) => {
  await open(page, 390, 844, 0);
  const card = page.getByTestId("recording-reminder");
  await expect(card).toBeVisible();
  await expect(card).toContainText(SENTENCE);
  await expect(page.getByTestId("tip-card")).toHaveCount(0);
  await expect(page.getByTestId("say-this-spoken")).toHaveText("Say this first: Just so you know, this call is being recorded.");
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  await expect(page.getByTestId("note")).toBeInViewport();
  await page.waitForTimeout(650);
  await page.getByTestId("said-it").focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveCount(0);
  const tip = page.getByTestId("tip-card");
  await expect(tip.getByRole("heading")).toBeFocused();
  // At once, and nothing is announced.
  expect(await tip.evaluate((el) => [getComputedStyle(el).animationName, el.getAttribute("aria-live")])).toEqual(["none", "off"]);
  await expect(page.getByTestId("say-this-spoken")).toHaveCount(0);
});

test("warnings replace it, and it comes back in calm until I said it", async ({ page }) => {
  await open(page, 390, 844, 0);
  const card = page.getByTestId("recording-reminder");
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await expect(card).toHaveCount(0);
  for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveCount(0);
  await settledCallPress(page.getByTestId("false-alarm"));
  await expect(card).toBeVisible();
  await settledCallPress(page.getByTestId("said-it"));
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("tip-card")).toBeVisible();
});

for (const [name, id] of [["d", "problem-d"], ["c", "problem-c"], ["quiet", "status-quiet"]] as const)
  test(`problem takes priority and returns to unacknowledged reminder: ${name}`, async ({ page }) => {
    await open(page, 390, 844, 0);
    await say(page, SAMPLE_LINES[0]);
    const button = page.getByTestId("said-it");
    await button.focus();
    if (name === "quiet") await script(page, "hearing", "quiet");
    else await script(page, "problem", name);
    await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
    await expect(button).toHaveCount(0);
    await expect(page.getByTestId(id).getByRole("heading")).toBeFocused();
    await expect(page.getByTestId("stop-listening")).toBeVisible();
    if (name === "quiet") await script(page, "hearing", "hearing");
    else await settledCallPress(page.getByTestId("listening-try-again"));
    await expect(page.getByTestId("recording-reminder")).toContainText(SENTENCE);
    await settledCallPress(button);
    await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
    await expect(page.getByTestId("tip-card")).toBeVisible();
  });

test("a sample call has no reminder, on the call or before it", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
  await expect(page.getByTestId("tip-card")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
});

for (const contrast of ["normal", "high"] as const)
  test(`sizes and colours, ${contrast}`, async ({ page }) => {
    await open(page, 390, 844, 0, "en", contrast);
    const card = page.getByTestId("recording-reminder");
    const button = page.getByTestId("said-it");
    const high = contrast === "high";
    await expect(card).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(card).toHaveCSS("border-top-color", high ? "rgb(0, 0, 0)" : "rgb(226, 221, 211)");
    await expect(card).toHaveCSS("border-radius", "16px");
    await expect(card).toHaveCSS("padding", "24px");
    await expect(button).toHaveCSS("background-color", "rgb(31, 92, 70)");
    await expect(button).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(button).toHaveCSS("min-height", "56px");
    for (const [width,step] of [[390,0],[390,4],[430,4],[1366,4]]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(s => document.documentElement.dataset.textStep = String(s), step);
      const scale = 1 + step * 0.25;
      await expect(card.getByRole("heading")).toHaveCSS("font-size", `${26 * scale}px`);
      await expect(card.locator("p strong")).toHaveCSS("font-size", `${20 * scale}px`);
      await expect(button).toHaveCSS("font-size", `${20 * scale}px`);
    }
  });

for (const lang of ["en", "fr", "es"] as const)
  for (const state of ["alone", "problem", "quiet"] as const)
    test(`every word shows or the pill does; Stop stays on screen: ${state}, ${lang}`, async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, 390, 844, 0, lang);
      await say(page, SAMPLE_LINES[0]);
      if (state === "problem") await script(page, "problem", "d");
      if (state === "quiet") await script(page, "hearing", "quiet");
      const cardId = state === "alone" ? "recording-reminder" : state === "problem" ? "problem-d" : "status-quiet";
      const card = page.getByTestId(cardId);
      const action = page.getByTestId(state === "alone" ? "said-it" : state === "problem" ? "listening-try-again" : "stop-listening");
      await expect(card).toBeVisible();
      if (state !== "alone") await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
      for (const [width, height] of SIZES)
        for (const step of [0, 1, 2, 3, 4]) {
          await page.setViewportSize({ width, height });
          await page.evaluate((s) => {
            document.documentElement.dataset.textStep = String(s);
            document.querySelector("[data-listening-body]")!.scrollTop = 0;
          }, step);
          const cell = `${state} ${lang} ${width}x${height} ${100 + step * 25}%`;
          const clipped = await card.evaluate(element => element.scrollWidth - element.clientWidth);
          expect.soft(clipped, `${cell}: words inside the card`).toBeLessThanOrEqual(1);
          expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
          await expect.soft(action, `${cell}: the current action is pinned`).toBeInViewport({ ratio: 0.95 });
          const stop = page.getByTestId("stop-listening");
          await expect.soft(stop, `${cell}: Stop listening without scrolling`).toBeInViewport({ ratio: 0.95 });
          const bounds = await card.evaluate(el => {
            const scroller = el.closest(".v5-status-scroll")!;
            const scroll = getComputedStyle(scroller).overflowY === "auto" ? scroller : el.closest("[data-listening-body]")!;
            return { cardBottom: el.getBoundingClientRect().bottom, viewBottom: scroll.getBoundingClientRect().bottom, viewTop: scroll.getBoundingClientRect().top, headingBottom: el.querySelector("h2")!.getBoundingClientRect().bottom, end: document.querySelector('[data-testid="stop-listening"]')!.getBoundingClientRect().toJSON() };
          });
          if (width === 844 && height === 390 && step >= 2) console.log("TABLET FIT", cell, JSON.stringify(bounds));
          if (step >= 3 && bounds.cardBottom > bounds.viewBottom) await expect.soft(page.getByTestId("more-below"), `${cell}: More below signals hidden words`).toBeVisible();
          expect.soft(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${cell}: root fixed`).toBe(0);
        }
    });

// For the designer: SAY_SHOTS=<folder>.
test("pictures", async ({ browser }) => {
  const dir = process.env.SAY_SHOTS;
  test.skip(!dir, "only when asked for");
  test.setTimeout(150_000);
  mkdirSync(dir!, { recursive: true });
  for (const [name, w, h, step, contrast] of [
    ["alone", 390, 844, 0, "normal"], ["alone", 360, 640, 0, "normal"], ["alone", 320, 568, 4, "normal"], ["alone", 390, 844, 4, "normal"], ["alone", 390, 844, 0, "high"],
    ["problem", 390, 844, 0, "normal"], ["quiet", 390, 844, 0, "normal"], ["alone", 844, 390, 0, "normal"], ["alone", 1151, 691, 0, "normal"], ["alone", 1366, 768, 0, "normal"], ["alone", 1366, 768, 4, "normal"],
  ] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await open(page, w, h, step, "en", contrast);
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    if (name === "problem") await script(page, "problem", "d");
    if (name === "quiet") await script(page, "hearing", "quiet");
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${dir}/${name}-${w}x${h}-${100 + step * 25}${contrast === "high" ? "-high" : ""}.png` });
    await context.close();
  }
});
