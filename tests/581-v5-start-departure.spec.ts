import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";

test.use({ returningVisitor: false });

type Screen = "front" | "microphone";
type Departure = "help" | "privacy-help" | "brand" | "my-calls" | "not-now";

async function installHeldPermission(page: Page, screen: Screen) {
  await page.addInitScript(screen => {
    const state = { requested: 0, stopped: 0, release: () => {} };
    (window as any).__startRace = state;
    const held = new Promise<void>(resolve => { state.release = resolve; });
    Object.defineProperty(navigator.permissions, "query", { configurable: true, value: async () => {
      if (screen === "front") { state.requested++; await held; return { state: "granted" }; }
      return { state: "prompt" };
    } });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async () => {
      state.requested++;
      await held;
      return { getTracks: () => [{ stop: () => { state.stopped++; } }] };
    } });
  }, screen);
}

async function seedSavedCall(page: Page) {
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    await db.putCall({ id: "navigation-race", startTime: new Date().toISOString(), length: 60,
      title: "A saved call", about: ["Hello"], notes: [], fullText: "Hello", verdict: "ok",
      reasons: [], todoStates: {}, falseAlarm: false, checked: true, hungUp: true });
    window.dispatchEvent(new Event("mch:calls-changed"));
  });
  await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
}

for (const screen of ["front", "microphone"] as const) {
  const departures: Departure[] = screen === "front" ? ["help", "brand", "my-calls"] : ["help", "privacy-help", "brand", "my-calls", "not-now"];
  for (const departure of departures) {
    test(`${screen}: a held permission cannot take over a held ${departure} departure`, async ({ page }) => {
      await installHeldPermission(page, screen);
      await page.goto(screen === "front" ? APP : `${APP}allow-microphone`);
      await waitForHydration(page);
      const saved = departure === "my-calls" || (screen === "front" && departure === "brand");
      if (saved) await seedSavedCall(page);
      const target = departure === "help" || departure === "privacy-help" ? "/help"
        : departure === "brand" && !saved ? "/" : "/my-calls";
      let heldRequests = 0, listeningRequests = 0;
      let releaseDeparture!: () => void;
      const heldDeparture = new Promise<void>(resolve => { releaseDeparture = resolve; });
      await page.route("**/*", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === target) { heldRequests++; await heldDeparture; }
        if (path === "/listening") { listeningRequests++; await heldDeparture; }
        await route.continue();
      });
      try {
        const start = page.getByTestId(screen === "front" ? "front-open-app" : "allow-continue");
        await start.click({ noWaitAfter: true });
        await expect.poll(() => page.evaluate(() => (window as any).__startRace.requested)).toBe(1);
        const leave = departure === "not-now" ? page.getByRole("button", { name: "Not now" })
          : departure === "privacy-help" ? page.getByTestId("allow-notice").getByRole("link")
          : page.getByTestId(`top-bar-${departure}`);
        await leave.click({ noWaitAfter: true });
        await expect.poll(() => heldRequests).toBeGreaterThan(0);
        // The route is held, so the original entry screen still owns this document.
        await expect(page.getByTestId(screen === "front" ? "front-page" : "allow-microphone-screen")).toBeVisible();
        const result = await page.evaluate(async () => {
          (window as any).__startRace.release();
          await new Promise(resolve => setTimeout(resolve, 150));
          return { stopped: (window as any).__startRace.stopped, intent: sessionStorage.getItem("mch.startIntent") };
        });
        expect(result.stopped).toBe(screen === "microphone" ? 1 : 0);
        expect(result.intent).toBeNull();
        expect(listeningRequests).toBe(0);
      } finally { releaseDeparture(); }
      await expect(page).toHaveURL(new RegExp(`${target === "/" ? "/" : target}$`));
    });
  }
}

for (const screen of ["front", "microphone"] as const) {
  test(`${screen}: Back cancels permission before the prior page commits`, async ({ page }) => {
    await installHeldPermission(page, screen);
    await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
    await page.goto(`${APP}my-calls`);
    await waitForHydration(page);
    if (screen === "front") await page.getByTestId("top-bar-brand").click();
    else await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page.getByTestId(screen === "front" ? "front-page" : "allow-microphone-screen")).toBeVisible();
    await page.getByTestId(screen === "front" ? "front-open-app" : "allow-continue").click({ noWaitAfter: true });
    await expect.poll(() => page.evaluate(() => (window as any).__startRace.requested)).toBe(1);
    let listeningRequests = 0;
    await page.route("**/listening**", route => { listeningRequests++; return route.abort(); });
    await page.evaluate(() => {
      // Release in the Back event's task, before the old route can unmount.
      window.addEventListener("popstate", () => (window as any).__startRace.release(), { once: true });
      history.back();
    });
    await expect(page).toHaveURL(/\/my-calls$/);
    await expect.poll(() => page.evaluate(() => (window as any).__startRace.stopped)).toBe(screen === "microphone" ? 1 : 0);
    expect(await page.evaluate(() => sessionStorage.getItem("mch.startIntent"))).toBeNull();
    expect(listeningRequests).toBe(0);
  });
}
