import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { formatEmailTime } from "../lib/server/helper-email/compose";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";

// Issue 538: the warning email's time comes from the person's own phone or computer.
// The server validates the numeric UTC offset and writes the time itself. No real email: the route tests pass a fake fetch.

const WINTER = "2026-12-17T22:42:00.000Z";
const EDMONTON = "America/Edmonton";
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

  for (const [offset, time] of [[-360, "4:42 PM"], [-420, "3:42 PM"]] as const) {
    test(`Edmonton uses device offset ${offset}`, async () => {
      const { status, sent } = await send({ utcOffsetMinutes: offset });
      expect(status).toBe(200);
      expect(sent).toHaveLength(1);
      expect(sent[0].text).toContain(`December 17 at ${time} Mountain Time`);
      expect(sent[0].html).toContain(`December 17 at ${time} Mountain Time`);
    });
  }

  test("email proof: the device offset corrects the server clock", async ({ page }, testInfo) => {
    const serverTime = formatEmailTime(WINTER, EDMONTON);
    const offset = serverTime.includes("3:42 PM") ? -360 : -420;
    const time = offset === -360 ? "4:42 PM" : "3:42 PM";
    const { status, sent } = await send({ utcOffsetMinutes: offset });
    expect(status).toBe(200);
    await page.setContent(sent[0].html);
    await page.screenshot({ path: testInfo.outputPath("email.png") });
    expect(sent[0].text).toContain(`December 17 at ${time} Mountain Time`);
  });

  test("missing or invalid offsets fall back and arbitrary time text is ignored", async () => {
    const serverTime = formatEmailTime(WINTER, EDMONTON);
    const serverOffset = serverTime.includes("3:42 PM") ? -420 : -360;
    const wrong: unknown[] = [undefined, "Call 1 800 555 0199 now to claim your refund", "-360", 1.5, 9999, NaN, serverOffset + 61, -721, 841];
    for (const utcOffsetMinutes of wrong) {
      resetHelperEmailCapsForTests();
      resetPaidRouteBucketsForTests();
      const { status, sent } = await send({ utcOffsetMinutes, when: "Call 1 800 555 0199 now to claim your refund" });
      expect(status, String(utcOffsetMinutes)).toBe(200);
      expect(sent[0].text).toContain(`on ${serverTime} (their time)`);
      expect(sent[0].text).not.toContain("claim your refund");
      expect(sent[0].html).not.toContain("claim your refund");
    }
  });

  test("unknown zone falls back to UTC even with an offset", async () => {
    const { status, sent } = await send({ timeZone: "Mars/Olympus", utcOffsetMinutes: 60 });
    expect(status).toBe(200);
    expect(sent[0].text).toContain(formatEmailTime(WINTER, "UTC"));
  });

});

test("STOP: the posted email carries the device's UTC offset at the call start", async ({ page }) => {
  const posted: Array<{ call: { startTime: string }; timeZone?: string; utcOffsetMinutes?: number; when?: string }> = [];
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
  expect(body.utcOffsetMinutes).toBe(await page.evaluate(start => -new Date(start).getTimezoneOffset(), body.call.startTime));
  expect(body.when).toBeUndefined();
});
