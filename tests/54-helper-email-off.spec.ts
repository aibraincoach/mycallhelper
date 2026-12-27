import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { HELPER_EMAIL_LIVE } from "../lib/helper-email/display";

// Slice 38: the live check answered 200 twice on production, so the app's setting is on.
test("the app's setting: the helper email is live", () => {
  expect(HELPER_EMAIL_LIVE).toBe(true);
});

// Slice 35 (Issue 6): while the helper email is off (HELPER_EMAIL_LIVE = false), nothing
// promises or sends an email. Slice 38 turned the app's setting on; this file keeps the off
// position covered through the test-only override. The suite's other tests run with the
// switch on (the fixture's default), the app's own setting.

const helperRequests = (page: import("@playwright/test").Page) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/helper-email")) seen.push(r.url());
  });
  return seen;
};

async function toStop(page: import("@playwright/test").Page, helper: typeof SARAH) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
}

test.describe("helper email off", () => {
  test.use({ helperEmailLive: false, returningVisitor: false });

  test("Welcome: the new title and sentence, and the email box is optional", async ({ page }) => {
    // Warm boards (issue 236): the person form lives on Welcome edit mode (from My calls).
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    // Issue 239 (designer): the person screen's title asks the question; no card heading or intro.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who should I tell you to call?");
    await expect(page.getByText("Someone to call if you're worried")).toHaveCount(0);
    await expect(page.getByText("Someone I can warn for you")).toHaveCount(0);
    await expect(page.getByText(/I'll email this person/)).toHaveCount(0);
    await expect(page.getByLabel("Their email (optional)")).toBeVisible();
    // The rest of the form is as before.
    // Large-print look (issue 94): the example is a hint line above the box, not a placeholder.
    await expect(page.getByLabel("Their name")).not.toHaveAttribute("placeholder", /.*/);
    await expect(page.getByLabel("Their name")).toHaveAccessibleDescription("For example, Sarah");
    await expect(page.getByLabel("Their phone number (optional)")).toBeVisible();
    // A name with no email saves.
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their phone number (optional)").fill("416-555-0123");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-calls$/);
    const saved = await page.evaluate(async () => (window as unknown as { __myCallHelperDb: { getHelper(): Promise<unknown> } }).__myCallHelperDb.getHelper());
    expect(saved).toMatchObject({ name: "Sarah", email: "", phone: "416-555-0123" });
    // Edit mode says the same, and a typed email must still look right.
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who should I tell you to call?");
    await page.getByLabel("Their email (optional)").fill("not an email");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("email-error")).toHaveText("Please check the email address.");
  });

  test("a save with no name and a phone: the name box is flagged, the email box is not", async ({ page }) => {
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    const name = page.getByLabel("Their name");
    const email = page.getByLabel("Their email (optional)");
    await page.getByLabel("Their phone number (optional)").fill("416-555-0123");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("name-error")).toHaveText("Please add their name.");
    await expect(page.getByTestId("name-error")).toHaveAttribute("role", "alert");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    const describedBy = await name.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    // Large-print look (issue 94): the box is described by its hint line first, then the error.
    expect(describedBy!.split(/\s+/)).toHaveLength(2);
    const [hintId, errorId] = describedBy!.split(/\s+/);
    await expect(page.locator(`[id="${hintId}"]`)).toHaveAttribute("data-hint");
    await expect(page.locator(`[id="${errorId}"]`)).toHaveText("Please add their name.");
    await expect(name).toBeFocused();
    await expect(page.getByTestId("email-error")).toHaveCount(0);
    await expect(email).toHaveAttribute("aria-invalid", "false");
    await expect(page).toHaveURL(/\/welcome\?mode=edit$/);
    // A bad email with no name: both are flagged.
    await email.fill("not an email");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("name-error")).toBeVisible();
    await expect(page.getByTestId("email-error")).toHaveText("Please check the email address.");
    // Typing clears the errors.
    await name.fill("Sarah");
    await expect(page.getByTestId("name-error")).toHaveCount(0);
  });

  test("STOP with a helper phone: no email line at all; the summary has no Email button; nothing is sent", async ({ page }) => {
    const sent = helperRequests(page);
    // Queued runs carry no model keys (issue 173), so the real summary route answers 503 and the
    // browser logs it, which failed this test. It is about the email, not the summary: stub it.
    await page.route("**/api/summary", (r) =>
      r.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, title: "Call about a code", about: ["Asked for a code."], verdict: "stop", reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }], todo: [] }),
      }),
    );
    await toStop(page, { ...SARAH, email: "delivered@resend.dev" });
    // V4-4 STOP bar: Call Sarah (first name only; the number is not drawn on the card).
    await expect(page.getByTestId("stop-call")).toHaveText("Call Sarah");
    await expect(page.getByTestId("stop-call")).toHaveAttribute("href", "tel:4165550123");
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("stop-email-status")).toHaveCount(0);
    await expect(page.getByTestId("stop-call-helper")).toHaveCount(0);
    await expect(page.getByText(/Emailing|emailed|couldn't email/i)).toHaveCount(0);
    await page.getByTestId("i-hung-up").click();
    await page.getByTestId("verdict-card").waitFor({ timeout: 30_000 });
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    await page.waitForTimeout(1000);
    expect(sent).toEqual([]);
  });

  test("STOP with no helper phone: \"Please call Sarah.\" and nothing is sent", async ({ page }) => {
    const sent = helperRequests(page);
    await toStop(page, { ...SARAH, phone: "" });
    await expect(page.getByTestId("stop-call-helper")).toHaveText("Call Sarah.");
    await expect(page.getByTestId("stop-email-status")).toHaveCount(0);
    await expect(page.getByTestId("stop-call")).toHaveCount(0);
    await page.waitForTimeout(1500);
    expect(sent).toEqual([]);
  });

  test("an older call that really was emailed still says so on its summary", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "" });
      await db.putCall({
        id: "was-emailed", startTime: new Date(Date.now() - 3600_000).toISOString(), length: 120, title: "Billing call",
        about: ["Asked for a code."], notes: [], fullText: "Read me the code.", verdict: "stop",
        reasons: [{ quote: "read me the code", why: "Codes are private." }], todoStates: {}, falseAlarm: false, hungUp: true,
        helperEmailedAt: new Date(Date.now() - 3500_000).toISOString(),
      });
    });
    await page.goto(`${APP}call?id=was-emailed`);
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah");
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
  });
});

test.describe("helper email on (control)", () => {
  test.use({ helperEmailLive: true });
  test("the same STOP does send, so the off check cannot pass by accident", async ({ page }) => {
    const sent = helperRequests(page);
    await page.route("**/api/helper-email", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) }));
    await toStop(page, { ...SARAH, email: "delivered@resend.dev" });
    await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah at", { timeout: 10_000 });
    expect(sent.length).toBe(1);
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who should I tell you to call?");
    await expect(page.getByLabel("Their email", { exact: true })).toBeVisible();
  });
});

// Captures: "before" is the switch on (today's screens), "after" the switch off.
const SIZES = [
  { id: "ipad", width: 1180, height: 820 },
  { id: "phone", width: 360, height: 780 },
];
for (const live of [true, false]) {
  test.describe(`captures, email ${live ? "on (before)" : "off (after)"}`, () => {
    test.use({ helperEmailLive: live, allowedConsoleErrors: [/503|Service Unavailable/] });
    const dir = path.join(__dirname, "..", "proof", "honest-helper", live ? "before" : "after");
    for (const size of SIZES)
      for (const step of [0, 4]) {
        const tag = `${size.id}-${step ? 200 : 100}`;
        test(`welcome ${tag}`, async ({ page }) => {
          await page.setViewportSize({ width: size.width, height: size.height });
          await seedSettings(page, { textStep: step, contrast: "normal" });
          await page.goto(`${APP}welcome?mode=edit`);
          await waitForHydration(page);
          const card = page.locator("section").filter({ has: page.getByLabel(/Their email/) });
          // Issue 239: the person form card has no heading (the page title asks the question).
          await card.getByLabel(/Their email/).waitFor();
          // At 200% the card is taller than the screen; an element shot then stitches the sticky
          // top bar and Save button over it. Grow the screen to hold the whole card instead.
          const box = await card.boundingBox();
          if (box) await page.setViewportSize({ width: size.width, height: Math.max(size.height, Math.ceil(box.y + box.height) + 400) });
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(300);
          await card.screenshot({ path: path.join(dir, `welcome-helper-${tag}.png`) });
        });
        for (const phone of [true, false])
          test(`stop ${phone ? "with" : "without"} phone ${tag}`, async ({ page }) => {
            await page.setViewportSize({ width: size.width, height: size.height });
            await seedSettings(page, { textStep: step, contrast: "normal" });
            await page.route("**/api/helper-email", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) }));
            await toStop(page, { ...SARAH, email: "delivered@resend.dev", phone: phone ? SARAH.phone : "" });
            await page.waitForTimeout(1500);
            await page.screenshot({ path: path.join(dir, `stop-${phone ? "phone" : "no-phone"}-${tag}.png`) });
          });
        if (!live && size.id === "phone")
          test(`phone-only save ${tag}`, async ({ page }) => {
            await page.setViewportSize({ width: size.width, height: size.height });
            await seedSettings(page, { textStep: step, contrast: "normal" });
            await page.goto(`${APP}welcome?mode=edit`);
            await waitForHydration(page);
            const card = page.locator("section").filter({ has: page.getByLabel(/Their email/) });
            await page.getByLabel("Their phone number (optional)").fill("416-555-0123");
            await page.getByRole("button", { name: "Save" }).click();
            await page.getByRole("alert").filter({ hasText: /Please add their name/ }).first().waitFor();
            // The error scrolled the page; measure from the top so the screen holds the whole card.
            await page.evaluate(() => window.scrollTo(0, 0));
            const box = await card.boundingBox();
            if (box) await page.setViewportSize({ width: size.width, height: Math.max(size.height, Math.ceil(box.y + box.height) + 400) });
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.waitForTimeout(300);
            await card.screenshot({ path: path.join(dir, `phone-only-save-${tag}.png`) });
          });
        test(`summary ${tag}`, async ({ page }) => {
          await page.setViewportSize({ width: size.width, height: size.height });
          await seedSettings(page, { textStep: step, contrast: "normal" });
          await page.goto(MY_CALLS);
          await waitForHydration(page);
          await page.evaluate(async () => {
            const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
            await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
            await db.putCall({
              id: "cap", startTime: new Date(Date.now() - 3600_000).toISOString(), length: 120, title: "Billing call",
              about: ["Asked for a code."], notes: [], fullText: "Read me the code.", verdict: "stop",
              reasons: [{ quote: "read me the code", why: "Codes are private." }], todoStates: {}, falseAlarm: false, hungUp: true,
            });
          });
          await page.goto(`${APP}call?id=cap`);
          await page.getByTestId("verdict-card").waitFor();
          await page.waitForTimeout(300);
          await page.screenshot({ path: path.join(dir, `summary-${tag}.png`) });
        });
      }
  });
}
