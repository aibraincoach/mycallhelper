import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 328 PR (2), the person's side. The helper record is seeded straight
// into IndexedDB; invite/status POSTs are stubbed where the screen must not
// wait on them. No real email, no key.

const CONSENT_MAIL = "sarah@example.test";

async function seedHelper(
  page: Page,
  helper: Record<string, unknown>,
) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (h) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper(h);
  }, helper);
  await page.reload();
  await waitForHydration(page);
}

function waitingHelper() {
  return {
    name: "Sarah",
    email: CONSENT_MAIL,
    phone: "416-555-0123",
    helperConsentEmail: CONSENT_MAIL,
    helperConsentTicket: "ticket-1",
    helperConsentState: "waiting",
    helperConsentAskedAt: new Date().toISOString(),
  };
}

const FILLED_CALL = {
  id: "helper-consent-summary",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 360,
  title: "Doctor office",
  about: ["Thursday at 2 pm"],
  notes: [],
  fullText: "Doctor: See you Thursday.",
  verdict: "stop" as const,
  reasons: [{ quote: "send a code", why: "Codes are often scams." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

test.describe("328 person side", () => {
  test("a waiting helper shows the waiting line on My calls", async ({ page }) => {
    await page.route("**/api/helper-email/status", async (route) => {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) });
    });
    await seedHelper(page, waitingHelper());
    await expect(page.getByTestId("helper-line")).toContainText(
      "Waiting for Sarah's yes. Until then I only email them if a call looks like a scam.",
    );
  });

  test("a helper who said no shows the no line on My calls", async ({ page }) => {
    await seedHelper(page, { ...waitingHelper(), helperConsentState: "no" });
    await expect(page.getByTestId("helper-line")).toContainText(
      "Sarah asked not to get emails. I'll still tell you to call them.",
    );
  });

  test("a hanging status check does not slow down My calls", async ({ page }) => {
    await page.route("**/api/helper-email/status", () => new Promise(() => {}));
    await seedHelper(page, waitingHelper());
    await expect(page.getByTestId("helper-line")).toContainText("Waiting for Sarah's yes.", { timeout: 10_000 });
  });

  test("a hanging invite does not slow down Save", async ({ page }) => {
    await page.route("**/api/helper-email/invite", () => new Promise(() => {}));
    await page.goto("/welcome?mode=edit");
    await waitForHydration(page);
    await page.getByLabel("Their name").fill("Sarah");
    await page.getByLabel("Their email").fill(CONSENT_MAIL);
    await page.getByLabel("Their phone number (optional)").fill("416-555-0123");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-calls$/, { timeout: 10_000 });
  });

  test("no summary button while waiting; the waiting sentence stands there instead", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async ({ call, helper }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper(helper);
    }, { call: FILLED_CALL, helper: waitingHelper() });
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    await expect(page.getByTestId("email-helper-blocked")).toContainText("Waiting for Sarah's yes.");
  });

  // The stubbed 403 logs a console error; named here so the fixtures allow it.
  test.describe("refused send", () => {
    test.use({ allowedConsoleErrors: [/403/] });
    test("a refused summary send shows the refusal sentence, not Couldn't send", async ({ page }) => {
    await page.route("**/api/helper-email", async (route) => {
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "not_confirmed" }),
      });
    });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async ({ call, email }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper({ name: "Sarah", email, phone: "555-0100" });
    }, { call: FILLED_CALL, email: CONSENT_MAIL });
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect(page.getByTestId("email-helper-blocked")).toContainText("Sarah asked not to get emails.");
    await expect(page.getByTestId("email-helper")).toHaveCount(0);
    });
  });

  test("Help names Resend only while the switch is on", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // checkedAt now: My calls must not phone home and overwrite the switch.
    await seedHelper(page, {
      ...waitingHelper(),
      helperConsentSwitchOn: true,
      helperConsentCheckedAt: new Date().toISOString(),
    });
    await page.goto("/help");
    await waitForHydration(page);
    await page.getByTestId("help-q-recorded").click();
    await expect(page.getByTestId("help-a-recorded")).toContainText("It keeps their email address so they can say yes");

    await seedHelper(page, { name: "Sarah", email: CONSENT_MAIL, phone: "" });
    await page.goto("/help");
    await waitForHydration(page);
    await page.getByTestId("help-q-recorded").click();
    await expect(page.getByTestId("help-a-recorded")).not.toContainText("It keeps their email address");
  });

  test.describe("STOP after a no", () => {
    test.use({ allowedConsoleErrors: [/403/] });
    test("the server decides: 403 shows the no line and Call Sarah stays", async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 390, height: 844 });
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
          body: JSON.stringify({ ok: false, error: "not_confirmed" }),
        });
      });
      await openScripted(page, { helper: SARAH });
      for (const line of SAMPLE_LINES) await say(page, line);
      await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("stop-email-status")).toHaveText(
        "Sarah asked not to get emails, so I didn't email them.",
        { timeout: 10_000 },
      );
      await expect(page.getByTestId("stop-call")).toBeVisible();
    });
  });
});
