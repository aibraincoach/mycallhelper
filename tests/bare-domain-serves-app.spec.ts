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

    const res = await page.goto(`${origin}/`);
    expect(res?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/");
    await waitForHydration(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "I warn you when a phone call is a scam." }),
    ).toBeVisible();
    await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toHaveCount(0);

    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/(demo|listening)/);
  });
});

// Old /mycallhelper/... links permanently redirect (308) to the same path at the root.
test.describe("legacy /mycallhelper paths redirect", () => {
  const cases: Array<[string, string]> = [
    ["/mycallhelper", "/"],
    ["/mycallhelper/", "/"],
    ["/mycallhelper/welcome", "/welcome"],
    ["/mycallhelper/welcome?mode=edit", "/welcome?mode=edit"],
    ["/mycallhelper/listening?demoSample=1", "/listening?demoSample=1"],
    ["/mycallhelper/help", "/help"],
    ["/mycallhelper/api/session", "/api/session"],
    ["/mycallhelper/brand/scene.svg", "/brand/scene.svg"],
    ["/mycallhelper/fonts/inter-digits.woff2", "/fonts/inter-digits.woff2"],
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
      expect(followed.url().startsWith(`${origin}${to.split("?")[0]}`)).toBe(true);
    });
  }
});
