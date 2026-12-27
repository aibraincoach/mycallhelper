import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";
import { openScripted, SAMPLE_LINES, SARAH, say } from "./listening-script";

// #388: a slow phone clock keeps a session pass the server has already refused.
// The next check must mint one new pass and succeed. A second refusal must not loop.

const SLOW_MS = 120_000;
const LIFE_MS = 40_000;

type CheckHit = { status: number; token: string };

async function stubSlowClockSession(page: import("@playwright/test").Page, checks: CheckHit[], minted: { n: number; issuedAt: number }, refuse: "after-life" | "always") {
  await page.addInitScript((slow) => {
    const realNow = Date.now.bind(Date);
    Date.now = () => realNow() - slow;
  }, SLOW_MS);
  await page.route("https://api.openai.com/**", (route) => route.abort());
  await page.route("https://api.fireworks.ai/**", (route) => route.abort());
  await page.route("**/api/session", async (route) => {
    minted.n += 1;
    minted.issuedAt = Date.now();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ token: `slow-clock-${minted.n}`, expiresAt: minted.issuedAt + LIFE_MS }),
    });
  });
  await page.route("**/api/check", async (route) => {
    const token = route.request().headers()["x-mch-session"] ?? "";
    const expired = refuse === "always" || (minted.issuedAt > 0 && Date.now() > minted.issuedAt + LIFE_MS);
    const status = expired ? 401 : 200;
    checks.push({ status, token });
    if (expired) {
      await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ ok: false, error: "expired" }) });
      return;
    }
    const body = JSON.parse(route.request().postData() ?? "{}") as { seq: number };
    const okCount = checks.filter((hit) => hit.status === 200).length;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        seq: body.seq,
        level: "ok",
        notes: okCount === 1 ? ["Says he is Kevin."] : ["Says he is Kevin.", "Says the account will be cut off."],
        reasons: [],
        highlight: null,
        provider: "test",
        fellBack: false,
      }),
    });
  });
}

test.describe("a refused session pass is replaced once", () => {
  test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 401/] });

  test("a slow clock mints a new pass and the next check succeeds", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const checks: CheckHit[] = [];
    const minted = { n: 0, issuedAt: 0 };
    await stubSlowClockSession(page, checks, minted, "after-life");
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
    const mintedEarly = minted.n;
    const earlyToken = checks.find((hit) => hit.status === 200)?.token ?? "";
    expect(earlyToken.length).toBeGreaterThan(0);

    await page.waitForTimeout(LIFE_MS + 8_000);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    expect(minted.n).toBeGreaterThan(mintedEarly);
    const later = checks.filter((hit) => hit.status === 200).at(-1);
    expect(later !== undefined && later.token !== earlyToken).toBe(true);
    expect(checks.some((hit) => hit.status === 401 && hit.token === earlyToken)).toBe(true);
  });

  test("a second refusal does not keep minting", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const checks: CheckHit[] = [];
    const minted = { n: 0, issuedAt: 0 };
    await stubSlowClockSession(page, checks, minted, "always");
    await openScripted(page, { helper: SARAH });
    const mintedBefore = minted.n;
    await say(page, SAMPLE_LINES[0]);
    await expect.poll(() => checks.length).toBeGreaterThan(0);
    await page.waitForTimeout(1_200);
    expect(checks.length).toBe(2);
    expect(checks.every((hit) => hit.status === 401)).toBe(true);
    expect(checks[0].token !== checks[1].token).toBe(true);
    expect(minted.n).toBe(mintedBefore + 1);
  });

  test("two refusals of the same old pass mint only once", async ({ page }) => {
    test.setTimeout(60_000);
    let minted = 0;
    const held: import("@playwright/test").Route[] = [];
    let oldPass = "";
    let retried = 0;
    await page.route("**/api/session", async (route) => {
      minted += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ token: `race-pass-${minted}`, expiresAt: Date.now() + 600_000 }),
      });
    });
    await page.route("**/api/check", async (route) => {
      const sent = route.request().headers()["x-mch-session"] ?? "";
      if (!oldPass) oldPass = sent;
      if (sent === oldPass) {
        held.push(route);
        return;
      }
      retried += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await page.goto(APP);
    await waitForHydration(page);
    await expect.poll(() => minted).toBeGreaterThan(0);
    const mintedAfterLoad = minted;

    const both = page.evaluate(async () => {
      const send = (window as unknown as { __myCallHelperSessionFetch: (input: string, init?: RequestInit) => Promise<Response> }).__myCallHelperSessionFetch;
      const replies = await Promise.all([send("/api/check", { method: "POST" }), send("/api/check", { method: "POST" })]);
      return replies.map((reply) => reply.status);
    });
    await expect.poll(() => held.length).toBe(2);
    await held[0].fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ ok: false }) });
    await expect.poll(() => minted).toBe(mintedAfterLoad + 1);
    await expect.poll(() => retried).toBe(1);
    await held[1].fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ ok: false }) });
    expect(await both).toEqual([200, 200]);
    expect(minted).toBe(mintedAfterLoad + 1);
    expect(retried).toBe(2);
  });
});
