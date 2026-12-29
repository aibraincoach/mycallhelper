import { expect, test } from "./fixtures";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { mintInviteToken } from "../lib/server/helper-email/consent";

// Issue 328 PR (2): the draft PR pictures. Every state of the page, the row,
// STOP, the saved call and Help, at the four sizes. Saved under
// proof/328-page/ after the run.
const SECRET = "playwright-test-session-secret";
const CONSENT_MAIL = "sarah@example.test";

const FILLED_CALL = {
  id: "helper-consent-proof",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 360,
  title: "Doctor office",
  about: ["Thursday at 2 pm"],
  notes: [],
  fullText: "Doctor: See you Thursday.",
  verdict: "stop" as const,
  reasons: [{ quote: "send a code", why: "Codes are scams." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  { width: 1366, height: 768 },
];

function token(personFirstName?: string, ageMs = 0): string {
  return mintInviteToken(
    { email: CONSENT_MAIL, helperName: "Sarah", personFirstName: personFirstName ?? "" },
    Date.now() - ageMs,
    SECRET,
  );
}

for (const size of SIZES) {
  const tag = `${size.width}x${size.height}`;
  const capture = async (page: Page, testInfo: TestInfo, name: string, target?: Locator) => {
    await expect(page.locator("html")).toHaveAttribute("data-text-step", size.width === 320 ? "4" : "0");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    await page.screenshot({ path: testInfo.outputPath(`${name}-${tag}.png`) });
    const bounds = await target?.boundingBox();
    if (bounds && bounds.y + bounds.height > size.height) {
      await target?.evaluate((el) => el.scrollIntoView({ block: "end" }));
      await page.waitForTimeout(700);
      await page.screenshot({ path: testInfo.outputPath(`${name}-scrolled-${tag}.png`) });
    }
  };
  test.describe(`328 pictures at ${tag}`, () => {
    // Presses answer 503 (no contact key here); expired agree checks answer 410.
    test.use({ allowedConsoleErrors: [/50[23]|410/] });
    test("states", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: size.width === 320 ? 4 : 0, contrast: "normal" });
    const shot = (name: string, target?: Locator) => capture(page, testInfo, name, target);
    // A hash-only move is a same-document navigation: reload so the page reads the new link.
    let linkNumber = 0;
    const show = async (hash: string) => {
      // Each link state represents a fresh helper opening a mail. The real
      // per-IP rate limit remains active and must not change these pictures.
      await page.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `2001:db8:2::${size.width}:${++linkNumber}` });
      await page.goto(`/helper/confirm${hash}`);
      await page.reload();
      await waitForHydration(page);
    };

    // The page: agree and stop ask states.
    await show(`#t=${encodeURIComponent(token("Margaret"))}&a=agree`);
    await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
    await shot("page-agree", page.getByTestId("helper-confirm-no"));
    await show(`#t=${encodeURIComponent(token("Margaret"))}&a=stop`);
    await expect(page.getByTestId("helper-confirm-stop")).toBeVisible();
    await shot("page-stop", page.getByTestId("helper-confirm-stop"));

    // After yes and after no (the press answers 200 here).
    await page.route("**/api/helper-email/confirm", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await show(`#t=${encodeURIComponent(token("Margaret"))}&a=agree`);
    await page.getByTestId("helper-confirm-yes").click();
    await expect(page.getByTestId("helper-confirm-done")).toHaveText("Thank you. You'll only hear from us if a call looks like a scam.");
    await shot("page-after-yes");
    await show(`#t=${encodeURIComponent(token("Margaret"))}&a=agree`);
    await page.getByTestId("helper-confirm-no").click();
    await expect(page.getByTestId("helper-confirm-done")).toHaveText("You won't get any emails from My Call Helper.");
    await shot("page-after-no");
    await show(`#t=${encodeURIComponent(token("Margaret"))}&a=stop`);
    await page.getByTestId("helper-confirm-stop").click();
    await expect(page.getByTestId("helper-confirm-done")).toHaveText("You won't get any more emails");
    await shot("page-stopped", page.getByTestId("helper-confirm").locator("p").last());
    await page.unroute("**/api/helper-email/confirm");

    // Failed (no contact key here, so the press answers 503).
    await show(`#t=${encodeURIComponent(token("Margaret"))}&a=agree`);
    await page.getByTestId("helper-confirm-yes").click();
    await expect(page.getByTestId("helper-confirm-failed")).toBeVisible();
    await shot("page-failed", page.getByTestId("helper-confirm-retry"));

    // The row: waiting and no.
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const waiting = {
      name: "Sarah",
      email: CONSENT_MAIL,
      phone: "416-555-0123",
      helperConsentEmail: CONSENT_MAIL,
      helperConsentTicket: "t1",
      helperConsentState: "waiting",
      helperConsentAskedAt: new Date().toISOString(),
      helperConsentCheckedAt: new Date().toISOString(),
    };
    await page.evaluate(async (h) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.setHelper(h);
    }, waiting);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("helper-line")).toContainText("Waiting for Sarah's yes.");
    await page.getByTestId("helper-line").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("row-waiting");
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      const h = await db.getHelper();
      await db.setHelper({ ...h, helperConsentState: "no" });
    });
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("helper-line")).toContainText("Sarah asked not to get emails.");
    await page.getByTestId("helper-line").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("row-no");

    // The saved call: the blocked sentence where the emailed line stands.
    await page.evaluate(async ({ call }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
    }, { call: FILLED_CALL });
    await page.reload();
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      const h = await db.getHelper();
      await db.setHelper({ ...h, helperConsentState: "waiting" });
    });
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await expect(page.getByTestId("email-helper-blocked")).toBeVisible();
    await shot("call-blocked", page.getByTestId("email-helper-blocked"));

    // Help: the approved plain sentence ships with the key and does not
    // depend on a device's stored switch state. Show it in both screenshots.
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      const h = await db.getHelper();
      await db.setHelper({ ...h, helperConsentSwitchOn: true });
    });
    await page.goto("/help#recorded");
    await waitForHydration(page);
    if (size.width < 900) {
      await expect(page.getByTestId("help-a-recorded")).toBeVisible();
      await expect(page.getByTestId("help-a-recorded")).toContainText("To send these emails I use a service called Resend. It keeps their email address so they can say yes, or stop the emails at any time.");
      await page.getByTestId("help-a-recorded").getByText("Your notes are saved on this device", { exact: false }).evaluate((el) => { el.scrollIntoView({ block: "end" }); window.scrollBy(0, 90); });
      await shot("help-with");
      await page.evaluate(async () => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        const h = await db.getHelper();
        await db.setHelper({ ...h, helperConsentSwitchOn: false });
      });
      await page.reload();
      await waitForHydration(page);
      await expect(page.getByTestId("help-a-recorded")).toBeVisible();
      await expect(page.getByTestId("help-a-recorded")).toContainText("To send these emails I use a service called Resend. It keeps their email address so they can say yes, or stop the emails at any time.");
      await page.getByTestId("help-a-recorded").getByText("Your notes are saved on this device", { exact: false }).evaluate((el) => { el.scrollIntoView({ block: "end" }); window.scrollBy(0, 90); });
      await shot("help-without");
    } else {
      await expect(page.getByTestId("help-article")).toHaveAttribute("data-active", "recorded");
      await expect(page.getByTestId("help-article")).toContainText("To send these emails I use a service called Resend. It keeps their email address so they can say yes, or stop the emails at any time.");
      await page.getByTestId("help-article").getByText("Your notes are saved on this device", { exact: false }).evaluate((el) => { el.scrollIntoView({ block: "end" }); window.scrollBy(0, 90); });
      await shot("help-with");
      await page.evaluate(async () => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        const h = await db.getHelper();
        await db.setHelper({ ...h, helperConsentSwitchOn: false });
      });
      await page.reload();
      await waitForHydration(page);
      await expect(page.getByTestId("help-article")).toHaveAttribute("data-active", "recorded");
      await expect(page.getByTestId("help-article")).toContainText("To send these emails I use a service called Resend. It keeps their email address so they can say yes, or stop the emails at any time.");
      await page.getByTestId("help-article").getByText("Your notes are saved on this device", { exact: false }).evaluate((el) => { el.scrollIntoView({ block: "end" }); window.scrollBy(0, 90); });
      await shot("help-without");
    }
    });

    test("expired link picture", async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await seedSettings(page, { textStep: size.width === 320 ? 4 : 0, contrast: "normal" });
      await page.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `2001:db8:3::${size.width}` });
      await page.goto(`/helper/confirm#t=${encodeURIComponent(token("Margaret", 31 * 24 * 60 * 60 * 1000))}&a=agree`);
      await waitForHydration(page);
      const headline = page.getByRole("heading", { name: "This link doesn't work any more" });
      await expect(headline).toBeVisible();
      await expect(headline).not.toBeFocused();
      await capture(page, testInfo, "page-expired", page.getByTestId("helper-confirm").locator("p").last());
    });
  });

  (test.describe(`328 STOP picture at ${tag}`, () => {
    test.use({ allowedConsoleErrors: [/403/] });
    test("refused", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: size.width === 320 ? 4 : 0, contrast: "normal" });
    const stopReply = (text: string) =>
      /read me the code|install anydesk/i.test(text)
        ? {
            level: "stop" as const,
            notes: ["Asks me to read him the code he texted."],
            reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }],
            highlight: 0,
          }
        : { level: "ok" as const, notes: ["Says he is Kevin from the phone company."] };
    await routeChecks(page, stopReply);
    await page.route("**/api/helper-email", async (route) => {
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "not_confirmed", answer: "no" }),
      });
    });
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("stop-email-status")).toHaveText("Sarah asked not to get emails, so I didn't email them.");
    await expect(page.locator("html")).toHaveAttribute("data-text-step", size.width === 320 ? "4" : "0");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    if (size.width === 320) {
      await page.screenshot({ path: testInfo.outputPath(`stop-refused-top-${tag}.png`) });
    }
    await page.getByTestId("stop-email-status").scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await page.screenshot({ path: testInfo.outputPath(`stop-refused-${tag}.png`) });
    });
  }));
}
