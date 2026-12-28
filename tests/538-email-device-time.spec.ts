import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { formatEmailTime } from "../lib/server/helper-email/compose";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";

// Issue 538: the warning email's time comes from the person's own phone or computer.
// The server checks the form and length, and falls back to its own time when that text
// is missing or wrong. No real email: the route tests pass a fake fetch.

const WINTER = "2026-12-17T22:42:00.000Z";
const EDMONTON = "America/Edmonton";
// A well-formed time the server would never write for WINTER in Edmonton, whatever
// time-zone tables that Node has: July, not December.
const DEVICE_TIME = "Friday, July 17 at 3:42 PM Mountain Time";
const R_CODE = { quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." };

test.describe("route: the device time", () => {
  const env = process.env as Record<string, string | undefined>;
  const KEYS = ["HELPER_EMAIL_ENABLED", "RESEND_API_KEY"] as const;
  let saved: Record<string, string | undefined> = {};

  test.beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, env[k]]));
    env.HELPER_EMAIL_ENABLED = "on";
    env.RESEND_API_KEY = "test-key";
    resetPaidRouteBucketsForTests();
    resetHelperEmailCapsForTests();
  });
  test.afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete env[k];
      else env[k] = saved[k];
    }
  });

  let seq = 0;
  async function send(extra: Record<string, unknown> = {}) {
    const sent: Array<{ text: string; html: string }> = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: "mock" }), { status: 200 });
    }) as unknown as typeof fetch;
    seq += 1;
    const body = {
      callId: `call-${Date.now()}-d${seq}`,
      trigger: "stop" as const,
      helper: { name: "Sarah", email: "delivered@resend.dev" },
      call: { startTime: WINTER, verdict: "stop" as const, reasons: [R_CODE] },
      timeZone: EDMONTON,
      ...extra,
    };
    const req = new Request("http://localhost/api/helper-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await handleHelperEmailRequest(req, "test-client", { fetchImpl, log: () => {} });
    return { status: res.status, sent };
  }

  test("a valid device time is used even when it differs from the server's own time", async () => {
    const serverTime = formatEmailTime(WINTER, EDMONTON);
    const { status, sent } = await send({ when: DEVICE_TIME });
    expect(status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain(`on ${DEVICE_TIME} (their time)`);
    expect(sent[0].text).not.toContain(serverTime);
    expect(sent[0].html).toContain(DEVICE_TIME);
  });

  test("a missing device time falls back to the server's own time", async () => {
    const serverTime = formatEmailTime(WINTER, EDMONTON);
    const { status, sent } = await send();
    expect(status).toBe(200);
    expect(sent[0].text).toContain(`on ${serverTime} (their time)`);
  });

  test("a wrong device time falls back: empty, too long, markup, a link, or not text", async () => {
    const serverTime = formatEmailTime(WINTER, EDMONTON);
    const wrong: unknown[] = [
      "",
      "   ",
      "x".repeat(121),
      "<b>Thursday, December 17 at 4:42 PM</b>",
      "Thursday, December 17 at 4:42 PM https://evil.example",
      "Visit www.evil.example at 4:42 PM",
      "mail me at helper@evil.example 4:42 PM",
      "no digits here at all",
      42,
      { text: DEVICE_TIME },
    ];
    for (const when of wrong) {
      resetHelperEmailCapsForTests();
      resetPaidRouteBucketsForTests();
      const { status, sent } = await send({ when });
      expect(status, String(when)).toBe(200);
      expect(sent[0].text, String(when)).toContain(`on ${serverTime} (their time)`);
      expect(sent[0].text, String(when)).not.toContain("evil.example");
      expect(sent[0].html, String(when)).not.toContain("<b>");
    }
  });
});

test("STOP: the posted email carries the device's own formatted time", async ({ page }) => {
  const posted: Array<{ call: { startTime: string }; timeZone?: string; when?: string }> = [];
  await routeChecks(page, sampleReply);
  await page.route("**/api/helper-email", async (route) => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await openScripted(page, { helper: { ...SARAH, email: "delivered@resend.dev" } });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => posted.length, { timeout: 10_000 }).toBe(1);
  const body = posted[0];
  expect(typeof body.timeZone).toBe("string");
  expect(typeof body.when).toBe("string");
  expect(body.when).toBe(formatEmailTime(body.call.startTime, body.timeZone));
});
