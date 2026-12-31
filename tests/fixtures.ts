import { test as base, expect } from "@playwright/test";

/**
 * `returningVisitor` (default true) marks the first visit as done before any
 * page script runs, so My calls opens directly — the foundation suite tests My
 * calls, not the first-visit gate. Welcome tests set it to false.
 *
 * It is set on the context, so pages opened later in the same context (the
 * storage test's reopened page) get it too.
 *
 * Page errors fail the test. Every page in the context is watched: an uncaught
 * error or a console.error fails the test that caused it, unless the test
 * names it in `allowedConsoleErrors`. Because of that, the Next.js dev overlay
 * is hidden from captures: proof screenshots show only the product, and a real
 * error is a red test rather than a badge someone has to spot. (The overlay's
 * "1 Issue" badge turned out to be a hydration mismatch the tests themselves
 * caused, by screenshotting before hydration; see waitForHydration in
 * helpers.ts.)
 */
export const test = base.extend<{
  returningVisitor: boolean;
  helperEmailLive: boolean;
  allowedConsoleErrors: RegExp[];
  pageErrors: string[];
  fakeTranscription: boolean;
  fakeSummary: boolean;
}>({
  returningVisitor: [true, { option: true }],
  /**
   * Slice 35: the helper-email switch (HELPER_EMAIL_LIVE; on in the app since slice 38) as the page sees it.
   * On by default so the existing suite keeps testing the email screens unchanged; tests of
   * the off state set it to false. The override only exists outside production builds.
   */
  helperEmailLive: [true, { option: true }],
  /**
   * Issue 173: test runs have no keys, so the real secret route answers 502. By default the
   * browser gets a fake secret in the route's real shape ({ value }) instead, and its realtime
   * call to OpenAI is held open, never sent: no key, no paid call, and the listening screen
   * stays as it is while a session connects. A test of the real route's errors sets this to
   * false; a test's own page.route for either URL also wins over these.
   */
  fakeTranscription: [true, { option: true }],
  /**
   * Issue 173: with no keys the real /api/summary answers 503 (a console error). By default
   * the browser gets a canned success in the real route's shape instead. A spec's own
   * page.route for the summary wins over this; a test of the real route's failure sets it
   * to false. (API tests that use `request`, like tests/28, never pass through it.)
   */
  fakeSummary: [true, { option: true }],
  /** Console errors a test causes on purpose (for example a 404 it asserts). Name them; nothing else is allowed. */
  allowedConsoleErrors: [[], { option: true }],
  pageErrors: [
    async ({}, use) => {
      await use([]);
    },
    { scope: "test" },
  ],
  page: async ({ page, context }, use) => {
    const rate = Number(process.env.MCH_TEST_CPU_RATE ?? 1);
    if (rate > 1) {
      const session = await context.newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate", { rate });
    }
    await use(page);
  },
  context: async ({ context, returningVisitor, helperEmailLive, allowedConsoleErrors, pageErrors, fakeTranscription, fakeSummary }, use) => {
    if (fakeSummary) {
      await context.route("**/api/summary", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Cache-Control": "no-store" },
          body: JSON.stringify({
            ok: true,
            title: "Test summary",
            about: ["A test call."],
            verdict: "ok",
            reasons: [],
            todo: [],
            servedModel: "test-stub",
            latencyMs: 1,
          }),
        }),
      );
    }
    if (fakeTranscription) {
      await context.route("**/api/transcription/secret", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Cache-Control": "no-store" },
          body: JSON.stringify({ value: "mch-test-fake-secret" }),
        }),
      );
      // Held, not answered: the request never reaches the server/provider.
      await context.route("**/api/transcription/start", () => {});
      await context.route("**/api/transcription/end", route => route.fulfill({json:{ok:true}}));
      // Retain interception of the previous release endpoint and provider URL.
      await context.route("https://api.openai.com/**", () => {});
    }
    await context.addInitScript((live) => {
      (window as unknown as { __mchHelperEmailLive?: boolean }).__mchHelperEmailLive = live;
    }, helperEmailLive);
    if (returningVisitor) {
      await context.addInitScript(() => {
        // Init scripts also run on about:blank, where storage access is denied.
        try {
          window.localStorage.setItem("mch.firstVisitDone", "1");
        } catch {
          // Not an app document; nothing to set.
        }
      });
    }
    await context.addInitScript(() => {
      const hide = () => {
        if (document.getElementById("hide-next-dev-overlay")) return;
        const style = document.createElement("style");
        style.id = "hide-next-dev-overlay";
        style.textContent = "nextjs-portal { display: none !important; }";
        (document.head || document.documentElement).appendChild(style);
      };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hide);
      else hide();
    });
    const watch = (page: import("@playwright/test").Page) => {
      page.on("pageerror", (error) => pageErrors.push(`pageerror: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        const text = message.text();
        if (allowedConsoleErrors.some((pattern) => pattern.test(text))) return;
        pageErrors.push(`console.error: ${text}`);
      });
    };
    context.pages().forEach(watch);
    context.on("page", watch);
    await use(context);
    expect(pageErrors, "uncaught page errors or console.error during the test").toEqual([]);
  },
});

export { expect };
