import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

// Slice 30: the app has a tab icon and a Home Screen icon, both at the site root.

test("the page links a tab icon and a Home Screen icon at the root, and both load", async ({ page, request }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')].map((l) => ({
      rel: l.getAttribute("rel"),
      href: l.getAttribute("href") ?? "",
    })),
  );
  const icon = links.find((l) => l.rel === "icon");
  const apple = links.find((l) => l.rel === "apple-touch-icon");
  expect(icon?.href, JSON.stringify(links)).toMatch(/^\/icon\.svg/);
  expect(apple?.href, JSON.stringify(links)).toMatch(/^\/apple-icon\.png/);
  for (const [href, type] of [[icon!.href, "image/svg+xml"], [apple!.href, "image/png"]]) {
    const res = await request.get(href);
    expect(res.status(), href).toBe(200);
    expect(res.headers()["content-type"], href).toContain(type);
  }
});
