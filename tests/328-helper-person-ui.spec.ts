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
  withCall = false,
) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async ({ h, call }) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper(h);
    if (call) await db.putCall(call);
  }, { h: helper, call: withCall ? FILLED_CALL : null });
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
  test("switch off is quiet on repeated invite and status requests without a session", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const replies = await page.evaluate(async () => {
      const results: Array<{ status: number; body: unknown }> = [];
      for (let i = 0; i < 8; i += 1) {
        for (const route of ["invite", "status"]) {
          const response = await fetch(`/api/helper-email/${route}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          });
          results.push({ status: response.status, body: await response.json() });
        }
      }
      return results;
    });
    expect(replies).toEqual(Array.from({ length: 16 }, () => ({ status: 200, body: { ok: false, error: "disabled" } })));
  });

  test("switch off leaves exact helper records and mints no extra sessions on My calls or Save", async ({ page }) => {
    let sessionRequests = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/session") sessionRequests += 1;
    });
    // After consuming the disabled JSON, My calls reads the helper for status
    // and reads it again to refresh the row. Wait for those reads, so an exact
    // record check cannot win a race against a later consent write.
    await page.addInitScript(() => {
      const probe = { disabled: 0, reads: 0, puts: 0 };
      (window as unknown as { __disabledInviteProbe: typeof probe }).__disabledInviteProbe = probe;
      const json = Response.prototype.json;
      Response.prototype.json = async function () {
        const body = await json.call(this);
        if (this.url.endsWith("/api/helper-email/invite") && body?.error === "disabled") {
          probe.disabled += 1;
          probe.reads = 0;
        }
        return body;
      };
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === "helper") probe.puts += 1;
        return put.call(this, value, key);
      };
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (key) {
        const request = get.call(this, key);
        if (this.name === "helper" && this.transaction.mode === "readonly" && probe.disabled) {
          request.addEventListener("success", () => { probe.reads += 1; });
        }
        return request;
      };
    });
    const waitForDisabled = async () => {
      await page.waitForFunction(() => {
        const probe = (window as unknown as { __disabledInviteProbe: { disabled: number; reads: number } }).__disabledInviteProbe;
        return probe.disabled > 0 && probe.reads >= 2;
      });
    };
    const helperWrites = () => page.evaluate(() => (window as unknown as { __disabledInviteProbe: { puts: number } }).__disabledInviteProbe.puts);
    const readHelper = () => page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      return db.getHelper();
    });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect.poll(() => sessionRequests).toBe(1);
    const saved = { name: "Sarah", email: CONSENT_MAIL, phone: "" };
    await page.evaluate(async (helper) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.setHelper(helper);
    }, saved);
    sessionRequests = 0;
    await page.reload();
    await waitForHydration(page);
    await waitForDisabled();
    expect(await readHelper()).toStrictEqual(saved);
    expect(await helperWrites()).toBe(0);
    expect(sessionRequests).toBe(1);

    sessionRequests = 0;
    await page.goto("/welcome?mode=edit");
    await waitForHydration(page);
    await page.getByLabel("Their email").fill("tom@example.test");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await waitForDisabled();
    expect(await readHelper()).toStrictEqual({ ...saved, email: "tom@example.test" });
    expect(await helperWrites()).toBe(1);
    expect(sessionRequests).toBe(1);
  });

  test("a waiting helper shows the waiting line on My calls", async ({ page }) => {
    await page.route("**/api/helper-email/status", async (route) => {
      await route.fulfill({ status: 200, json: { ok: true, status: "waiting" } });
    });
    await seedHelper(page, waitingHelper(), true);
    await expect(page.getByTestId("helper-line")).toContainText(
      "Waiting for Sarah's yes. Until then I only email them if a call looks like a scam.",
    );
  });

  test("a helper who said no shows the no line on My calls", async ({ page }) => {
    await page.route("**/api/helper-email/status", (route) => route.fulfill({ status: 200, json: { ok: true, status: "no" } }));
    await seedHelper(page, { ...waitingHelper(), helperConsentState: "no" }, true);
    await expect(page.getByTestId("helper-line")).toContainText(
      "Sarah asked not to get emails. I'll still tell you to call them.",
    );
  });

  test("a hanging status check does not slow down My calls", async ({ page }) => {
    await page.route("**/api/helper-email/status", () => new Promise(() => {}));
    await seedHelper(page, waitingHelper(), true);
    await expect(page.getByTestId("helper-line")).toContainText("Waiting for Sarah's yes.", { timeout: 10_000 });
  });

  test("a silent status request releases the lock and the next opening can check again", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    let checks = 0;
    await page.route("**/api/helper-email/status", async (route) => {
      if (++checks === 1) await new Promise<void>(() => {});
      else await route.fulfill({ status: 200, json: { ok: true, status: "yes" } });
    });
    await seedHelper(page, waitingHelper(), true);
    await expect.poll(() => checks).toBe(1);
    await page.clock.fastForward(16_000);
    await expect.poll(() => page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      return (await db.getHelper()).helperConsentStatusUnknown;
    })).toBe(true);
    await expect(page.getByTestId("helper-line")).not.toContainText("Waiting for Sarah's yes.");
    await page.getByTestId("top-bar-help").click();
    await expect(page.getByTestId("help-screen")).toBeVisible();
    await page.clock.fastForward(5 * 60_000 + 1_000);
    const home = page.getByTestId("top-bar-brand");
    await expect(home).toBeVisible();
    await expect(home).toHaveAttribute("href", "/my-calls");
    await home.click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await expect.poll(() => checks).toBe(2);
    await expect.poll(() => page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      return (await db.getHelper()).helperConsentState;
    })).toBe("yes");
  });

  test.describe("invalid status ticket", () => {
    test.use({ allowedConsoleErrors: [/401/] });
    for (const state of ["waiting", "yes", "no"] as const) {
      test(`opening My calls renews an invalid ticket once from ${state}`, async ({ page }) => {
        let invites = 0;
        await page.route("**/api/helper-email/status", (route) => route.fulfill({ status: 401, json: { ok: false, error: "invalid_ticket" } }));
        await page.route("**/api/helper-email/invite", (route) => {
          invites++;
          return route.fulfill({ status: 200, json: { ok: true, answer: "yes", ticket: "new-ticket" } });
        });
        await seedHelper(page, { ...waitingHelper(), helperConsentState: state, helperConsentInviteSentAt: new Date().toISOString() });
        await expect.poll(async () => page.evaluate(async () => {
          const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
          return (await db.getHelper()).helperConsentTicket;
        })).toBe("new-ticket");
        expect(invites).toBe(1);
      });
    }
  });

  for (const previous of ["waiting", "no"] as const) {
    test(`a saved call picks up the in-flight My calls status answer after ${previous}`, async ({ page }) => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/api/helper-email/status", async (route) => {
        await gate;
        await route.fulfill({ status: 200, json: { ok: true, status: "yes" } });
      });
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.evaluate(async ({ call, helper }) => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        await db.putCall(call);
        await db.setHelper(helper);
      }, { call: FILLED_CALL, helper: { ...waitingHelper(), helperConsentState: previous } });
      await page.reload();
      await page.getByTestId("call-row").click();
      await expect(page.getByTestId("email-helper-blocked")).toContainText(previous === "waiting" ? "Waiting for Sarah's yes." : "Sarah asked not to get emails.");
      release();
      await expect(page.getByTestId("email-helper-blocked")).toHaveCount(0);
      await page.getByTestId("call-more").click();
      await expect(page.getByTestId("email-helper")).toBeVisible();
    });
  }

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

  test("an edit with the same address keeps the answer", async ({ page }) => {
    await seedHelper(page, {
      ...waitingHelper(),
      helperConsentCheckedAt: new Date().toISOString(),
    }, true);
    await page.goto("/welcome?mode=edit");
    await waitForHydration(page);
    await page.getByLabel("Their phone number (optional)").fill("555-0100");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/my-calls$/, { timeout: 10_000 });
    const state = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      return (await db.getHelper()).helperConsentState;
    });
    expect(state).toBe("waiting");
    await expect(page.getByTestId("helper-line")).toContainText("Waiting for Sarah's yes.");
  });

  test("the database consent clear does not erase a replacement's ticket", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const saved = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.setHelper({ name: "Sarah", email: "sarah@example.test", phone: "", helperConsentEmail: "older@example.test" });
      const replacement = db.setHelper({ name: "Tom", email: "tom@example.test", phone: "", helperConsentEmail: "tom@example.test", helperConsentTicket: "tom-ticket" });
      const clear = db.clearHelperConsent("sarah@example.test");
      await Promise.all([replacement, clear]);
      return db.getHelper();
    });
    expect(saved).toMatchObject({ name: "Tom", helperConsentEmail: "tom@example.test", helperConsentTicket: "tom-ticket" });
  });

  // A missing contact key returns the quiet disabled response.
  test.describe("switch off", () => {
    test("with the switch off every screen is as today, even with a stored no", async ({ page }) => {
    await seedHelper(page, { ...waitingHelper(), helperConsentState: "no", helperConsentSwitchOn: false }, true);
    // The actual email feature remains live when only contact consent is off.
    await expect(page.getByTestId("helper-line")).toContainText("Your person");
    await expect(page.getByTestId("helper-line")).toContainText("Sarah");
    await expect(page.getByTestId("helper-line")).toContainText(CONSENT_MAIL);
    await expect(page.getByTestId("helper-line")).toContainText("Change");
    await expect(page.getByTestId("helper-line")).not.toContainText("asked not to get emails");

    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async ({ call }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
    }, { call: FILLED_CALL });
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("email-helper")).toBeVisible();
    await expect(page.getByTestId("email-helper-blocked")).toHaveCount(0);
    });
  });

  test("no summary button while waiting; the waiting sentence stands there instead", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async ({ call, helper }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper(helper);
    }, { call: FILLED_CALL, helper: { ...waitingHelper(), helperConsentCheckedAt: new Date().toISOString() } });
    await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
    await waitForHydration(page);
    // Always visible where the emailed line stands, menu never opened.
    await expect(page.getByTestId("email-helper-blocked")).toContainText("Waiting for Sarah's yes.");
    const blocked = page.getByTestId("email-helper-blocked");
    const facts = page.getByTestId("call-facts");
    await expect(facts).not.toContainText("Waiting for Sarah's yes.");
    await expect(blocked).toHaveAttribute("role", "status");
    const factsBox = await facts.boundingBox();
    const blockedBox = await blocked.boundingBox();
    expect(blockedBox!.y).toBeGreaterThanOrEqual(factsBox!.y + factsBox!.height - 1);
    expect(await blocked.evaluate((line) => getComputedStyle(line).fontSize)).toBe(
      await facts.evaluate((line) => getComputedStyle(line).fontSize),
    );
    await expect(page.getByTestId("call-menu")).toHaveCount(0);
  });

  // The stubbed 403 logs a console error; named here so the fixtures allow it.
  test.describe("refused send", () => {
    test.use({ allowedConsoleErrors: [/403/] });
    test("a late read of the earlier status cannot undo a live no", async ({ page }) => {
      let releaseStatus!: () => void;
      let statusStarted = false;
      const statusGate = new Promise<void>((resolve) => { releaseStatus = resolve; });
      await page.route("**/api/helper-email/status", async (route) => {
        statusStarted = true;
        await statusGate;
        await route.fulfill({ status: 200, json: { ok: true, status: "yes" } });
      });
      await page.route("**/api/helper-email", (route) => route.fulfill({ status: 403, json: { ok: false, error: "not_confirmed", answer: "no" } }));
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.evaluate(async ({ call, helper }) => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        await db.putCall(call);
        await db.setHelper(helper);
      }, { call: FILLED_CALL, helper: { ...waitingHelper(), helperConsentState: "yes", helperConsentCheckedAt: new Date(Date.now() - 600_000).toISOString() } });
      await page.goto(`${APP}call?id=${FILLED_CALL.id}`);
      await expect.poll(() => statusStarted).toBe(true);
      // Hold precisely the next read-only helper result, after IndexedDB has
      // captured it and before the screen receives it. Writes continue normally.
      await page.evaluate(() => {
        const open = IDBObjectStore.prototype.get;
        const setSuccess = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "onsuccess")!.set!;
        IDBObjectStore.prototype.get = function (query) {
          const request = open.call(this, query);
          if (this.name === "helper" && this.transaction.mode === "readonly") {
            IDBObjectStore.prototype.get = open;
            Object.defineProperty(request, "onsuccess", {
              set(handler: (event: Event) => void) {
                setSuccess.call(request, (event: Event) => {
                  (window as unknown as { releaseHelperRead?: () => void }).releaseHelperRead = () => handler.call(request, event);
                });
              },
            });
          }
          return request;
        };
      });
      releaseStatus();
      await expect.poll(() => page.evaluate(() => !!(window as unknown as { releaseHelperRead?: () => void }).releaseHelperRead)).toBe(true);
      await page.getByTestId("call-more").click();
      await page.getByTestId("email-helper").click();
      await expect(page.getByTestId("email-helper-blocked")).toContainText("Sarah asked not to get emails.");
      await expect.poll(() => page.evaluate(async () => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        return (await db.getHelper()).helperConsentState;
      })).toBe("no");
      await page.evaluate(async () => {
        (window as unknown as { releaseHelperRead: () => void }).releaseHelperRead();
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      });
      await expect(page.getByTestId("email-helper-blocked")).toContainText("Sarah asked not to get emails.");
      await expect(page.getByTestId("email-helper")).toHaveCount(0);
    });

    test("a refused summary send shows the refusal sentence, not Couldn't send", async ({ page }) => {
    await page.route("**/api/helper-email", async (route) => {
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "not_confirmed", answer: "no" }),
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

    test("a refused summary for waiting shows the waiting sentence, not Couldn't send", async ({ page }) => {
      await page.route("**/api/helper-email", async (route) => {
        await route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "not_confirmed", answer: "waiting" }),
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
      await expect(page.getByTestId("email-helper-blocked")).toContainText("Waiting for Sarah's yes.");
    });
  });

  // The fresh address receives the quiet disabled response with no contact key.
  test.describe("help switch", () => {
    test("Help omits the new Resend sentence even with a stored switch-on flag", async ({ page }) => {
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
      await page.waitForTimeout(300);
      await expect(page.getByTestId("help-a-recorded")).not.toContainText("It keeps their email address so they can say yes");

      await seedHelper(page, { name: "Sarah", email: CONSENT_MAIL, phone: "" });
      await page.goto("/help");
      await waitForHydration(page);
      await page.getByTestId("help-q-recorded").click();
      await expect(page.getByTestId("help-a-recorded")).not.toContainText("It keeps their email address");
    });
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
          body: JSON.stringify({ ok: false, error: "not_confirmed", answer: "no" }),
        });
      });
      await openScripted(page, { helper: SARAH });
      for (const line of SAMPLE_LINES) await say(page, line);
      await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("stop-email-status")).toHaveText(
        "Sarah asked not to get emails, so I didn't email them.",
        { timeout: 10_000 },
      );
      await expect(page.getByTestId("stop-email-status").locator("svg")).toHaveCount(0);
      await expect(page.getByTestId("stop-call")).toBeVisible();
      await expect.poll(async () => page.evaluate(async () => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        const helper = await db.getHelper();
        return [helper.helperConsentEmail, helper.helperConsentState, helper.helperConsentSwitchOn];
      })).toEqual([SARAH.email, "no", true]);
    });
  });
});

test.describe("actual helper email switch off", () => {
  test.use({ helperEmailLive: false });
  test("My calls and Save send no invitation while off; turning the switch back on invites normally", async ({ page }) => {
    const sent: string[] = [];
    await page.route("**/api/helper-email/invite", route => {
      sent.push(route.request().url());
      return route.fulfill({ json: { ok: true, id: "fake-invitation", ticket: "fresh-ticket" } });
    });
    await page.route("**/api/helper-email/status", route => route.fulfill({ json: { ok: true, status: "waiting" } }));
    const saved = { name: "Sarah", email: CONSENT_MAIL, phone: "416-555-0123" };
    await seedHelper(page, saved, true);
    await expect(page.getByTestId("helper-line")).toContainText("Sarah");
    await page.getByTestId("helper-line").click();
    await expect(page.getByLabel("Their name")).toHaveValue("Sarah");
    await page.getByLabel("Their name").fill("Jordan");
    await page.getByTestId("welcome-save").click();
    await expect(page.getByTestId("helper-line")).toContainText("Jordan");
    await page.waitForTimeout(500);
    expect(sent).toHaveLength(0);
    expect(await page.evaluate(() => (window as any).__myCallHelperDb.getHelper())).toEqual({ ...saved, name: "Jordan" });
    await page.evaluate(() => { (window as any).__mchHelperEmailLive = true; });
    await page.getByTestId("helper-line").click();
    await expect(page.getByLabel("Their email", { exact: true })).toHaveValue(CONSENT_MAIL);
    await page.getByTestId("welcome-save").click();
    await expect.poll(() => sent.length).toBe(1);
    await expect.poll(() => page.evaluate(async () => (await (window as any).__myCallHelperDb.getHelper())?.helperConsentTicket)).toBe("fresh-ticket");
  });
});
