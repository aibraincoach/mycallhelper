import { expect, test } from "./fixtures";
import { APP, MY_CALLS } from "./helpers";

test("call summary screen after a stubbed summary request", async ({ page }) => {
  // Issue 168: hold the stubbed summary until the writing line has been seen; answered at once,
  // the finished summary could replace the writing line before the test looked for it.
  let releaseSummary!: () => void;
  const summaryHeld = new Promise<void>((resolve) => {
    releaseSummary = resolve;
  });
  await page.route("**/api/summary", async (route) => {
    await summaryHeld;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        title: 'Call from "Sample"',
        about: ["Appointment scheduling"],
        verdict: "ok",
        reasons: [],
        todo: ["Write the date down"],
      }),
    });
  });

  await page.goto(MY_CALLS);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.putCall({
      id: "call-summary-1",
      startTime: new Date().toISOString(),
      length: 120,
      title: "",
      about: [],
      notes: [],
      fullText: "We agreed on Thursday at two pm.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });

  await page.goto(`${APP}call?id=call-summary-1&writing=1`);
  await expect(page.getByTestId("call-writing")).toContainText("Writing your summary…");
  releaseSummary();
  await expect(page.getByTestId("call-title")).toHaveText('Call from "Sample"', { timeout: 15_000 });
  await expect(page.getByTestId("verdict-card")).toContainText("No warning signs");
});
// Issue 228: fr/es summary requests carry the call's language; en sends nothing (unchanged).
for (const [lang, screenLang] of [["fr", "fr"], ["es", "es"], ["en", "en"], ["fr", "en"], ["en", "fr"], [undefined, "es"]] as const) {
  test(`a ${lang ?? "legacy English"} call on a ${screenLang} screen requests its own language`, async ({ page }) => {
    const { previewLang } = await import("./i18n-helpers");
    await previewLang(page, screenLang);
    const bodies: string[] = [];
    await page.route("**/api/summary", async (route) => {
      bodies.push(route.request().postData() ?? "");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, title: "T", about: ["A"], verdict: "ok", reasons: [], todo: [] }),
      });
    });
    await page.goto(MY_CALLS);
    await page.evaluate(async (lang) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall({
        id: "call-summary-lang",
        lang,
        startTime: new Date().toISOString(),
        length: 60,
        title: "",
        about: [],
        notes: [],
        fullText: "We agreed on Thursday at two pm.",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
    }, lang);
    await page.goto(`${APP}call?id=call-summary-lang&writing=1`);
    await expect.poll(() => bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      expect(body).not.toMatch(/French|Spanish|français|español/i);
      if (!lang || lang === "en") expect(Object.keys(parsed)).not.toContain("lang");
      else expect(parsed.lang).toBe(lang);
    }
  });
}

for (const [name, fields] of [
  ["finished with empty about", { about: [], summaryFailed: false }],
  ["recorded failed attempt", { about: [], summaryFailed: true }],
  ["legacy finished summary", { about: ["Already summarized."] }],
] as const) {
  test(`stale writing address never repeats a ${name}`, async ({ page }) => {
    let requests = 0;
    await page.route("**/api/summary", route => {
      requests++;
      return route.fulfill({ json: { ok: true, title: "Duplicate model title", about: [], verdict: "ok", reasons: [], todo: [] } });
    });
    await page.goto(MY_CALLS);
    await page.evaluate(async fields => {
      const db = (window as any).__myCallHelperDb;
      await db.putCall({ id: "terminal-summary", startTime: new Date().toISOString(), length: 60,
        title: "My finished call", fullText: "The appointment is tomorrow.", notes: [], verdict: "ok", reasons: [],
        todoStates: {}, falseAlarm: false, hungUp: true, ...fields });
    }, fields);
    await page.goto(`${APP}call?id=terminal-summary&writing=1`);
    await expect.poll(() => new URL(page.url()).searchParams.has("writing")).toBe(false);
    await expect(page.getByTestId("call-title")).toHaveText("My finished call");
    await expect(page.getByTestId("call-writing")).toHaveCount(0);
    expect(requests).toBe(0);
    await page.goto(`${APP}call?id=terminal-summary&writing=1`);
    await expect.poll(() => new URL(page.url()).searchParams.has("writing")).toBe(false);
    await expect(page.getByTestId("call-title")).toHaveText("My finished call");
    expect(requests).toBe(0);
  });
}
