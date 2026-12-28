import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";

// Issue 263 remaining screens: problem/error states, 404, demo start and sample-call end.
// Designer 18:51Z–02:55Z values and the one-screen rule (2:56Z).

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
}

test.describe("problem / error states", () => {
  // Item 9 (board Missing-D frames 14a-14e): white card with a 2px ink edge; Try again is the
  // full-width olive pill BELOW the card, with the underlined "Go to My calls" link under it.
  test("Granola card: white, 2px ink edge, radius 16, serif 28 title, 18px body, olive Try again below + Go to My calls", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}problem?kind=a`);
    await waitForHydration(page);
    const m = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="problem-a"]')!;
      const cs = getComputedStyle(card);
      const title = card.querySelector("h2")!;
      const tcs = getComputedStyle(title);
      const body = card.querySelector("p")!;
      const btn = document.querySelector<HTMLElement>('[data-testid="problem-try-again"]')!;
      const bcs = getComputedStyle(btn);
      const link = document.querySelector<HTMLElement>('[data-testid="problem-go-to-my-calls"]')!;
      const cr = card.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const lr = link.getBoundingClientRect();
      return {
        card: {
          bg: cs.backgroundColor,
          border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
          radius: cs.borderTopLeftRadius,
          shadow: cs.boxShadow,
          btnBelow: br.top >= cr.bottom - 0.5,
          btnFullWidth: Math.abs(br.width - cr.width) <= 1.5,
          linkBelowBtn: lr.top >= br.bottom - 0.5,
          linkText: link.textContent?.trim(),
          linkDecoration: getComputedStyle(link).textDecorationLine,
        },
        title: { family: tcs.fontFamily.toLowerCase(), weight: tcs.fontWeight, size: parseFloat(tcs.fontSize) },
        body: { family: getComputedStyle(body).fontFamily.toLowerCase(), size: parseFloat(getComputedStyle(body).fontSize) },
        button: {
          bg: bcs.backgroundColor,
          color: bcs.color,
          radius: bcs.borderTopLeftRadius,
          h: btn.getBoundingClientRect().height,
          text: btn.textContent?.trim(),
        },
      };
    });
    expect(m.card.bg).toBe("rgb(255, 255, 255)");
    expect(m.card.border).toBe("2px solid rgb(19, 20, 15)");
    expect(m.card.radius).toBe("16px");
    expect(m.card.shadow).toBe("none");
    expect(m.title.family).toContain("literata");
    expect(m.title.weight).toBe("400");
    expect(m.title.size).toBeCloseTo(28, 0);
    expect(m.body.family).toContain("atkinson");
    expect(m.body.size).toBeCloseTo(18, 0);
    expect(m.button.bg, "olive Try again").toBe("rgb(70, 82, 26)");
    expect(m.card.btnBelow, "Try again sits below the card").toBe(true);
    expect(m.card.btnFullWidth, "Try again is full width").toBe(true);
    expect(m.card.linkBelowBtn, "Go to My calls sits under Try again").toBe(true);
    expect(m.card.linkText).toBe("Go to My calls");
    expect(m.card.linkDecoration).toContain("underline");
    expect(m.button.color).toBe("rgb(255, 255, 255)");
    expect(m.button.radius).toBe("999px");
    expect(m.button.h).toBeGreaterThanOrEqual(56);
    expect(m.button.text).toBe("Try again");
  });

  for (const kind of ["a", "b", "e"] as const) {
    for (const step of [0, 4] as const) {
      test(`one screen: problem ${kind} 390x844 ${step === 0 ? "100" : "200"}%`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(`${APP}problem?kind=${kind}`);
        await waitForHydration(page);
        await expect(page.getByTestId(`problem-${kind}`)).toBeVisible();
        await page.waitForTimeout(150);
        // Issue 375: at 200% the bar un-pins and the page scrolls, with the pill
        // until Try again is on screen.
        const fit = await page.evaluate(
          () => document.querySelector<HTMLElement>('[data-testid="problem-page"]')!.dataset.barFit!,
        );
        if (fit === "unpinned") {
          expect(
            await page.evaluate(() => !!document.querySelector('[data-testid="more-below"]')),
            "the pill while Try again is below the fold",
          ).toBe(true);
          const inView = await page.evaluate(() => {
            scrollTo(0, document.documentElement.scrollHeight);
            const btn = document.querySelector<HTMLElement>('[data-testid="problem-try-again"], [data-testid="problem-go-to-my-calls"]')!;
            const r = btn.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
          });
          expect(inView, "Try again reached at the bottom").toBe(true);
        } else {
          expect(await overflow(page), "no vertical scroll").toBeLessThanOrEqual(0);
          const inView = await page.evaluate(() => {
            const card = document.querySelector('[data-testid^="problem-"]')!;
            const cr = card.getBoundingClientRect();
            const btn = document.querySelector<HTMLElement>('[data-testid="problem-try-again"], [data-testid="problem-go-to-my-calls"]')!;
            const r = btn.getBoundingClientRect();
            const cardIn = cr.top >= 0 && cr.bottom <= window.innerHeight + 0.5;
            const btnIn =
              r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
            return cardIn && btnIn;
          });
          expect(inView, "card and its buttons on screen").toBe(true);
        }
      });
    }
  }
});

test.describe("404 / not found", () => {
  test.use({ allowedConsoleErrors: [/404/] });

  test("Granola 404: full top bar, serif 36 'I can't find this page.', olive pill, olive band 48px under the pill", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const res = await page.goto(`${APP}this-page-does-not-exist`);
    expect(res?.status()).toBe(404);
    await waitForHydration(page);
    const box = page.getByTestId("not-found");
    await expect(box.getByRole("heading", { level: 1 })).toHaveText("I can't find this page.");
    const go = box.getByRole("link", { name: "Go to My calls" });
    await expect(go).toHaveAttribute("href", "/my-calls");
    // Issue 282: the full top bar stays on the 404.
    await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
    await expect(page.getByTestId("top-bar-my-calls")).toHaveText("My calls");
    const m = await page.evaluate(() => {
      const wrap = document.querySelector('[data-testid="not-found"]')!;
      const title = wrap.querySelector("h1")!;
      const cs = getComputedStyle(title);
      const btn = wrap.querySelector("a")!;
      const bcs = getComputedStyle(btn);
      const br0 = btn.getBoundingClientRect();
      const band = document.querySelector('[data-testid="not-found-band"]')!;
      const bandCs = getComputedStyle(band);
      const card = band.firstElementChild as HTMLElement;
      const cardCs = getComputedStyle(card);
      const bandTitle = card.querySelector("p")!;
      const bandBtn = card.querySelector("a")!;
      const r = wrap.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const lr = wrap.querySelector("p")!.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      return {
        align: getComputedStyle(wrap.firstElementChild!).alignItems,
        family: cs.fontFamily.toLowerCase(),
        weight: cs.fontWeight,
        size: parseFloat(cs.fontSize),
        titleTop: tr.top,
        lineGap: lr.top - tr.bottom,
        pillGap: br.top - lr.bottom,
        bg: bcs.backgroundColor,
        color: bcs.color,
        radius: bcs.borderTopLeftRadius,
        h: br.height,
        centered: Math.abs(r.left + r.width / 2 - window.innerWidth / 2) < 2,
        band: {
          bg: bandCs.backgroundColor,
          radius: bandCs.borderTopLeftRadius,
          margin: bandCs.margin,
          top: band.getBoundingClientRect().top,
          gap: band.getBoundingClientRect().top - br0.bottom,
        },
        card: {
          bg: cardCs.backgroundColor,
          radius: cardCs.borderTopLeftRadius,
          padding: cardCs.padding,
        },
        bandTitle: {
          family: getComputedStyle(bandTitle).fontFamily.toLowerCase(),
          size: parseFloat(getComputedStyle(bandTitle).fontSize),
          text: bandTitle.textContent?.trim(),
        },
        bandBtn: {
          bg: getComputedStyle(bandBtn).backgroundColor,
          color: getComputedStyle(bandBtn).color,
          radius: getComputedStyle(bandBtn).borderTopLeftRadius,
          text: bandBtn.textContent?.trim(),
          href: bandBtn.getAttribute("href"),
        },
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
      };
    });
    expect(m.align).toBe("center");
    expect(m.family).toContain("literata");
    expect(m.weight).toBe("400");
    expect(m.size).toBeCloseTo(36, 0);
    expect(m.titleTop).toBeCloseTo(120, 0);
    expect(m.lineGap).toBeCloseTo(12, 0);
    expect(m.pillGap).toBeCloseTo(24, 0);
    // V3 olive primaries: the Go to My calls pill is the brand olive with white text.
    expect(m.bg).toBe("rgb(70, 82, 26)");
    expect(m.color).toBe("rgb(255, 255, 255)");
    expect(m.radius).toBe("999px");
    expect(m.h).toBeGreaterThanOrEqual(56);
    expect(m.centered).toBe(true);
    expect(m.band.bg).toBe("rgb(201, 214, 91)");
    expect(m.band.radius).toBe("24px");
    expect(m.band.margin).toBe("0px 16px 64px");
    expect(m.band.gap, "band 48px under the pill on 390x844").toBeCloseTo(48, 0);
    expect(m.scrollH, "hero plus band fit at 390x844 100%").toBeLessThanOrEqual(m.innerH);
    expect(m.card.bg).toBe("rgb(255, 255, 255)");
    expect(m.card.radius).toBe("16px");
    expect(m.card.padding).toBe("24px");
    expect(m.bandTitle.family).toContain("literata");
    expect(m.bandTitle.size).toBeCloseTo(40, 0);
    expect(m.bandTitle.text).toBe("Hear how it works in one minute.");
    expect(m.bandBtn.bg).toBe("rgb(70, 82, 26)");
    expect(m.bandBtn.color).toBe("rgb(255, 255, 255)");
    expect(m.bandBtn.radius).toBe("999px");
    expect(m.bandBtn.text).toBe("Try a sample call");
    expect(m.bandBtn.href).toBe("/demo");
    await go.click();
    await expect(page).toHaveURL(/\/my-calls$/);
  });

  test("laptop 404: Literata 56 title and the band 48px under the pill", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${APP}no-such-page-here`);
    await waitForHydration(page);
    const m = await page.evaluate(() => {
      const title = document.querySelector('[data-testid="not-found"] h1')!;
      const band = document.querySelector('[data-testid="not-found-band"]')!;
      return {
        size: parseFloat(getComputedStyle(title).fontSize),
        top: title.getBoundingClientRect().top,
        bandTop: band.getBoundingClientRect().top,
        bandW: band.getBoundingClientRect().width,
        innerH: window.innerHeight,
        innerW: window.innerWidth,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.size).toBeCloseTo(56, 0);
    expect(m.top).toBeCloseTo(120, 0);
    expect(m.bandTop, "band on the first screen at 1280x800").toBeLessThan(m.innerH);
    expect(m.bandW).toBeCloseTo(m.innerW - 80, 0);
    expect(m.scrollX).toBe(0);
  });

  for (const step of [0, 4] as const) {
    test(`404 390x844 ${step === 0 ? "100" : "200"}%: band 48px under the pill`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(`${APP}no-such-page-here`);
      await waitForHydration(page);
      await expect(page.getByTestId("not-found")).toBeVisible();
      const m = await page.evaluate(() => {
        const band = document.querySelector('[data-testid="not-found-band"]')!;
        const pill = document.querySelector('[data-testid="not-found-go"]')!.getBoundingClientRect();
        return {
          gap: band.getBoundingClientRect().top - pill.bottom,
          scrollX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(m.gap, "band 48px under the pill").toBeCloseTo(48, 0);
      expect(m.scrollX, "no sideways scroll").toBe(0);
    });
  }
});

async function holdAudioUntilPress(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    let pressed = false;
    window.addEventListener("click", (e) => {
      if (e.isTrusted) pressed = true;
    }, true);
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (!pressed) void super.suspend();
      }
      get state(): AudioContextState {
        return pressed ? super.state : "suspended";
      }
      resume(): Promise<void> {
        return pressed ? super.resume() : new Promise(() => {});
      }
    } as typeof AudioContext;
  });
}

test.describe("demo start screen", () => {
  test("V3 values and one screen at 390x844, 100% and 200%", async ({ page }) => {
    for (const step of [0, 4] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await holdAudioUntilPress(page);
      await page.goto(`${APP}demo`);
      await expect(page.getByTestId("demo-start-button")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Try a practice call first.");
      await expect(page.getByText("About one minute")).toBeVisible();
      await expect(page.getByText("It doesn't use your microphone")).toBeVisible();
      await expect(page.getByText("It's saved in My calls as a sample", { exact: true })).toBeVisible();
      await expect(page.getByText("Nothing is saved", { exact: true })).toHaveCount(0);
      await expect(page.getByText("Turn your volume up so you can hear it.")).toBeVisible();
      await expect(page.getByTestId("top-bar-demo-title")).toHaveText("Sample call");
      const m = await page.evaluate(() => {
        const h1 = document.querySelector("h1")!;
        const cs = getComputedStyle(h1);
        const btn = document.querySelector('[data-testid="demo-start-button"]')!;
        const bcs = getComputedStyle(btn);
        const r = btn.getBoundingClientRect();
        const label = btn.querySelector("span")!;
        const range = document.createRange();
        range.selectNodeContents(label);
        const lines = Array.from(range.getClientRects()).filter((x) => x.width > 0 && x.height > 0).length;
        const hint = document.querySelector("[class*='hint']")!;
        return {
          family: cs.fontFamily.toLowerCase(), weight: cs.fontWeight, size: parseFloat(cs.fontSize), lineHeight: parseFloat(cs.lineHeight),
          bg: bcs.backgroundColor, color: bcs.color, radius: bcs.borderTopLeftRadius, h: r.height,
          buttonIn: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth,
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          lines, label: label.textContent?.trim(), fits: btn.scrollWidth <= btn.clientWidth + 1,
          hintSize: parseFloat(getComputedStyle(hint).fontSize),
        };
      });
      expect(m.family).toContain("literata");
      expect(m.weight).toBe("400");
      expect(m.size).toBeCloseTo(40, 0);
      expect(m.lineHeight).toBeCloseTo(60, 0);
      expect(m.bg).toBe("rgb(70, 82, 26)");
      expect(m.color).toBe("rgb(255, 255, 255)");
      expect(m.radius).toBe("999px");
      expect(m.h).toBeGreaterThanOrEqual(64);
      expect(m.label).toBe("Start the practice call");
      // Designer (PR 478): it grows with the text, 17px to 22px.
      expect(m.hintSize).toBeCloseTo(step === 4 ? 22 : 17, 0);
      expect(m.buttonIn, `step ${step}: Start button on screen`).toBe(true);
      expect(m.overflow, `step ${step}: no vertical scroll`).toBeLessThanOrEqual(0);
      // Issue 475: the label holds its size from 150% on (issue 472's rule), so at 200% it takes two lines.
      expect(m.lines, `step ${step}: Start the practice call's lines`).toBe(step === 4 ? 2 : 1);
      expect(m.fits, `step ${step}: label fits inside the pill`).toBe(true);
      if (step === 0) await page.screenshot({ path: proofPath("401-demo-390x844-100.png") });
    }
  });

  test("401 the sample's truthful third tick wraps fully under its mark at 320x568 200%", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await holdAudioUntilPress(page);
    await page.goto(`${APP}demo`);
    const screen = page.getByTestId("demo-start-screen");
    const third = screen.locator("ul > li").nth(2);
    await expect(third).toHaveText("It's saved in My calls as a sample");
    await expect(screen.getByText("Nothing is saved", { exact: true })).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const metrics = await third.evaluate((row) => {
      const text = row.querySelector("span")!;
      const mark = row.querySelector("svg")!.getBoundingClientRect();
      const box = row.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(text);
      const lines = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      const pin = document.querySelector('[data-testid="demo-start-button"]')!.parentElement!.getBoundingClientRect();
      return {
        lineCount: lines.length,
        textFits: text.scrollWidth <= text.clientWidth + 1 && text.scrollHeight <= text.clientHeight + 1,
        aligned: lines.every((r) => r.left >= mark.right - 0.5 && r.right <= box.right + 0.5),
        font: getComputedStyle(text).fontSize,
        firstFont: getComputedStyle(row.parentElement!.querySelector("li span")!).fontSize,
        abovePin: Math.max(...lines.map((r) => r.bottom)) <= pin.top + 1,
        belowTop: Math.min(...lines.map((r) => r.top)) >= 0,
        overflowX: document.documentElement.scrollWidth - innerWidth,
      };
    });
    console.log("401 tick geometry", JSON.stringify(metrics));
    expect(metrics.lineCount).toBeGreaterThan(1);
    expect(metrics.aligned).toBe(true);
    expect(metrics.font).toBe(metrics.firstFont);
    expect(metrics.font).toBe("28px");
    expect(metrics.textFits).toBe(true);
    expect(metrics.abovePin).toBe(true);
    expect(metrics.belowTop).toBe(true);
    expect(metrics.overflowX).toBe(0);
    await expect(page.getByTestId("demo-start-button")).toBeInViewport();
    await page.screenshot({ path: proofPath("401-demo-320x568-200.png") });
  });
});

test.describe("sample call end", () => {
  const DEMO = {
    id: "demo-end-1", demo: true, startTime: "2026-12-20T10:00:00.000Z", length: 40, title: "Sample call",
    about: ["Kevin called about the account."], notes: ["Said he was Kevin."],
    fullText: "Hi, this is Kevin from the phone company.", verdict: "stop",
    reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
    todoStates: {}, falseAlarm: false, hungUp: true,
  };
  async function seedCall(page: Page, call: Record<string, unknown>) {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (c) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall(c);
    }, call);
  }
  test("practice bar: line, line, olive Start on a real call", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    const bar = page.getByTestId("practice-bar");
    await expect(bar).toBeVisible();
    await expect(page.getByTestId("sample-end")).toHaveCount(0);
    await expect(bar.getByText("That was a practice call.", { exact: true })).toBeVisible();
    await expect(bar.getByText("On a real call, I save notes like these for you.", { exact: true })).toBeVisible();
    const m = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="practice-bar"]')!;
      const line1 = bar.querySelector("p")!;
      const line2 = bar.querySelector('[class*="practiceLine2"]')!;
      const start = bar.querySelector("button")!;
      const l1 = getComputedStyle(line1), l2 = getComputedStyle(line2), sc = getComputedStyle(start);
      const br = bar.getBoundingClientRect(), sr = start.getBoundingClientRect();
      return {
        bar: { bg: getComputedStyle(bar).backgroundColor, radius: getComputedStyle(bar).borderTopLeftRadius, padTop: parseFloat(getComputedStyle(bar).paddingTop), padLeft: parseFloat(getComputedStyle(bar).paddingLeft) },
        line1: { family: l1.fontFamily.toLowerCase(), weight: l1.fontWeight, size: parseFloat(l1.fontSize), color: l1.color },
        line2: { text: line2.textContent?.trim(), size: parseFloat(l2.fontSize), color: l2.color },
        start: { text: start.textContent?.trim(), bg: sc.backgroundColor, color: sc.color, radius: sc.borderTopLeftRadius, h: sr.height },
        startIn: sr.top >= 0 && sr.bottom <= window.innerHeight,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.bar.bg).toBe("rgb(238, 240, 223)");
    expect(m.bar.radius).toBe("16px");
    expect(m.bar.padTop).toBeCloseTo(16, 0);
    expect(m.bar.padLeft).toBeCloseTo(20, 0);
    expect(m.line1.family).toContain("atkinson");
    expect(m.line1.family).not.toContain("literata");
    expect(m.line1.weight).toBe("700");
    expect(m.line1.size).toBeCloseTo(20, 0);
    expect(m.line1.color).toBe("rgb(19, 20, 15)");
    expect(m.line2.text).toBe("On a real call, I save notes like these for you.");
    expect(m.line2.size).toBeCloseTo(17, 0);
    expect(m.line2.color).toBe("rgb(74, 75, 70)");
    expect(m.start.text).toBe("Start on a real call");
    expect(m.start.bg).toBe("rgb(70, 82, 26)");
    expect(m.start.color).toBe("rgb(255, 255, 255)");
    expect(m.start.radius).toBe("999px");
    expect(m.start.h).toBeGreaterThanOrEqual(56);
    expect(m.startIn).toBe(true);
    expect(m.overflowX).toBeLessThanOrEqual(0);
  });
  test("Start on a real call opens the microphone step when permission is not granted yet", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.permissions.query = (async () => ({ state: "prompt" }) as PermissionStatus) as typeof navigator.permissions.query;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    await page.getByRole("button", { name: "Start on a real call" }).click();
    await expect(page).toHaveURL(/\/allow-microphone$/);
  });
  test("one screen: title starts above the fold, the bar under it", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    await expect(page.getByTestId("call-title")).toBeVisible();
    await expect(page.getByTestId("practice-bar")).toBeVisible();
    const m = await page.evaluate(() => {
      const title = document.querySelector('[data-testid="call-title"]')!.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="practice-bar"]')!.getBoundingClientRect();
      return {
        titleIn: title.top >= 0 && title.top <= window.innerHeight + 1,
        barIn: bar.top >= 0 && bar.bottom <= window.innerHeight + 1,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.titleIn, "title starts above the fold").toBe(true);
    expect(m.barIn, "bar under it").toBe(true);
    expect(m.overflowX, "no sideways scroll").toBeLessThanOrEqual(0);
  });
  test("a short phone still reaches everything", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    const bar = page.getByTestId("practice-bar");
    await bar.scrollIntoViewIfNeeded();
    const m = await page.evaluate(() => {
      const box = document.querySelector('[data-testid="practice-bar"]')!.getBoundingClientRect();
      return {
        barIn: box.top >= 0 && box.bottom <= window.innerHeight + 1,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.barIn, "320x568 scrolled: bar bottom reachable").toBe(true);
    expect(m.overflowX, "320x568: no sideways scroll").toBeLessThanOrEqual(0);
  });
  test("the bar never covers the title", async ({ page }) => {
    for (const width of [390, 1280] as const) {
      for (const contrast of ["normal", "high"] as const) {
        await page.setViewportSize({ width, height: 844 });
        await seedSettings(page, { textStep: 0, contrast });
        await seedCall(page, DEMO);
        await page.goto(`${APP}call?id=${DEMO.id}`);
        await expect(page.getByTestId("call-title")).toBeVisible();
        await expect(page.getByTestId("practice-bar")).toBeVisible();
        const m = await page.evaluate(() => {
          const title = document.querySelector('[data-testid="call-title"]')!.getBoundingClientRect();
          const bar = document.querySelector('[data-testid="practice-bar"]')!.getBoundingClientRect();
          return { gap: bar.top - title.bottom };
        });
        expect(m.gap, `${width}px ${contrast}: bar below the title`).toBeGreaterThanOrEqual(-1);
      }
    }
  });
  test("a real call has no practice bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, { ...DEMO, id: "real-1", demo: undefined, title: "Dr. Patel's office", verdict: "ok", reasons: [], hungUp: false });
    await page.goto(`${APP}call?id=real-1`);
    await expect(page.getByTestId("call-summary")).toBeVisible();
    await expect(page.getByTestId("practice-bar")).toHaveCount(0);
  });
});
