import { expect, test, type Page } from "@playwright/test";
import { mintInviteToken } from "../lib/server/helper-email/consent";

// Issue 328 PR (2): the /helper/confirm page. A fresh browser per test, no
// stored state. Opening the link sends no POST; only a press does. The dev
// server here has no contact key, so every press answers 503 and the page
// shows its failed state with Try again — the error path, deterministically.

const SECRET = "playwright-test-session-secret";

function agreeUrl(personFirstName?: string): string {
  const token = mintInviteToken(
    { email: "sarah@example.test", helperName: "Sarah", personFirstName: personFirstName ?? "" },
    Date.now(),
    SECRET,
  );
  return `/helper/confirm#t=${encodeURIComponent(token)}&a=agree`;
}

function stopUrl(personFirstName?: string): string {
  const token = mintInviteToken(
    { email: "sarah@example.test", helperName: "Sarah", personFirstName: personFirstName ?? "" },
    Date.now(),
    SECRET,
  );
  return `/helper/confirm#t=${encodeURIComponent(token)}&a=stop`;
}

async function confirmPosts(page: Page): Promise<string[]> {
  const posts: string[] = [];
  await page.route("**/api/helper-email/confirm", async (route) => {
    if (route.request().method() === "POST") posts.push(route.request().method());
    await route.continue();
  });
  return posts;
}

test("opening an agree link sends no POST and shows the round 1 page", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.goto(agreeUrl("Margaret"));
  await expect(page.getByTestId("helper-confirm")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Get emails for Margaret?" })).toBeVisible();
  await expect(page.getByText("only if one of Margaret's calls looks like a scam")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-no")).toBeVisible();
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(0);
});

test("a forged name in the link shows nothing foreign", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.goto(agreeUrl("<img src=x onerror=alert(1)>"));
  await expect(page.getByRole("heading", { name: "Get emails from My Call Helper?" })).toBeVisible();
  await expect(page.getByText("one of their calls looks like a scam")).toBeVisible();
  await expect(page.locator("img")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(0);
});

test("a stop link shows the one-press stop page, and a press sends one POST", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.goto(stopUrl("Margaret"));
  await expect(page.getByRole("heading", { name: "Stop these emails?" })).toBeVisible();
  await expect(page.getByText("I won't email you about Margaret's calls again.")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-yes")).toHaveCount(0);
  await page.getByTestId("helper-confirm-stop").click();
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-retry")).toBeVisible();
  expect(posts).toHaveLength(1);
});

test("a double press sends a single POST", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.goto(agreeUrl("Margaret"));
  await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
  await Promise.all([
    page.getByTestId("helper-confirm-yes").click(),
    page.getByTestId("helper-confirm-yes").click(),
  ]).catch(() => {});
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  expect(posts).toHaveLength(1);
});

test("a link without a token shows the no-longer-works words", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.goto("/helper/confirm#t=&a=agree");
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
  await expect(page.getByText("ask the person who added you to add you again")).toBeVisible();
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(0);
});

test("an unreadable token shows the no-longer-works words", async ({ page }) => {
  await page.goto("/helper/confirm#t=not-a-token&a=stop");
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
});

test("a failed press leaves one retry button and moves focus to the headline", async ({ page }) => {
  await page.goto(agreeUrl("Margaret"));
  await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
  await page.getByTestId("helper-confirm-yes").click();
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-retry")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-yes")).toHaveCount(0);
  await expect(page.getByTestId("helper-confirm-no")).toHaveCount(0);
  const focused = await page.evaluate(() => document.activeElement?.textContent ?? "");
  expect(focused).toContain("Get emails for Margaret?");
});

test("a failed stop press leaves one retry button and moves focus to the headline", async ({ page }) => {
  await page.goto(stopUrl("Margaret"));
  await page.getByTestId("helper-confirm-stop").click();
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-retry")).toHaveCount(1);
  await expect(page.getByTestId("helper-confirm-stop")).toHaveCount(0);
  const focused = await page.evaluate(() => document.activeElement?.textContent ?? "");
  expect(focused).toContain("Stop these emails?");
});

test("a GET at /api/helper-email/confirm is refused before it can record anything", async ({ request }) => {
  // No session pass on a bare GET: the deploy gate refuses with 401, so the
  // handler (which answers 405 to a GET) is never reached and nothing about
  // the helper is read or written.
  const res = await request.get("/api/helper-email/confirm");
  expect(res.status()).toBe(401);
});

const SIZES = [
  { width: 320, height: 568, scale: 2 },
  { width: 390, height: 844, scale: 2 },
  { width: 820, height: 1180, scale: 1 },
  { width: 1366, height: 768, scale: 1 },
];

for (const size of SIZES) {
  test(`the agree page fits ${size.width}x${size.height}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.scale,
    });
    const page = await context.newPage();
    await page.goto(agreeUrl("Margaret"));
    await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await context.close();
  });
}
