import { expect, test } from "./fixtures";
import { waitForHydration } from "./helpers";

// The bare domain serves the front page directly (200, no redirect, URL stays "/").
test.describe("bare domain", () => {
  test.use({ returningVisitor: false });

  test("the bare domain serves the front page with 200, no redirect, and the sample call starts", async ({
    page,
    request,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:3100").origin;
    const raw = await request.get(`${origin}/`, { maxRedirects: 0 });
    expect(raw.status()).toBe(200);
    expect(raw.headers()["location"]).toBeUndefined();
    // Server HTML contains the front-page headline (crawlers and link previews).
    expect((await raw.text()).replace(/&#x27;/g,"' ".trim())).toContain("Put the call on speaker. I'll listen and tell you if it sounds like a scam.");

    const res = await page.goto(`${origin}/`);
    expect(res?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/");
    await waitForHydration(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Put the call on speaker. I'll listen and tell you if it sounds like a scam." }),
    ).toBeVisible();
    await expect(page.getByTestId("front-page")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toHaveCount(0);

    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/(demo|listening)/);
  });

  test("a first-time visitor at /my-calls bounces to the front page at /", async ({ page, baseURL }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:3100").origin;
    await page.goto(`${origin}/my-calls`);
    await waitForHydration(page);
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Put the call on speaker. I'll listen and tell you if it sounds like a scam." }),
    ).toBeVisible();
  });
});

// A returning visitor at "/" still sees the front page and can reach My calls from the top bar.
test.describe("returning visitor at the root", () => {
  test("stays at / and shows the front page with a My calls button to /my-calls", async ({ page, baseURL }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:3100").origin;
    await page.goto(`${origin}/`);
    await waitForHydration(page);
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Put the call on speaker. I'll listen and tell you if it sounds like a scam." }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toHaveCount(0);
    await page.evaluate(async()=> (window as any).__myCallHelperDb.putCall({id:"bare-saved",startTime:new Date().toISOString(),length:10,title:"Saved call",about:[],notes:[],fullText:"",verdict:"ok",reasons:[],todoStates:{}}));
    await page.reload();
    await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  });
});

// Old /mycallhelper/... links permanently redirect (308) to the same path at the root.
test.describe("legacy /mycallhelper paths redirect", () => {
  const cases: Array<[string, string]> = [
    ["/mycallhelper", "/"],
    ["/mycallhelper/", "/"],
    ["/mycallhelper/my-calls", "/my-calls"],
    ["/mycallhelper/welcome", "/welcome"],
    ["/mycallhelper/welcome?mode=edit", "/welcome?mode=edit"],
    ["/mycallhelper/listening?demoSample=1", "/listening?demoSample=1"],
    ["/mycallhelper/help", "/help"],
    ["/mycallhelper/api/session", "/api/session"],
    ["/mycallhelper/brand/scene.svg", "/brand/scene.svg"],
    ["/mycallhelper/fonts/atkinson-hyperlegible-next-latin.woff2", "/fonts/atkinson-hyperlegible-next-latin.woff2"],
    ["/mycallhelper/demo/sample-call.wav", "/demo/sample-call.wav"],
  ];

  for (const [from, to] of cases) {
    test(`${from} -> 308 ${to}`, async ({ request, baseURL }) => {
      const origin = new URL(baseURL ?? "http://127.0.0.1:3100").origin;
      const res = await request.get(`${origin}${from}`, { maxRedirects: 0 });
      expect(res.status()).toBe(308);
      const location = res.headers()["location"];
      expect(location).toBeTruthy();
      const target = new URL(location, origin);
      expect(`${target.pathname}${target.search}`).toBe(to);
      // Following it lands on a working page or asset (no redirect loop).
      const followed = await request.get(`${origin}${from}`, { headers: { referer: `${origin}/` } });
      expect(followed.status()).toBeLessThan(400);
      if (to.includes("mode=edit")) expect(new URL(followed.url()).search).toBe("?mode=edit");
      expect(new URL(followed.url()).pathname).toBe(to.startsWith("/welcome") ? "/" : to.split("?")[0]);
    });
  }
});
