import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";

test.use({ returningVisitor: false });

type Screen = "front" | "microphone";
type Departure = "help" | "privacy-help" | "brand" | "my-calls" | "not-now";

async function installHeldPermission(page: Page, screen: Screen, permission: PermissionState = "granted") {
  await page.addInitScript(({ screen, permission }) => {
    const state = { requested: 0, stopped: 0, release: () => {} };
    (window as any).__startRace = state;
    const held = new Promise<void>(resolve => { state.release = resolve; });
    Object.defineProperty(navigator.permissions, "query", { configurable: true, value: async () => {
      if (screen === "front") { state.requested++; await held; return { state: permission }; }
      return { state: "prompt" };
    } });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async () => {
      state.requested++;
      await held;
      return { getTracks: () => [{ stop: () => { state.stopped++; } }] };
    } });
  }, { screen, permission });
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

for (const phone of ['+18779083360', '+18884958501']) {
  test(`front: can start again after pressing the ${phone} helpline`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator.permissions, 'query', { configurable: true, value: async () => ({ state: 'prompt' }) });
      // The native link is pressed. Prevent an OS dialer from opening in this test.
      document.addEventListener('click', event => {
        const link = (event.target as Element).closest('a[href^="tel:"]');
        if (link) event.preventDefault();
      });
    });
    await page.goto(APP);
    await waitForHydration(page);
    await page.locator(`a[href="tel:${phone}"]`).click();
    await expect(page.getByTestId('front-page')).toBeVisible();
    await page.getByTestId('front-open-app').click();
    await expect(page).toHaveURL(/\/allow-microphone\?from=front$/);
  });
}

test('front: can start again after a navigation is aborted without leaving the page', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.permissions, 'query', { configurable: true, value: async () => ({ state: 'prompt' }) });
  });
  await page.goto(APP);
  await waitForHydration(page);
  let aborted = false;
  await page.route('https://reportfraud.ftc.gov/**', async route => {
    aborted = true;
    await route.abort('aborted');
  });
  await page.locator('a[href="https://reportfraud.ftc.gov"]').click({ noWaitAfter: true });
  await expect.poll(() => aborted).toBe(true);
  await expect(page.getByTestId('front-page')).toBeVisible();
  await page.getByTestId('front-open-app').click();
  await expect(page).toHaveURL(/\/allow-microphone\?from=front$/);
});

for (const departure of ['cancelled Help', 'browser cache return'] as const) {
  test(`microphone: a ${departure} releases the old press and cannot clear a newer one`, async ({ page }) => {
    await page.addInitScript(() => {
      const state = { requested: 0, stopped: 0, releases: [] as (() => void)[] };
      (window as any).__startRace = state;
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
        state.requested++;
        await new Promise<void>(resolve => state.releases.push(resolve));
        return { getTracks: () => [{ stop: () => { state.stopped++; } }] };
      } });
    });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    const start = page.getByTestId('allow-continue');
    await start.click();
    await expect.poll(() => page.evaluate(() => (window as any).__startRace.requested)).toBe(1);
    if (departure === 'cancelled Help') {
      // Cancel the link at its native target, after the document capture
      // listener has seen the real click but before Next can navigate.
      const help = page.getByTestId('top-bar-help');
      await help.evaluate(link => link.addEventListener('click', event => event.preventDefault(), { once: true }));
      await help.click();
    } else {
      // Exercise the browser's cache lifecycle without relying on headless
      // Chromium's BFCache policy when it is attached to Playwright.
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      });
    }
    await expect(page.getByTestId('allow-microphone-screen')).toBeVisible();
    await expect(start).toBeEnabled();
    await start.click();
    await expect.poll(() => page.evaluate(() => (window as any).__startRace.requested)).toBe(2);
    let listeningRequests = 0;
    let releaseListening!: () => void;
    const heldListening = new Promise<void>(resolve => { releaseListening = resolve; });
    await page.route('**/listening**', async route => {
      listeningRequests++;
      await heldListening;
      await route.abort('aborted');
    });
    try {
      // Only the retired permission opens first. Its track is stopped,
      // the new press stays busy, and the page cannot move.
      await page.evaluate(() => (window as any).__startRace.releases[0]());
      await expect.poll(() => page.evaluate(() => (window as any).__startRace.stopped)).toBe(1);
      await expect(start).toBeDisabled();
      expect(listeningRequests).toBe(0);
      expect(await page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).toBeNull();
      await page.evaluate(() => (window as any).__startRace.releases[1]());
      await expect.poll(() => page.evaluate(() => (window as any).__startRace.stopped)).toBe(2);
      await expect.poll(() => listeningRequests).toBeGreaterThan(0);
    } finally { releaseListening(); }
  });
}


for (const modifier of ['Control', 'Meta', 'Shift'] as const) {
  test(`front: ${modifier} sample link leaves a held start on this page valid`, async ({ page, context }) => {
    await installHeldPermission(page, 'front', 'prompt');
    await page.goto(APP);
    await waitForHydration(page);
    await page.getByTestId('front-open-app').click();
    await expect.poll(() => page.evaluate(() => (window as any).__startRace.requested)).toBe(1);
    const sample = page.getByTestId('welcome-try-sample');
    if (modifier === 'Meta') {
      // Command-click is a new-tab gesture on macOS. Linux Chromium does not
      // open a tab for Meta, so suppress that platform-dependent default.
      await sample.evaluate(link => link.addEventListener('click', event => event.preventDefault(), { once: true }));
      await sample.click({ modifiers: [modifier] });
    } else {
      // Verify actual new-tab/window behavior without starting a practice call.
      await context.route('**/demo**', route => route.fulfill({ contentType: 'text/html', body: '<title>Practice start</title>' }));
      const opened = context.waitForEvent('page');
      await sample.click({ modifiers: [modifier] });
      const newPage = await opened;
      await newPage.close();
    }
    await expect(page.getByTestId('front-page')).toBeVisible();
    await page.evaluate(() => (window as any).__startRace.release());
    await expect(page).toHaveURL(/\/allow-microphone\?from=front$/);
  });
}

test('front: the app name clears a query and a new start still works', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.permissions, 'query', { configurable: true, value: async () => ({ state: 'prompt' }) });
  });
  await page.goto(`${APP}?utm_source=test`);
  await waitForHydration(page);
  await page.getByTestId('top-bar-brand').click();
  await expect(page).toHaveURL(APP);
  await page.getByTestId('front-open-app').click();
  await expect(page).toHaveURL(/\/allow-microphone\?from=front$/);
});

test('front: hash Back and Forward cancel the old answer but a new start still works', async ({ page }) => {
  await installHeldPermission(page, 'front', 'prompt');
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(() => { history.pushState(null, '', '#one'); history.pushState(null, '', '#two'); });
  await page.getByTestId('front-open-app').click();
  await expect.poll(() => page.evaluate(() => (window as any).__startRace.requested)).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/#one$/);
  await page.goForward();
  await expect(page).toHaveURL(/#two$/);
  await page.evaluate(() => (window as any).__startRace.release());
  await page.waitForTimeout(150);
  await expect(page).toHaveURL(/#two$/);
  await page.getByTestId('front-open-app').click();
  await expect.poll(() => page.evaluate(() => (window as any).__startRace.requested)).toBe(2);
  await expect(page).toHaveURL(/\/allow-microphone\?from=front$/);
});

test.describe('accepted start navigation', () => {
  test.use({ allowedConsoleErrors: [/Failed to fetch RSC payload|net::ERR_ABORTED/] });
for (const screen of ['front', 'microphone'] as const) {
  test(`${screen}: an accepted start stays busy through a held navigation and releases after it fails`, async ({ page }) => {
    await page.addInitScript(screen => {
      const state = { probes: 0, intentWrites: 0, stopped: 0 };
      (window as any).__acceptedStart = state;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (this === sessionStorage && key === 'mch.startIntent') state.intentWrites++;
        return setItem.call(this, key, value);
      };
      Object.defineProperty(navigator.permissions, 'query', { configurable: true, value: async () => {
        if (screen === 'front') state.probes++;
        return { state: 'granted' };
      } });
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
        state.probes++;
        return { getTracks: () => [{ stop: () => { state.stopped++; } }] };
      } });
    }, screen);
    await page.goto(screen === 'front' ? APP : `${APP}allow-microphone`);
    await waitForHydration(page);
    let requests = 0;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/listening**', async route => {
      if (new URL(route.request().url()).pathname !== '/listening') { await route.continue(); return; }
      requests++;
      await held;
      await route.abort('aborted');
    });
    const start = page.getByTestId(screen === 'front' ? 'front-open-app' : 'allow-continue');
    const read = () => page.evaluate(() => (window as any).__acceptedStart);
    try {
      await start.click();
      await expect.poll(() => requests).toBe(1);
      await expect.poll(async () => (await read()).intentWrites).toBe(1);
      const box = (await start.boundingBox())!;
      // A genuine second press during the same held call navigation.
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(200);
      expect(await read()).toMatchObject({ probes: 1, intentWrites: 1, stopped: screen === 'microphone' ? 1 : 0 });
      expect(requests).toBe(1);
      await expect(start).toBeDisabled();
    } finally { release(); }
    await expect(page.getByTestId(screen === 'front' ? 'front-page' : 'allow-microphone-screen')).toBeVisible();
    await expect(start).toBeEnabled({ timeout: 15_000 });
    // The router offers no reliable failure event on all browsers. The
    // ten-second recovery keeps the one-shot intent for a late arrival.
    expect(await page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).not.toBeNull();
    const beforeRetry = requests;
    await start.click();
    await expect.poll(async () => (await read()).probes).toBe(2);
    await expect.poll(async () => (await read()).intentWrites).toBe(2);
    await expect.poll(() => requests).toBeGreaterThan(beforeRetry);
  });
}

});

test('an accepted start recovers after ten seconds without a browser failure event and keeps its intent', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener('navigateerror', event => event.stopImmediatePropagation(), { capture: true });
    const state = { probes: 0, stopped: 0 };
    (window as any).__timerStart = state;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      state.probes++;
      return { getTracks: () => [{ stop: () => { state.stopped++; } }] };
    } });
  });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  let requests = 0;
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/listening**', async route => {
    if (new URL(route.request().url()).pathname !== '/listening') { await route.continue(); return; }
    requests++;
    await hold;
    await route.abort('aborted');
  });
  const button = page.getByTestId('allow-continue');
  try {
    await button.click();
    await expect.poll(() => requests).toBe(1);
    const intent = await page.evaluate(() => sessionStorage.getItem('mch.startIntent'));
    expect(intent).not.toBeNull();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    const already = await page.evaluate(at => Date.now() - Number(at), intent!);
    await page.clock.runFor(Math.max(0, 9900 - already));
    await expect(button).toBeDisabled();
    await page.clock.runFor(200);
    await expect(button).toBeEnabled();
    expect(await page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).toBe(intent);
    await button.evaluate(el => (el as HTMLElement).click());
    await expect.poll(() => page.evaluate(() => (window as any).__timerStart.probes)).toBe(2);
    await expect.poll(() => page.evaluate(() => (window as any).__timerStart.stopped)).toBe(2);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).not.toBe(intent);
    await page.clock.runFor(10_100);
    await expect(button).toBeEnabled();
    const help = page.getByTestId('top-bar-help');
    await help.evaluate(link => link.addEventListener('click', event => event.preventDefault(), { once: true }));
    const box = (await help.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    expect(await page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).toBeNull();
  } finally { await page.close(); release(); }
});

test('a denied microphone retry keeps Trying again while the problem page loads', async ({ page }) => {
  await page.addInitScript(() => {
    let probes = 0;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      probes++;
      throw new DOMException('Test', probes === 1 ? 'NotAllowedError' : 'NotReadableError');
    } });
  });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  const button = page.getByTestId('allow-continue');
  await button.click();
  await expect(button).toHaveText('Try again');
  let requests = 0;
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/problem?**', async route => { requests++; await hold; await route.continue().catch(() => {}); });
  try {
    await button.click({ noWaitAfter: true });
    await expect.poll(() => requests).toBeGreaterThan(0);
    await expect(button).toHaveText('Trying again…');
    await expect(button).toBeDisabled();
    await expect(page.getByTestId('allow-blocked')).toBeVisible();
  } finally { await page.close(); release(); }
});

for (const scenario of ['microphone-denied', 'front-prompt', 'front-unsupported'] as const) {
  test(`stale start intent: ${scenario} spends the retained token on the next press`, async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => {
      const state = { denied: false, permission: 'granted', probes: 0 };
      (window as any).__staleStart = state;
      Object.defineProperty(navigator.permissions, 'query', { configurable: true, value: async () => ({ state: state.permission }) });
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
        state.probes++;
        if (state.denied) throw new DOMException('Denied', 'NotAllowedError');
        return { getTracks: () => [{ stop: () => {} }] };
      } });
    });
    const mic = scenario === 'microphone-denied';
    await page.goto(mic ? `${APP}allow-microphone` : APP);
    await waitForHydration(page);
    let listening = 0, other = 0;
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/*', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/listening') { listening++; await hold; await route.abort(); return; }
      if (path === '/allow-microphone' || path === '/problem') { other++; await hold; await route.abort(); return; }
      await route.continue();
    });
    const start = page.getByTestId(mic ? 'allow-continue' : 'front-open-app');
    try {
      await start.click();
      await expect.poll(() => listening).toBe(1);
      const token = await page.evaluate(() => sessionStorage.getItem('mch.startIntent'));
      expect(token).not.toBeNull();
      await page.clock.runFor(10_100);
      await expect(start).toBeEnabled();
      expect(await page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).toBe(token);
      await page.evaluate(scenario => {
        const state = (window as any).__staleStart;
        if (scenario === 'microphone-denied') state.denied = true;
        if (scenario === 'front-prompt') state.permission = 'prompt';
        if (scenario === 'front-unsupported') Object.defineProperty(window, 'RTCPeerConnection', { configurable: true, value: undefined });
      }, scenario);
      await start.evaluate(el => (el as HTMLElement).click());
      if (mic) await expect(start).toHaveText('Try again');
      else await expect.poll(() => other).toBeGreaterThan(0);
      expect(await page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).toBeNull();
      expect(listening).toBe(1);
    } finally { await page.close(); release(); }
  });
}

for (const path of ['', 'allow-microphone', 'help'] as const) {
  test(`stale start intent: a fresh ${path || 'front'} document spends a retained token`, async ({ page }) => {
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem('mch.startIntent', String(Date.now())));
    await page.goto(`${APP}${path}`);
    await waitForHydration(page);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).toBeNull();
    await page.goto(`${APP}listening`);
    await expect(page).toHaveURL(/\/allow-microphone$/);
  });
}

test('stale start intent: a retired denial cannot clear the new accepted intent', async ({ page }) => {
  await page.addInitScript(() => {
    const state = { probes: 0, rejectOld: () => {} };
    (window as any).__staleStart = state;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      state.probes++;
      if (state.probes === 1) await new Promise<void>((_, reject) => { state.rejectOld = () => reject(new DOMException('Denied', 'NotAllowedError')); });
      return { getTracks: () => [{ stop: () => {} }] };
    } });
  });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  const start = page.getByTestId('allow-continue');
  await start.click();
  await expect.poll(() => page.evaluate(() => (window as any).__staleStart.probes)).toBe(1);
  const help = page.getByTestId('top-bar-help');
  await help.evaluate(link => link.addEventListener('click', event => event.preventDefault(), { once: true }));
  await help.click();
  await expect(start).toBeEnabled();
  let listening = 0;
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/listening**', async route => { listening++; await hold; await route.abort(); });
  try {
    await start.click();
    await expect.poll(() => listening).toBe(1);
    const token = await page.evaluate(() => sessionStorage.getItem('mch.startIntent'));
    expect(token).not.toBeNull();
    await page.evaluate(() => (window as any).__staleStart.rejectOld());
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => sessionStorage.getItem('mch.startIntent'))).toBe(token);
    await expect(start).toBeDisabled();
    await expect(page.getByTestId('allow-blocked')).toHaveCount(0);
  } finally { await page.close(); release(); }
});
