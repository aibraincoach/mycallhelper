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

  test("Helper form with email off saves name and phone without an email", async ({ page }) => {
    await page.goto(`${APP}?mode=edit`);
    await waitForHydration(page);
    await expect(page.getByRole("heading", {level:1})).toHaveText("Who should I tell you to call?");
    await expect(page.getByLabel("Their email", {exact:false})).toHaveCount(0);
    await expect(page.getByText(/I.ll email this person/)).toHaveCount(0);
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their phone number", {exact:false}).fill("416-555-0123");
    await page.getByRole("button", {name:"Save"}).click();
    await expect(page).toHaveURL(/\/my-calls$/);
    expect(await page.evaluate(async () => (window as any).__myCallHelperDb.getHelper())).toMatchObject({name:"Sarah",email:"",phone:"416-555-0123"});
  });

  test("Helper form with email off requires name and phone", async ({ page }) => {
    await page.goto(`${APP}?mode=edit`);
    await waitForHydration(page);
    const name=page.getByLabel("Their name");
    await page.getByLabel("Their phone number",{exact:false}).fill("416-555-0123");
    await page.getByRole("button",{name:"Save"}).click();
    await expect(page.getByTestId("name-error")).toHaveAttribute("role","alert");
    await expect(page).toHaveURL(/\/?\?mode=edit$/);
    const described=(await name.getAttribute("aria-describedby"))!.split(/\s+/);
    const errorId=await page.getByTestId("name-error").getAttribute("id");
    expect(described).toContain(errorId);
    expect(described.length).toBeGreaterThan(1);
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("aria-invalid","true");
    await expect(page.getByTestId("email-error")).toHaveCount(0);
    await name.fill("Sarah");
    await expect(page.getByTestId("name-error")).toHaveCount(0);
    await page.getByRole("button",{name:"Save"}).click();
    await expect(page).toHaveURL(/\/my-calls$/);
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
          const card = page.getByTestId("helper-form");
          // Issue 239: the person form card has no heading (the page title asks the question).
          await card.getByLabel("Their name").waitFor();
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
            const card = page.getByTestId("helper-form");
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
