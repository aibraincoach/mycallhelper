import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

const before = process.env.MCH_V5_BEFORE === "1";
const sizes = [{ width: 390, height: 844, step: 0 }, { width: 1366, height: 768, step: 0 }, { width: 320, height: 568, step: 4 }] as const;

for (const { width, height, step } of sizes) {
  test(`V5 front, microphone and sample start ${width}x${height} at ${100 + step * 25}%`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.addInitScript(() => {
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor(options?: AudioContextOptions) { super(options); void super.suspend(); }
        get state(): AudioContextState { return "suspended"; }
        resume(): Promise<void> { return new Promise(() => {}); }
      } as typeof AudioContext;
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => { throw new DOMException("Test blocked microphone", "NotAllowedError"); }, configurable: true });
    });
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: info.outputPath(`${name}-${width}x${height}-${100 + step * 25}.png`), animations: "disabled" });
      if (!before) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    const shortLargeFit = async (screen: string, main: string) => {
      if (before || width !== 320) return;
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => page.getByTestId(screen).evaluate((el, id) => {
        const action = el.querySelector(`[data-testid="${id}"]`);
        const heading = el.querySelector("h1");
        return action && heading ? action.getBoundingClientRect().top - heading.getBoundingClientRect().bottom : -1;
      }, main)).toBeCloseTo(16, 0);
      const metrics = await page.getByTestId(screen).evaluate((el, main) => {
        const h = el.querySelector("h1")!.getBoundingClientRect();
        const b = el.querySelector(`[data-testid="${main}"]`)!.getBoundingClientRect();
        const dock = el.querySelector('[data-v5-page-dock]')!;
        const cue = document.querySelector('[data-testid="more-below"]')?.getBoundingClientRect();
        return { headingTop: h.top, headingBottom: h.bottom, mainTop: b.top, mainBottom: b.bottom,
          dockPosition: getComputedStyle(dock).position, firstAction: dock.firstElementChild?.getAttribute("data-v5-button"),
          headingSize: getComputedStyle(el.querySelector("h1")!).fontSize,
          secondGap: dock.children.length > 1 ? dock.children[1].getBoundingClientRect().top - b.bottom : null,
          readingOrder: el.querySelector("h1")!.nextElementSibling === dock && dock.nextElementSibling?.tagName === "P",
          cueTop: cue?.top, cueBottom: cue?.bottom };
      }, main);
      console.log("V5 short-large front fit", screen, metrics);
      expect(metrics.dockPosition).toBe("static");
      expect(metrics.firstAction).toBe("main");
      expect.soft(metrics.headingBottom, `${screen} whole heading`).toBeLessThanOrEqual(height);
      expect(metrics.headingSize).toBe("44px");
      expect(metrics.readingOrder).toBe(true);
      if (metrics.secondGap !== null) expect(metrics.secondGap).toBeCloseTo(16, 0);
      // The designer allows the button to require scrolling. It must be reachable.
      await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown", "true");
    };
    await page.goto(APP);
    await expect(page.getByTestId("front-page")).toBeVisible();
    await shortLargeFit("front-page", "welcome-try-sample");
    if (!before) await expect(page.getByTestId("more-below")).toHaveAttribute("data-shown", "true");
    await capture("front");
    if (!before && width === 1366) await page.screenshot({ path: info.outputPath("front-full-1366x768-100.png"), fullPage: true, animations: "disabled" });
    if (!before) {
      const cue = page.getByTestId("more-below");
      await expect(cue).toHaveAttribute("data-shown", "true");
      const fit = await cue.evaluate(el => {
        const hint = el.getBoundingClientRect();
        const title = document.querySelector('[data-testid="front-page"] h1')!.getBoundingClientRect();
        const dock = document.querySelector<HTMLElement>('[data-v5-page-dock]')!;
        const edge = getComputedStyle(dock).position === "fixed" ? dock.getBoundingClientRect().top : innerHeight;
        const tagged = [...document.querySelectorAll('[data-v5-warning-note]')].filter(note => note.getClientRects().length).map(note => note.getBoundingClientRect());
        return { titleBottom: title.bottom, cueTop: hint.top, cueBottom: hint.bottom, edge,
          noteAtEdge: tagged.some(note => note.bottom > edge - 64 && note.top < edge),
          mode: (el as HTMLElement).dataset.mode,
          gap: parseFloat(getComputedStyle(dock).gap), position: getComputedStyle(dock).position };
      });
      console.log("V5 front cue", width, height, step, fit);
      expect(fit.cueBottom).toBeCloseTo(fit.edge, 0);
      expect.soft(fit.titleBottom).toBeLessThanOrEqual(fit.cueTop);
      if (fit.noteAtEdge) expect(fit.mode).toBe("row");
      if (width < 600 && fit.position === "fixed") expect(fit.gap).toBe(16);
      if (width === 320) {
        await expect(cue).toHaveAttribute("data-no-dock-row", "true");
        expect(await page.locator("main.page").evaluate(el => getComputedStyle(el).clipPath)).not.toBe("none");
        await cue.getByRole("button", { includeHidden: true }).click();
        await expect(page.getByTestId("welcome-try-sample")).toBeInViewport({ ratio: 1 });
      } else await page.evaluate(() => window.scrollBy(0, 80));
      await expect(cue).toHaveAttribute("data-shown", "false");
      if (width === 320) expect(await page.locator("main.page").evaluate(el => getComputedStyle(el).clipPath)).toBe("none");
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(cue).toHaveAttribute("data-shown", "false");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Put the call on speaker. I'll listen and tell you if it sounds like a scam.");
      const example = page.getByTestId("front-example");
      await expect(example.getByTestId("front-example-stop")).toHaveAttribute("data-v5-card", "stop");
      await expect(example.locator('[data-testid="front-example-note"]:visible')).toHaveCount(width < 600 ? 1 : 5);
      await expect(example.locator("[data-v5-button]")).toHaveCount(0);
      await expect(page.getByTestId("front-stat")).toHaveCount(3);
      if (width === 1366) {
        const actions = (await page.getByTestId("front-open-app").boundingBox())!;
        expect(actions.y + actions.height).toBeCloseTo(248, 0);
        await expect(example.getByTestId("front-example-stop")).toBeInViewport({ ratio: 0.99 });
      }
    }
    await page.goto(`${APP}allow-microphone`);
    await expect(page.getByTestId("allow-microphone-screen")).toBeVisible();
    await shortLargeFit("allow-microphone-screen", "allow-continue");
    await capture("microphone");
    if (!before) {
      await expect(page.getByTestId("allow-continue")).toHaveText("Allow the microphone");
      if (width === 390) await expect(page.getByTestId("allow-microphone-screen").locator('[data-v5-page-dock]')).toHaveCSS("gap", "16px");
      await expect(page.getByRole("button", { name: "Not now" })).toBeVisible();
      await expect(page.getByTestId("allow-prompt-sample")).toHaveCount(0);
      if (width === 320) {
        const notice = page.getByTestId("allow-notice-why");
        await notice.scrollIntoViewIfNeeded();
        await expect(notice).toBeInViewport({ ratio: 0.99 });
      }
      await page.getByTestId("allow-continue").click();
    } else await page.getByTestId("allow-blocked-link").first().click();
    await expect(page.getByTestId("allow-blocked")).toBeVisible();
    if (!before) {
      const blocked = page.getByTestId("allow-blocked");
      await expect(blocked).toBeFocused();
      await page.evaluate(() => document.fonts.ready);
      const clearance = await blocked.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const firstLine = range.getClientRects()[0];
        const header = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect();
        const card = el.closest('[data-v5-card]')!.getBoundingClientRect();
        const dock=document.querySelector('[data-v5-page-dock]');
        const floor=dock && getComputedStyle(dock).position==="fixed" ? dock.getBoundingClientRect().top : innerHeight;
        return { headerBottom: header.bottom, cardTop: card.top, cardHeight:card.height, floor, firstLineTop: firstLine.top, firstLineBottom: firstLine.bottom, scrollY: window.scrollY };
      });
      console.log("V5 blocked microphone focus clearance", width, height, step, clearance);
      if(clearance.cardHeight <= clearance.floor-clearance.headerBottom) expect(clearance.cardTop).toBeGreaterThanOrEqual(clearance.headerBottom);
      expect(clearance.firstLineTop).toBeGreaterThanOrEqual(clearance.headerBottom);
      expect(clearance.firstLineBottom).toBeLessThanOrEqual(height);
      if (width === 320) {
        const order = await page.getByTestId("allow-microphone-screen").evaluate(el => [...el.children].slice(0, 3).map(child => child.matches("h1") ? "heading" : child.hasAttribute("data-v5-card") ? "blocked" : child.hasAttribute("data-v5-page-dock") ? "actions" : "other"));
        expect(order).toEqual(["heading", "blocked", "actions"]);
        await expect(page.getByTestId("allow-microphone-screen").locator('[data-v5-page-dock] [data-v5-button]')).toHaveText(["Try again", "Not now"]);
      }
    }
    await capture("microphone-blocked");
    await page.goto(`${APP}demo`);
    await expect(page.getByTestId("demo-start-screen")).toBeVisible();
    await shortLargeFit("demo-start-screen", "demo-start-button");
    await capture("sample-start");
    if (!before) {
      await expect(page.getByTestId("demo-start-button")).toHaveAttribute("data-v5-button", "main");
      await expect(page.getByTestId("demo-start-screen").getByRole("listitem")).toHaveCount(3);
    }
  });
}

test("V5 old welcome address preserves every query and edit mode", async ({ page }) => {
  await page.goto(`${APP}welcome?foo=bar&foo=baz`);
  await expect(page.getByTestId("front-page")).toBeVisible();
  const redirected = new URL(page.url());
  expect(redirected.pathname).toBe("/");
  expect(redirected.searchParams.getAll("foo")).toEqual(["bar", "baz"]);
  await page.goto(`${APP}welcome?mode=edit&foo=bar`);
  await expect(page).toHaveURL(/\/\?mode=edit&foo=bar$/);
  await expect(page.getByTestId("front-page")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Their name" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
});

test("V5 microphone Not now goes to the page that started it, direct fallback My calls", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.permissions, "query", { value: async () => ({ state: "prompt" }) });
  });
  await page.goto(APP);
  await page.getByTestId("front-open-app").click();
  await expect(page).toHaveURL(/\/allow-microphone\?from=front$/);
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(APP);
  await page.goto(`${APP}my-calls`);
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/my-calls$/);
  await page.goto(`${APP}allow-microphone`);
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("V5 front privacy suffix stays word-for-word in French and Spanish", async () => {
  const { fr } = await import("../lib/i18n/fr");
  const { es } = await import("../lib/i18n/es");
  expect(fr.welcome.front.v5.privacyLine).toBe(`Gratuit. Aucune connexion. Je ne garde pas d'enregistrement. Vos notes sont gardées sur votre appareil.`);
  expect(es.welcome.front.v5.privacyLine).toBe(`Gratis. Sin iniciar sesión. No guardo ninguna grabación. Sus notas se guardan en su dispositivo.`);
});

test("V5 microphone retry holds its blocked card and announces each denial before a grant", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.addInitScript(() => {
    const state = { requests: 0, stopped: 0, deny: () => {}, allow: () => {} };
    (window as any).__micRetry = state;
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async () => {
      state.requests++;
      return new Promise((resolve, reject) => {
        state.deny = () => reject(new DOMException("Test denied", "NotAllowedError"));
        state.allow = () => resolve({ getTracks: () => [{ stop: () => { state.stopped++; } }] });
      });
    } });
  });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  const button = page.getByTestId("allow-continue");
  await button.click();
  await expect.poll(() => page.evaluate(() => (window as any).__micRetry.requests)).toBe(1);
  await page.evaluate(() => (window as any).__micRetry.deny());
  const message = page.getByTestId("allow-blocked");
  await expect(message).toBeFocused();
  await expect(button).toHaveText("Try again");
  const firstMessage = await message.elementHandle();
  const layout = await page.getByTestId("allow-microphone-screen").evaluate(el => [...el.children].slice(0, 3).map(child => ({ tag: child.tagName, height: child.getBoundingClientRect().height })));
  await button.click();
  await expect.poll(() => page.evaluate(() => (window as any).__micRetry.requests)).toBe(2);
  await expect(button).toHaveText("Trying again…");
  await expect(message).toBeVisible();
  expect(await page.getByTestId("allow-microphone-screen").evaluate(el => [...el.children].slice(0, 3).map(child => ({ tag: child.tagName, height: child.getBoundingClientRect().height })))).toEqual(layout);
  await page.evaluate(() => (window as any).__micRetry.deny());
  await expect(message).toBeFocused();
  await expect(message).toHaveAttribute("role", "alert");
  expect(await firstMessage!.evaluate(el => el.isConnected)).toBe(false);
  await expect(button).toHaveText("Try again");
  const clearance = await message.evaluate(el => ({ top: el.getBoundingClientRect().top, header: document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect().bottom }));
  expect(clearance.top).toBeGreaterThanOrEqual(clearance.header);
  let listeningRequests = 0;
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/listening**", async route => { listeningRequests++; await hold; await route.continue().catch(() => {}); });
  try {
    await button.click({ noWaitAfter: true });
    await expect.poll(() => page.evaluate(() => (window as any).__micRetry.requests)).toBe(3);
    await expect(button).toHaveText("Trying again…");
    await expect(message).toBeVisible();
    await page.evaluate(() => (window as any).__micRetry.allow());
    await expect.poll(() => listeningRequests).toBeGreaterThan(0);
    await expect(button).toHaveText("Trying again…");
    await expect(button).toBeDisabled();
    expect(await page.evaluate(() => (window as any).__micRetry.stopped)).toBe(1);
    expect(await page.evaluate(() => sessionStorage.getItem("mch.startIntent"))).not.toBeNull();
  } finally { await page.close(); release(); }
});
