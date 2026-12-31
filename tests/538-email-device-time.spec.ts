import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { composeHelperEmail, formatEmailTime } from "../lib/server/helper-email/compose";
import { localeOf, messages } from "../lib/i18n";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";

// Issue 538: the warning email's time comes from the person's own phone or computer.
// The server validates the numeric UTC offset and writes the time itself. No real email: the route tests pass a fake fetch.

const WINTER = "2026-12-17T22:42:00.000Z";
const EDMONTON = "America/Edmonton";
const R_CODE = { quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." };

test.describe("route: the device time", () => {
  const env = process.env as Record<string, string | undefined>;
  const KEYS = ["HELPER_EMAIL_ENABLED", "RESEND_API_KEY", "SESSION_SECRET"] as const;
  let saved: Record<string, string | undefined> = {};

  test.beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, env[k]]));
    env.HELPER_EMAIL_ENABLED = "on";
    env.RESEND_API_KEY = "test-key";
    env.SESSION_SECRET = "test-helper-email-session-secret";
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

  for (const zone of ["UTC", "Etc/UTC"]) {
    test(`${zone} keeps the unadjusted call time even with a device offset`, async () => {
      const { status, sent } = await send({ timeZone: zone, utcOffsetMinutes: 60 });
      expect(status).toBe(200);
      expect(sent).toHaveLength(1);
      const time = formatEmailTime(WINTER, zone);
      expect(time).toContain("10:42 PM");
      expect(sent[0].text).toContain(time);
      expect(sent[0].html).toContain(time);
    });
  }

});

// The runner's zone table may already contain a rule the device has, or may
// still have the earlier rule. Derive the server offset from its calendar fields.
function serverOffsetAt(instant: string, zone: string): number {
  const date = new Date(instant);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23",
  }).formatToParts(date).map(({ type, value }) => [type, Number(value)]));
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return (wall - date.getTime()) / 60_000;
}

const boundaryCases = [
  { label: "Edmonton before the spring change", zone: EDMONTON, start: "2027-03-14T08:30:00Z", offset: -360, wall: "2027-03-14T02:30:00Z", now: "2027-03-14T12:00:00Z", year: false },
  { label: "Edmonton after the spring change", zone: EDMONTON, start: "2027-03-14T09:30:00Z", offset: -420, wall: "2027-03-14T02:30:00Z", now: "2027-03-14T12:00:00Z", year: false },
  { label: "London before the spring change", zone: "Europe/London", start: "2027-03-28T00:30:00Z", offset: 60, wall: "2027-03-28T01:30:00Z", now: "2027-03-28T12:00:00Z", year: false },
  { label: "St John's before the spring change", zone: "America/St_Johns", start: "2027-03-14T05:00:00Z", offset: -150, wall: "2027-03-14T02:30:00Z", now: "2027-03-14T12:00:00Z", year: false },
  { label: "device new year", zone: EDMONTON, start: "2027-01-01T06:30:00Z", offset: -360, wall: "2027-01-01T00:30:00Z", now: "2027-01-01T06:30:00Z", year: false },
  { label: "device previous year", zone: EDMONTON, start: "2027-01-01T05:30:00Z", offset: -360, wall: "2026-12-31T23:30:00Z", now: "2027-01-01T06:30:00Z", year: true },
] as const;

for (const c of boundaryCases) {
  test(`${c.label}: device wall time and year in all three languages`, () => {
    const serverOffset = serverOffsetAt(c.start, c.zone);
    expect(Math.abs(serverOffset - c.offset), "server and device tables at most one hour apart").toBeLessThanOrEqual(60);
    for (const lang of ["en", "fr", "es"] as const) {
      const t = messages(lang);
      const locale = localeOf(t) || "en-US";
      const input = { trigger: "stop" as const, startTime: c.start, verdict: "stop" as const, reasons: [R_CODE], timeZone: c.zone, now: new Date(c.now) };
      const actual = composeHelperEmail({ ...input, utcOffsetMinutes: c.offset }, t);
      // The hard-coded wall clock and year above are independent of the server's
      // offset table. Use its locale-specific zone label and formatting pattern.
      const options: Intl.DateTimeFormatOptions = {
        weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
        ...(c.year ? { year: "numeric" } : {}), timeZoneName: "longGeneric",
      };
      const zoneName = new Intl.DateTimeFormat(locale, { ...options, timeZone: c.zone })
        .formatToParts(new Date(c.start)).find(part => part.type === "timeZoneName")?.value;
      expect(zoneName, lang).toBeTruthy();
      const expected = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })
        .formatToParts(new Date(c.wall)).map(part => part.type === "timeZoneName" ? zoneName : part.value).join("").replace(/\u202f/g, " ");
      expect(actual.text, lang).toContain(expected);
      expect(actual.html, lang).toContain(expected);
      // An equal server offset or no usable offset must keep the old email byte for byte.
      const baseline = composeHelperEmail(input, t);
      expect(composeHelperEmail({ ...input, utcOffsetMinutes: serverOffset }, t), lang).toEqual(baseline);
      expect(composeHelperEmail({ ...input, utcOffsetMinutes: serverOffset + 61 }, t), lang).toEqual(baseline);
      if (c.offset === serverOffset) expect(actual, lang).toEqual(baseline);
    }
  });
}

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
  expect(body.utcOffsetMinutes).toBe(await page.evaluate(start => 0 - new Date(start).getTimezoneOffset(), body.call.startTime));
  expect(body.when).toBeUndefined();
});
