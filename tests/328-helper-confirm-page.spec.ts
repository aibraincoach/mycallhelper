import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { mintInviteToken } from "../lib/server/helper-email/consent";
import { seedSettings } from "./helpers";

// Issue 328 PR (2): the /helper/confirm page. A fresh browser per test, no
// stored state. Opening the link sends no POST; only a press does. The dev
// server here has no contact key, so every press answers 503 and the page
// shows its failed state with Try again — the error path, deterministically.

const SECRET = "playwright-test-session-secret";

// Each test represents a fresh helper's browser. Keep the real rate limit,
// but avoid treating the entire suite as one recipient on localhost.
test.beforeEach(async ({ context }, testInfo) => {
  const hex = createHash("sha256").update(testInfo.testId).digest("hex");
  await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `2001:db8::${hex.slice(0, 4)}:${hex.slice(4, 8)}` });
});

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

test("opening an agree link sends no answer POST and shows the V5 page", async ({ page }) => {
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
  await expect(page.getByRole("heading", { name: "Get these emails?" })).toBeVisible();
  await expect(page.getByText("if a call looks like a scam")).toBeVisible();
  await expect(page.getByTestId("helper-confirm").locator("img")).toHaveCount(0);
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

test("the filled answer buttons have only the transparent V5 edge", async ({ page }) => {
  await page.goto(agreeUrl("Margaret"));
  await expect(page.getByTestId("helper-confirm-yes")).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await page.getByTestId("helper-confirm-yes").click();
  await expect(page.getByTestId("helper-confirm-retry")).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
});

test("the stop button fits with V5 corners at 320px and 200% text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(stopUrl("Margaret"));
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "4");
  const stop = page.getByTestId("helper-confirm-stop");
  await expect(stop).toHaveCSS("border-top-left-radius", "12px");
  expect(await stop.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect((await stop.boundingBox())!.height).toBeGreaterThanOrEqual(56);
  await expect(stop).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
});

test("a double press sends a single POST", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.goto(agreeUrl("Margaret"));
  await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
  // Dispatch both presses before React can replace the button. Waiting for a
  // second Playwright action on a removed button only tests actionability.
  await page.getByTestId("helper-confirm-yes").evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  expect(posts).toHaveLength(1);
});

test("a link without a token shows the no-longer-works words", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.goto("/helper/confirm#t=&a=agree");
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).not.toBeFocused();
  await expect(page.getByText("ask the person who added you to add you again")).toBeVisible();
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(0);
});

test("an unreadable token shows the no-longer-works words", async ({ page }) => {
  await page.goto("/helper/confirm#t=not-a-token&a=stop");
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
});

for (const action of ["agree", "stop"] as const) {
  test(`a forged ${action} link cannot show a third party's name`, async ({ page }) => {
    const forged = mintInviteToken({ email: "sarah@example.test", helperName: "Sarah", personFirstName: "Your Bank" }, Date.now(), "not-the-session-secret");
    await page.goto(`/helper/confirm#t=${encodeURIComponent(forged)}&a=${action}`);
    await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
    await expect(page.getByTestId("helper-confirm")).not.toContainText("Your Bank");
  });
}

test("a hanging answer reaches the failed state with Try again", async ({ page }) => {
  await page.route("**/api/helper-email/confirm", () => {});
  await page.goto(agreeUrl("Margaret"));
  await page.getByTestId("helper-confirm-yes").click();
  await expect(page.getByTestId("helper-confirm-retry")).toBeVisible({ timeout: 17_000 });
});

test("a hanging link check falls back to the unnamed page without recording an answer", async ({ page }) => {
  const posts = await confirmPosts(page);
  await page.route("**/api/helper-email/check-link", () => {});
  await page.goto(agreeUrl("Margaret"));
  await expect(page.getByRole("heading", { name: "Get these emails?" })).toBeVisible({ timeout: 6_000 });
  await expect(page.getByTestId("helper-confirm-yes")).toBeEnabled();
  expect(posts).toHaveLength(0);
});

test("an expired signed agree link shows expiry, but its stop link still shows the verified name", async ({ page }) => {
  const token = mintInviteToken({ email: "sarah@example.test", helperName: "Sarah", personFirstName: "Margaret" }, Date.now() - 31 * 24 * 60 * 60 * 1000, SECRET);
  await page.goto(`/helper/confirm#t=${encodeURIComponent(token)}&a=agree`);
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).not.toBeFocused();
  await page.goto(`/helper/confirm#t=${encodeURIComponent(token)}&a=stop`);
  await page.reload();
  await expect(page.getByText("I won't email you about Margaret's calls again.")).toBeVisible();
});

test("expiry returned after a press still moves focus to the new headline", async ({ page }) => {
  await page.route("**/api/helper-email/confirm", (route) => route.fulfill({ status: 410, json: { ok: false, error: "gone" } }));
  await page.goto(agreeUrl("Margaret"));
  await page.getByTestId("helper-confirm-yes").click();
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeFocused();
});

test("a failed press leaves one retry button and moves focus to the problem", async ({ page }) => {
  await page.goto(agreeUrl("Margaret"));
  await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
  await page.getByTestId("helper-confirm-yes").click();
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-retry")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-yes")).toHaveCount(0);
  await expect(page.getByTestId("helper-confirm-no")).toHaveCount(0);
  await expect(page.getByTestId("helper-confirm-failed")).toBeFocused();
});

test("a second failed answer announces a new alert and focuses it", async ({page}) => {
  await page.goto(agreeUrl("Margaret"));
  await page.getByTestId("helper-confirm-yes").click();
  const failed=page.getByTestId("helper-confirm-failed");
  await expect(failed).toBeFocused();
  const first=await failed.elementHandle();
  await page.getByTestId("helper-confirm-retry").click();
  await expect.poll(()=>first!.evaluate(el=>el.isConnected)).toBe(false);
  await expect(failed).toHaveAttribute("role","alert");
  await expect(failed).toBeFocused();
});

test("a failed stop press leaves one retry button and moves focus to the problem", async ({ page }) => {
  await page.goto(stopUrl("Margaret"));
  await page.getByTestId("helper-confirm-stop").click();
  await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
  await expect(page.getByTestId("helper-confirm-retry")).toHaveCount(1);
  await expect(page.getByTestId("helper-confirm-stop")).toHaveCount(0);
  await expect(page.getByTestId("helper-confirm-failed")).toBeFocused();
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
      extraHTTPHeaders: { "x-vercel-forwarded-for": `2001:db8:1::${size.width}` },
    });
    const page = await context.newPage();
    await page.goto(agreeUrl("Margaret"));
    await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await context.close();
  });
}
