import { expect, test } from "@playwright/test";

// The bare domain must not be an empty 404: it sends visitors into the app.
test("the bare domain redirects into the app", async ({ request, baseURL }) => {
  const res = await request.get(`${new URL(baseURL ?? "http://127.0.0.1:3100").origin}/`, { maxRedirects: 0 });
  expect([307, 308]).toContain(res.status());
  expect(res.headers()["location"]).toMatch(/\/mycallhelper$/);
});
