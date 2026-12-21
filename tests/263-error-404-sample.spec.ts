import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 263 remaining screens: problem/error states, 404, demo start and sample-call end.
// Designer 18:51Z–02:55Z values and the one-screen rule (2:56Z).

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
}

test.describe("problem / error states", () => {
  // Item 9 (board Missing-D frames 14a-14e): white card with a 2px ink edge; Try again is the
  // full-width olive pill BELOW the card, with the underlined "Go to My calls" link under it.
  test("Granola card: white, 2px ink edge, radius 16, serif 24 title, 18px body, olive Try again below + Go to My calls", async ({ page }) => {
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
    expect(m.title.size).toBeCloseTo(24, 0);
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
        expect(await overflow(page), "no vertical scroll").toBeLessThanOrEqual(0);
        const inView = await page.evaluate(() => {
          const card = document.querySelector('[data-testid^="problem-"]')!;
          const cr = card.getBoundingClientRect();
          const btn = card.querySelector("button");
          if (!btn) return cr.top >= 0 && cr.bottom <= window.innerHeight + 0.5;
          const r = btn.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
        });
        expect(inView, "card (and Try again when shown) on screen").toBe(true);
      });
    }
  }
});

test.describe("404 / not found", () => {
  test.use({ allowedConsoleErrors: [/404/] });

  test("Granola 404: full top bar, serif 36 'I can't find this page.', olive pill, olive band below the fold", async ({ page }) => {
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
      const band = document.querySelector('[data-testid="not-found-band"]')!;
      const bandCs = getComputedStyle(band);
      const card = band.firstElementChild as HTMLElement;
      const cardCs = getComputedStyle(card);
      const bandTitle = card.querySelector("p")!;
      const bandBtn = card.querySelector("a")!;
      const r = wrap.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      return {
        align: getComputedStyle(wrap.firstElementChild!).alignItems,
        family: cs.fontFamily.toLowerCase(),
        weight: cs.fontWeight,
        size: parseFloat(cs.fontSize),
        titleTop: tr.top,
        pillGap: br.top - tr.bottom,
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
          belowFold: band.getBoundingClientRect().top > window.innerHeight,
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
    expect(m.pillGap).toBeCloseTo(24, 0);
    // V3 olive primaries: the Go to My calls pill is the brand olive with white text.
    expect(m.bg).toBe("rgb(70, 82, 26)");
    expect(m.color).toBe("rgb(255, 255, 255)");
    expect(m.radius).toBe("999px");
    expect(m.h).toBeGreaterThanOrEqual(56);
    expect(m.centered).toBe(true);
    expect(m.band.bg).toBe("rgb(201, 214, 91)");
    expect(m.band.radius).toBe("24px");
    expect(m.band.margin).toBe("64px 40px");
    expect(m.band.belowFold, "band starts below the fold on 390x844").toBe(true);
    expect(m.scrollH, "404 is the one page allowed to scroll").toBeGreaterThan(m.innerH);
    expect(m.card.bg).toBe("rgb(255, 255, 255)");
    expect(m.card.radius).toBe("16px");
    expect(m.card.padding).toBe("40px");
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

  test("laptop 404: Literata 56 title and the band below the fold", async ({ page }) => {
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
    expect(m.bandTop).toBeGreaterThan(m.innerH);
    expect(m.bandW).toBeCloseTo(m.innerW - 80, 0);
    expect(m.scrollX).toBe(0);
  });

  for (const step of [0, 4] as const) {
    test(`404 390x844 ${step === 0 ? "100" : "200"}%: band below the fold, the page scrolls`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(`${APP}no-such-page-here`);
      await waitForHydration(page);
      await expect(page.getByTestId("not-found")).toBeVisible();
      const m = await page.evaluate(() => {
        const band = document.querySelector('[data-testid="not-found-band"]')!;
        return {
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          bandTop: band.getBoundingClientRect().top,
          innerH: window.innerHeight,
          scrollX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(m.overflow, "404 scrolls").toBeGreaterThan(0);
      expect(m.bandTop, "band starts below the fold").toBeGreaterThan(m.innerH);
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
      await expect(page.getByText("Nothing is saved")).toBeVisible();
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
          overflow: document.documentElement.scrollHeight - window.innerHeight, whiteSpace: bcs.whiteSpace,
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
      expect(m.hintSize).toBeCloseTo(17, 0);
      expect(m.buttonIn, `step ${step}: Start button on screen`).toBe(true);
      expect(m.overflow, `step ${step}: no vertical scroll`).toBeLessThanOrEqual(0);
      expect(m.lines, `step ${step}: Start the practice call stays on one line`).toBe(1);
      expect(m.fits, `step ${step}: label fits inside the pill`).toBe(true);
      if (step === 4) expect(m.whiteSpace).toBe("nowrap");
    }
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
  test("V3 practice end: green tick, Literata 40/56 title, one real-call line, olive Start on a real call, outline Read the practice notes, Not now", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    const end = page.getByTestId("sample-end");
    await expect(end).toBeVisible();
    await expect(end.getByRole("heading", { level: 1 })).toHaveText("That was a practice call.");
    await expect(end).toContainText("On a real call, I do the same: I write notes, and I show STOP if they ask for a code, money or your screen.");
    await expect(page.getByTestId("sample-end-read-notes")).toHaveText("Read the practice notes");
    await expect(page.getByTestId("sample-end-not-now")).toHaveText("Not now");
    const m = await page.evaluate(() => {
      const end = document.querySelector('[data-testid="sample-end"]')!;
      const tick = end.querySelector("[class*='tick']")!;
      const title = end.querySelector("h1")!;
      const line = end.querySelector("p")!;
      const start = document.querySelector('[data-testid="sample-end-start"]')!;
      const read = document.querySelector('[data-testid="sample-end-read-notes"]')!;
      const notNow = document.querySelector('[data-testid="sample-end-not-now"]')!;
      const rcs = getComputedStyle(read), scs = getComputedStyle(start), tcs = getComputedStyle(title), ncs = getComputedStyle(notNow);
      const sr = start.getBoundingClientRect(), rr = read.getBoundingClientRect(), nr = notNow.getBoundingClientRect(), tr = tick.getBoundingClientRect();
      return {
        tick: { bg: getComputedStyle(tick).backgroundColor, color: getComputedStyle(tick).color, w: tr.width, h: tr.height, radius: getComputedStyle(tick).borderTopLeftRadius },
        title: { family: tcs.fontFamily.toLowerCase(), weight: tcs.fontWeight, size: parseFloat(tcs.fontSize), lineHeight: parseFloat(tcs.lineHeight) },
        line: { size: parseFloat(getComputedStyle(line).fontSize), text: line.textContent?.trim() },
        start: { text: start.textContent?.trim(), bg: scs.backgroundColor, color: scs.color, radius: scs.borderTopLeftRadius, h: sr.height },
        read: { text: read.textContent?.trim(), bg: rcs.backgroundColor, color: rcs.color, borderWidth: parseFloat(rcs.borderTopWidth), borderStyle: rcs.borderTopStyle, borderColor: rcs.borderTopColor, radius: rcs.borderTopLeftRadius, h: rr.height },
        notNow: { text: notNow.textContent?.trim(), decoration: ncs.textDecorationLine, h: nr.height },
        startIn: sr.top >= 0 && sr.bottom <= window.innerHeight, readIn: rr.top >= 0 && rr.bottom <= window.innerHeight, notNowIn: nr.top >= 0 && nr.bottom <= window.innerHeight,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.tick.w).toBeCloseTo(64, 0);
    expect(m.tick.h).toBeCloseTo(64, 0);
    expect(m.tick.radius).toBe("50%");
    expect(m.tick.bg).toBe("rgb(232, 242, 234)");
    expect(m.tick.color).toBe("rgb(47, 122, 23)");
    expect(m.title.family).toContain("literata");
    expect(m.title.weight).toBe("400");
    expect(m.title.size).toBeCloseTo(40, 0);
    expect(m.title.lineHeight).toBeCloseTo(56, 0);
    expect(m.line.text).toBe("On a real call, I do the same: I write notes, and I show STOP if they ask for a code, money or your screen.");
    expect(m.start.text).toBe("Start on a real call");
    expect(m.start.bg).toBe("rgb(70, 82, 26)");
    expect(m.start.color).toBe("rgb(255, 255, 255)");
    expect(m.start.radius).toBe("999px");
    expect(m.start.h).toBeGreaterThanOrEqual(64);
    expect(m.read.text).toBe("Read the practice notes");
    expect(m.read.bg).toBe("rgb(255, 255, 255)");
    expect(m.read.color).toBe("rgb(19, 20, 15)");
    expect(m.read.borderStyle).toBe("solid");
    expect(m.read.borderWidth).toBeGreaterThanOrEqual(1);
    expect(m.read.borderColor).toBe("rgb(19, 20, 15)");
    expect(m.read.radius).toBe("999px");
    expect(m.read.h).toBeGreaterThanOrEqual(64);
    expect(m.notNow.text).toBe("Not now");
    expect(m.notNow.decoration).toContain("underline");
    expect(m.notNow.h).toBeGreaterThanOrEqual(44);
    expect(m.startIn).toBe(true);
    expect(m.readIn).toBe(true);
    expect(m.notNowIn).toBe(true);
    expect(m.overflowX).toBeLessThanOrEqual(0);
    await page.getByTestId("sample-end-not-now").click();
    await expect(page).toHaveURL(/\/my-calls$/);
  });
  test("Start on a real call opens the microphone step when permission is not granted yet", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.permissions.query = (async () => ({ state: "prompt" }) as PermissionStatus) as typeof navigator.permissions.query;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    await page.getByTestId("sample-end-start").click();
    await expect(page).toHaveURL(/\/allow-microphone$/);
  });
  test("Read the practice notes opens the saved call notes", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    await page.getByTestId("sample-end-read-notes").click();
    await expect(page.getByTestId("call-summary")).toBeVisible();
    await expect(page.getByTestId("call-summary")).toHaveAttribute("data-demo", "true");
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    await expect(page.getByTestId("sample-end")).toHaveCount(0);
  });
  test("one screen: sample end on screen at 390x844, 100% and 200%", async ({ page }) => {
    for (const step of [0, 4] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await seedCall(page, DEMO);
      await page.goto(`${APP}call?id=${DEMO.id}`);
      await expect(page.getByTestId("sample-end")).toBeVisible();
      const m = await page.evaluate(() => {
        const end = document.querySelector('[data-testid="sample-end"]')!.getBoundingClientRect();
        const notNow = document.querySelector('[data-testid="sample-end-not-now"]')!.getBoundingClientRect();
        return {
          endIn: end.top >= 0 && end.bottom <= window.innerHeight + 1,
          notNowIn: notNow.top >= 0 && notNow.bottom <= window.innerHeight + 1,
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(m.endIn, `step ${step}: practice end on screen`).toBe(true);
      expect(m.notNowIn, `step ${step}: Not now on screen`).toBe(true);
      expect(m.overflow, `step ${step}: no vertical scroll`).toBeLessThanOrEqual(1);
      expect(m.overflowX, `step ${step}: no sideways scroll`).toBeLessThanOrEqual(0);
    }
  });
  test("a real call has no practice end screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedCall(page, { ...DEMO, id: "real-1", demo: undefined, title: "Dr. Patel's office", verdict: "ok", reasons: [], hungUp: false });
    await page.goto(`${APP}call?id=real-1`);
    await expect(page.getByTestId("call-summary")).toBeVisible();
    await expect(page.getByTestId("sample-end")).toHaveCount(0);
  });
});
