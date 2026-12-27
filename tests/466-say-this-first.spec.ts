import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 466, the designer's ruling on issue 16: on a real call "Say this first" has the calm card's
// place until "I said it". Warnings replace it; problems go under it. Notes never wait for it.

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
  await expect(card.locator(".v4-say-line")).toHaveText(SENTENCE);
  await expect(page.getByTestId("tip-card")).toHaveCount(0);
  await expect(page.getByTestId("say-this-spoken")).toHaveText("Say this first: Just so you know, this call is being recorded.");
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  await expect(page.getByTestId("note")).toBeInViewport();
  await page.getByTestId("said-it").focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveCount(0);
  const tip = page.getByTestId("tip-card");
  await expect(tip).toBeFocused();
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
  await page.getByTestId("false-alarm").click();
  await expect(card).toBeVisible();
  await page.getByTestId("said-it").click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("tip-card")).toBeVisible();
});

for (const [name, id] of [["d", "problem-d"], ["c", "problem-c"], ["quiet", "status-quiet"]] as const)
  test(`a problem goes under it: ${name}`, async ({ page }) => {
    await open(page, 390, 844, 0);
    await say(page, SAMPLE_LINES[0]);
    const button = page.getByTestId("said-it");
    await button.focus();
    if (name === "quiet") await script(page, "hearing", "quiet");
    else await script(page, "problem", name);
    const [first, second] = [page.getByTestId("recording-reminder"), page.getByTestId(id)];
    await expect(second).toBeVisible();
    const [a, b] = [(await first.boundingBox())!, (await second.boundingBox())!];
    expect(Math.round(b.y - a.y - a.height)).toBe(12);
    // The problem's arrival does not take focus from the button.
    await expect(button).toBeFocused();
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
    const at = async () =>
      page.getByTestId("recording-reminder").evaluate((el) => {
        const css = (sel: string) => getComputedStyle(el.querySelector(sel)!);
        const c = getComputedStyle(el);
        return {
          card: [c.backgroundColor, c.borderTopWidth, c.borderTopColor, c.borderRadius, c.paddingLeft],
          label: [css(".v4-say-label").fontSize, css(".v4-say-label").color],
          line: css(".v4-say-line").fontSize,
          button: [css("button").fontSize, css("button").backgroundColor, css("button").color, el.querySelector("button")!.offsetHeight],
        };
      });
    const m = await at();
    const high = contrast === "high";
    // A 1.5px line is drawn as 1px or 1.5px, depending on the screen.
    expect(m.card.filter((_, i) => i !== 1)).toEqual(["rgb(255, 255, 255)", high ? "rgb(0, 0, 0)" : "rgb(110, 104, 92)", "16px", "16px"]);
    expect(parseFloat(m.card[1])).toBeGreaterThanOrEqual(high ? 3 : 1);
    expect(m.label).toEqual(["15px", high ? "rgb(0, 0, 0)" : "rgb(70, 82, 26)"]);
    expect(m.line).toBe("26px");
    expect(m.button).toEqual(["20px", high ? "rgb(0, 0, 0)" : "rgb(70, 82, 26)", "rgb(255, 255, 255)", 56]);
    for (const [width, line] of [[390, "40px"], [430, "48px"], [1366, "52px"]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => (document.documentElement.dataset.textStep = "4"));
      const big = await at();
      expect([big.label[0], big.line, big.button[0]], `${width}px at 200%`).toEqual(["18px", line, "28px"]);
    }
  });

for (const lang of ["en", "fr", "es"] as const)
  for (const state of ["alone", "problem", "quiet"] as const)
    test(`every word shows or the pill does; Stop stays on screen: ${state}, ${lang}`, async ({ page }) => {
      test.setTimeout(240_000);
      await open(page, 390, 844, 0, lang);
      await say(page, SAMPLE_LINES[0]);
      if (state === "problem") await script(page, "problem", "d");
      if (state === "quiet") await script(page, "hearing", "quiet");
      await expect(page.getByTestId("recording-reminder")).toBeVisible();
      for (const [width, height] of SIZES)
        for (const step of [0, 1, 2, 3, 4]) {
          await page.setViewportSize({ width, height });
          await page.evaluate((s) => {
            document.documentElement.dataset.textStep = String(s);
            // The last cell scrolled down to "I said it". Back up first, so the pill has time to follow.
            document.querySelector("[data-listening-body]")!.scrollTop = 0;
          }, step);
          await waitPillAndCardSettled(page, '[data-testid="recording-reminder"]');
          const cell = `${state} ${lang} ${width}x${height} ${100 + step * 25}%`;
          const m = await page.evaluate(() => {
            const q = (sel: string) => document.querySelector<HTMLElement>(sel);
            const root = q('[data-testid="listening"]')!;
            const box = q("[data-listening-body]")!;
            // Short windows have no bottom bar: Stop listening is at the top.
            const bar = q('[data-testid="listen-bar"]')?.getBoundingClientRect();
            const stop = [...document.querySelectorAll('[data-testid="stop-listening"]')].map((b) => b.getBoundingClientRect()).find((b) => b.width > 2)!;
            const edge = root.dataset.barFit === "unpinned" ? innerHeight : Math.min(bar?.top ?? innerHeight, box.getBoundingClientRect().bottom);
            const stack = q(".v4-say-stack")!;
            const range = document.createRange();
            let end = 0;
            let wide = 0;
            const walker = document.createTreeWalker(stack, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              if (n.parentElement!.closest(".visually-hidden")) continue;
              range.selectNodeContents(n);
              for (const r of range.getClientRects()) {
                end = Math.max(end, r.bottom);
                wide = Math.max(wide, r.right - stack.getBoundingClientRect().right);
              }
            }
            for (const b of stack.querySelectorAll("button")) end = Math.max(end, b.getBoundingClientRect().bottom);
            const pill = q('[data-testid="more-below"][data-shown="true"]');
            return { hidden: Math.round(end - edge), pill: !!pill, place: pill?.dataset.place, stop: stop.top >= 0 && stop.bottom <= innerHeight + 1, fit: root.dataset.barFit, wide, sideways: document.documentElement.scrollWidth - innerWidth };
          });
          if (m.hidden > 1) expect.soft(m.pill, `${cell}: ${m.hidden}px hidden`).toBe(true);
          if (state === "alone") expect.soft(m.stop, `${cell}: Stop is on screen`).toBe(true);
          expect.soft(m.wide, `${cell}: words inside the card`).toBeLessThanOrEqual(0);
          expect.soft(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
          const button = page.getByTestId("said-it");
          await button.scrollIntoViewIfNeeded();
          await expect.soft(button, `${cell}: I said it can be reached`).toBeInViewport({ ratio: 0.95 });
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
