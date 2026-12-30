import { waitForWarningScrollHold } from "./helpers";
import { settledCallPress } from "./listening-script";
import { expect, test, type Page } from "@playwright/test";
import { openScripted, routeChecks, SAMPLE_LINES, sampleReply, SARAH, say } from "./listening-script";
import { proofPath } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { messages } from "../lib/i18n";

// Issue 435 (designer): whenever the app isn't hearing the call, the screen says so at every
// level. When only the advice fails the words still come in, so the label stays "Listening".
type Level = "ok" | "careful" | "stop";
const LINES: Record<Level, number> = { ok: 1, careful: 2, stop: 5 };
const pill = (page: Page) => page.getByTestId("listening-pill");
const row = (page: Page) => page.getByTestId("not-hearing");

async function start(page: Page, level: Level, width = 390, height = 844, step = 0) {
  await page.setViewportSize({ width, height });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
  for (const line of SAMPLE_LINES.slice(0, LINES[level])) await say(page, line);
  await expect(page.getByTestId("listening")).toHaveAttribute("data-level", level, { timeout: 10_000 });
  await expect(pill(page)).toHaveText(/^Listening(?: ·|\s)/);
}
const drop = (page: Page, kind: "c" | "d") =>
  page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem(k), kind);

/** The bottom status: ink words, weight 600, with a mark that shows. */
async function inkStatus(page: Page) {
  const status = page.getByTestId("listening-status");
  await expect(page.getByTestId("top-bar").locator("[data-testid=\"listening-pill\"]")).toBeVisible();
  for (const [contrast, ink] of [["normal", "rgb(28, 27, 24)"], ["high", "rgb(0, 0, 0)"]] as const) {
    await page.evaluate((c) => (document.documentElement.dataset.contrast = c), contrast);
    await expect(status).toHaveCSS("color", ink);
    await expect(status).toHaveCSS("font-weight", "700");
  }
  await page.evaluate(() => (document.documentElement.dataset.contrast = "normal"));
}
/** Notes fade in over 0.6 s: pictures wait for them. */
const settled = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity).length)).toBe(0);

for (const kind of ["c", "d"] as const)
  test(`calm, ${kind}: the label, the title and the bottom bar say Not listening, and all of it goes`, async ({ page }) => {
    await start(page, "ok");
    await drop(page, kind);
    await expect(pill(page)).toHaveText("Not listening");
    await expect(page.getByTestId("top-bar").locator('[role="timer"], [data-testid="listening-status"]')).toHaveText("Not listening");
    await expect(page.getByText("No warning signs")).toHaveCount(0);
    await expect(page.getByTestId("listening-status")).toHaveText("Not listening");
    await inkStatus(page);
    await expect(row(page)).toHaveCount(0);
    await settled(page);
    await page.screenshot({ path: proofPath(`435-not-listening/calm-${kind}.png`) });
    let releaseCheck: (() => void) | null = null;
    await page.route("**/api/check", async (route) => {
      if (!releaseCheck) await new Promise<void>((resolve) => (releaseCheck = resolve));
      await route.fallback();
    });
    await settledCallPress(page.getByTestId("listening-try-again"));
    await expect(pill(page)).toHaveText(/^Listening(?: ·|\s)/);
    await expect(page.getByTestId("top-bar").locator('[role="timer"], [data-testid="listening-status"]')).toHaveText(/^Listening(?: ·|\s)/);
    await expect(page.getByTestId("tip-card")).toContainText("Checking…");
    await expect(page.getByTestId("tip-card")).not.toContainText("No warning signs");
    // The check client sends again only when the words change.
    await say(page, "Thank you for calling.");
    await expect.poll(() => releaseCheck !== null, { timeout: 10_000 }).toBe(true);
    await expect(page.getByTestId("tip-card")).toContainText("Checking…");
    releaseCheck!();
    await expect(page.getByTestId("tip-card")).toContainText("No warning signs");
  });

test("calm, only the advice is down: still Listening, and the bottom bar says Not checking", async ({ page }) => {
  await start(page, "ok");
  await page.route("**/api/check", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }));
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
  await expect(pill(page)).toHaveText("Not checking");
  await expect(page.getByTestId("listening-timer")).toHaveCount(0);
  await expect(page.getByText("No warning signs")).toHaveCount(0);
  await expect(page.getByTestId("listening-status")).toHaveText("Not checking");
  await inkStatus(page);
  await settled(page);
  await page.screenshot({ path: proofPath("435-not-listening/calm-not-checking.png") });
});

for (const level of ["careful", "stop"] as const)
  for (const v of [
    { width: 390, height: 844, step: 0 },
    { width: 320, height: 568, step: 4 },
    { width: 360, height: 640, step: 4 },
    { width: 844, height: 390, step: 0 },
    { width: 1151, height: 691, step: 0 },
    { width: 1280, height: 800, step: 0 },
  ])
    test(`${level} ${v.width}x${v.height} step ${v.step}: one row under the card, the warning stays put, and it goes at once`, async ({ page }) => {
      await start(page, level, v.width, v.height, v.step);
      const card = page.getByTestId(`status-${level}`);
      await page.waitForTimeout(700);
      const layout = () => card.evaluate(el => [...el.children].map(child => ({text:child.textContent?.slice(0,40),height:child.getBoundingClientRect().height,marginTop:getComputedStyle(child).marginTop,marginBottom:getComputedStyle(child).marginBottom})));
      const beforeLayout = await layout();
      const before = (await card.boundingBox())!;
      const headerBefore = (await page.getByTestId("top-bar").boundingBox())!.height;
      await drop(page, "c");
      await expect(pill(page)).toHaveText("Not listening");
      await expect(row(page)).toContainText("I can't hear the call");
      await page.waitForTimeout(300);
      const after = (await card.boundingBox())!;
      const headerAfter = (await page.getByTestId("top-bar").boundingBox())!.height;
      expect(after.x).toBeCloseTo(before.x,0);
      expect(after.width).toBeCloseTo(before.width,0);
      expect(after.height, JSON.stringify({beforeLayout,afterLayout:await layout()})).toBeCloseTo(before.height,0);
      expect(after.y-headerAfter).toBeCloseTo(before.y-headerBefore,0);
      await expect(card).toBeVisible();
      const box = (await row(page).boundingBox())!;
      expect(box.y - (after.y + after.height), "12px under the card").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, "inside the screen").toBeLessThanOrEqual(v.width + 0.5);
      const button = row(page).getByRole("button", { name: "Try again" });
      await waitForWarningScrollHold(page);
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport();
      await page.screenshot({ path: proofPath(`435-not-listening/${level}-${v.width}x${v.height}-${100 + v.step * 25}.png`) });
      // The row can be brought clear of the bottom bar, and pressing it works.
      await waitForWarningScrollHold(page);
      await button.scrollIntoViewIfNeeded();
      await page.waitForTimeout(650);
      await button.click({ timeout: 3_000 });
      await expect(row(page)).toHaveCount(0);
      await expect(pill(page)).toHaveText(/^Listening(?: ·|\s)/);
      await expect(card).toBeVisible();
    });

for (const level of ["careful", "stop"] as const)
  test(`${level}: the row never costs the warning a word, and Try again can be reached`, async ({ page }) => {
    await start(page, level);
    const sizes = [[320, 568], [360, 640], [375, 667], [390, 844], [412, 732], [844, 390], [768, 1024], [1151, 691], [1280, 740], [1366, 600]];
    const read = async (withRow: boolean) => {
      const words: Record<string, string> = {};
      const stuck: string[] = [];
      for (const [width, height] of sizes)
        for (const step of [0, 1, 2, 3, 4]) {
          await page.setViewportSize({ width, height });
          const found = await page.evaluate(async ([s, id]) => {
            document.documentElement.dataset.textStep = String(s);
            await new Promise((r) => setTimeout(r, 100));
            const button = document.querySelector<HTMLElement>('[data-testid="not-hearing-try-again"]');
            button?.scrollIntoView({ block: "center", behavior: "instant" });
            const b = button?.getBoundingClientRect();
            const hit = b ? document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) : null;
            const out = { words: document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.innerText.replace(/\s+/g, " ").trim(), reached: !!hit && hit === button };
            document.querySelector("[data-listening-body]")!.scrollTo(0, 0);
            document.querySelector('[data-testid="listening"]')!.scrollTo(0, 0);
            return out;
          }, [step, `status-${level}`] as const);
          words[`${width}x${height} ${100 + step * 25}%`] = found.words.replace(/(?:Emailing Sarah[.…]|I emailed Sarah at [^.]+\.)/g, "[email status]");
          if (withRow && !found.reached) stuck.push(`${width}x${height} ${100 + step * 25}%`);
        }
      return { words, stuck };
    };
    const before = await read(false);
    await drop(page, "c");
    await expect(row(page)).toBeAttached();
    const after = await read(true);
    expect(after.words).toEqual(before.words);
    expect(after.stuck, "Try again can be reached").toEqual([]);
  });

test("Try again keeps the focus when the screen is measured again, and from Be careful to STOP", async ({ page }) => {
  await start(page, "careful", 360, 640);
  await drop(page, "c");
  const again = page.getByTestId("not-hearing-try-again");
  await again.focus();
  const blurs = await again.evaluateHandle((b) => {
    const seen = { n: 0, measured: 0, gone: 0 };
    b.addEventListener("blur", () => (seen.n += 1));
    // Chromium forgives a moment of display: none; other browsers may not, so look for it directly.
    new MutationObserver((records) => {
      for (const r of records) {
        seen.measured += 1;
        if (/display:\s*none/.test(r.oldValue ?? "")) seen.gone += 1;
      }
    }).observe(b.closest(".v5-recovery-row")!, { attributes: true, attributeFilter: ["style"], attributeOldValue: true });
    return seen;
  });
  for (const step of [2, 4, 0]) {
    await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
    await page.waitForTimeout(150);
    await expect(again).toBeFocused();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await expect(again).toBeFocused();
  for (const line of SAMPLE_LINES.slice(2, 5)) await say(page, line);
  await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "stop", { timeout: 10_000 });
  await page.waitForTimeout(150);
  await expect(again).toBeFocused();
  const seen = await blurs.evaluate((s) => s);
  expect(seen.gone).toBe(0);
  expect({ n: seen.n, gone: seen.gone }, "never lost, never taken off the screen").toEqual({ n: 0, gone: 0 });
});

test("the row there first: calm, Be careful and STOP keep every word, with the row and after it goes", async ({ page }) => {
  await start(page, "ok", 360, 640);
  await drop(page, "c");
  const card = async (level: "careful" | "stop") => {
    const read = () => page.getByTestId(`status-${level}`).evaluate(async (e) => {
      // Pressing Try again may scroll down to it; compare from the top.
      document.querySelector("[data-listening-body]")!.scrollTo({ top: 0, behavior: "instant" });
      document.querySelector('[data-testid="listening"]')!.scrollTo({ top: 0, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 200));
      return { words: (e as HTMLElement).innerText.replace(/\s+/g, " ").trim(), top: Math.round(e.getBoundingClientRect().top), drops: document.querySelector<HTMLElement>('[data-testid="listening"]')!.dataset.drops };
    });
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", level, { timeout: 10_000 });
    await expect(row(page)).toBeVisible();
    await page.waitForTimeout(700);
    const withRow = await read();
    await row(page).getByRole("button", { name: "Try again" }).click();
    await expect(row(page)).toHaveCount(0);
    await expect(pill(page)).toHaveText(/^Listening(?: ·|\s)/);
    expect(await read()).toEqual(withRow);
    return withRow.words;
  };
  await say(page, SAMPLE_LINES[1]);
  expect(await card("careful")).toContain("Please ask who they are and say you'll call back.");
  await drop(page, "c");
  for (const line of SAMPLE_LINES.slice(2, 5)) await say(page, line);
  const stop = await card("stop");
  expect(stop).toContain("I emailed Sarah");
  expect(stop).toContain("This is a false alarm");
});

for (const lang of ["en", "fr", "es"] as const)
  for (const level of ["careful", "stop"] as const)
    test(`${lang} ${level}: the label's words show whole beside the buzz, Stop listening and Aa`, async ({ page }) => {
      await previewLang(page, lang);
      await page.setViewportSize({ width: 390, height: 844 });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      for (const line of SAMPLE_LINES.slice(0, LINES[level])) await say(page, line);
      await expect(page.getByTestId("listening")).toHaveAttribute("data-level", level, { timeout: 10_000 });
      await drop(page, "c");
      await expect(pill(page)).toHaveText(messages(lang).listening.v4.notListening);
      const bad: string[] = [];
      for (const [width, height] of [[320, 568], [344, 640], [360, 640], [375, 667], [390, 844], [412, 732], [430, 932], [844, 390]])
        for (const step of [0, 1, 2, 3, 4])
          for (const contrast of ["normal", "high"]) {
            await page.setViewportSize({ width, height });
            const found = await page.evaluate(async ([s, c]) => {
              document.documentElement.dataset.textStep = String(s);
              document.documentElement.dataset.contrast = String(c);
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              const bar = document.querySelector('[data-testid="top-bar"]')!;
              const boxes = [...bar.querySelectorAll('[data-testid="listening-pill"], [data-testid="buzz-indicator"], button')].filter((e) => e.getClientRects().length);
              const out: string[] = [];
              const name = (e: Element) => (e.textContent ?? "").trim() || e.getAttribute("aria-label") || e.tagName;
              boxes.forEach((e, i) => {
                const r = e.getBoundingClientRect();
                if (r.left < -0.5 || r.right > window.innerWidth + 0.5) out.push(`${name(e)} leaves the screen`);
                const b = bar.getBoundingClientRect();
                if (r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5) out.push(`${name(e)} is taller than the bar`);
                const words = document.createRange();
                words.selectNodeContents(e);
                for (const w of words.getClientRects())
                  if (w.width > 1 && (w.left < r.left - 0.5 || w.right > r.right + 0.5 || w.top < r.top - 1.5 || w.bottom > r.bottom + 1.5)) {
                    out.push(`${name(e)}: words leave their box`);
                    break;
                  }
                for (const o of boxes.slice(i + 1)) {
                  const q = o.getBoundingClientRect();
                  if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom && q.top < r.bottom) out.push(`${name(e)} overlaps ${name(o)}`);
                }
              });
              return out;
            }, [step, contrast] as const);
            bad.push(...found.map((x) => `${width}x${height} ${100 + step * 25}% ${contrast}: ${x}`));
          }
      expect(bad).toEqual([]);
      await page.setViewportSize({ width: 320, height: 568 });
      await page.evaluate(() => (document.documentElement.dataset.contrast = "normal"));
      await settled(page);
      await page.screenshot({ path: proofPath(`435-not-listening/bar-${lang}-${level}-320-200.png`) });
    });

for (const reconnect of ["automatic", "reload"] as const) {
  test(`calm ${reconnect}: a new connection must earn its own answered check`, async ({ page }) => {
    await start(page, "ok");
    const card = page.getByTestId("tip-card");
    await expect(card).toContainText("No warning signs yet");
    let release: (() => void) | undefined;
    await page.route("**/api/check", async route => {
      await new Promise<void>(resolve => { release = resolve; });
      await route.fallback();
    });
    if (reconnect === "reload") {
      await page.reload();
    } else {
      await drop(page, "c");
      await expect(pill(page)).toHaveText("Not listening");
      await page.evaluate(() => window.__myCallHelperScript!.recovered());
    }
    await expect(page.getByTestId("listening-timer")).toBeVisible();
    await expect(card).toContainText("Checking…");
    await expect(card).not.toContainText("No warning signs");
    await say(page, "Thank you for calling.");
    await expect.poll(() => !!release).toBe(true);
    await expect(card).toContainText("Checking…");
    release!();
    await expect(card).toContainText("No warning signs yet");
  });
}
