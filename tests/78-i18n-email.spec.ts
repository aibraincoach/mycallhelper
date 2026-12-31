import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { en, emailLang, messages, type Lang, type ReviewedFlags } from "../lib/i18n";
import { frReviewed } from "../lib/i18n/fr.reviewed";
import { composeHelperEmail, formatEmailTime } from "../lib/server/helper-email/compose";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Slice 49 (issue 14), phase (b): the helper email in the call's language.
// PM default (2026-12-18): one email is wholly English or wholly French/Spanish, never
// mixed. Until every email.* key of the language is reviewed, the email is English.
// Rebased on slice 53 (issue 171, PR 175): the email's words are email.named / email.noName
// and the headings and helpers beside them in lib/i18n/en.ts.

const INPUT = {
  trigger: "stop" as const,
  startTime: "2026-12-16T20:05:00.000Z",
  verdict: "stop" as const,
  reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
  timeZone: "America/Toronto",
};

const EMAIL_KEYS = Object.keys(frReviewed).filter((k) => k.startsWith("email."));
const allTrue = Object.fromEntries(Object.keys(frReviewed).map((k) => [k, true])) as ReviewedFlags;

/** Every English string the email section can put in the email (including the verdict lines). */
function englishEmailStrings(): string[] {
  const out: string[] = [];
  const walk = (o: unknown) => {
    if (typeof o === "string") out.push(o);
    else if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") Object.values(o).forEach(walk);
  };
  walk(en.email);
  for (const v of Object.values(en.summary.verdict)) out.push(v.heading, v.body);
  return out.map((s) => s.trim()).filter((s) => s.length > 2);
}

for (const lang of ["fr", "es"] as const) {
  test(`${lang}: with every email.* key reviewed, the whole email is in ${lang}, with no English line`, () => {
    expect(emailLang(lang, allTrue)).toBe(lang);
    for (const verdict of ["stop", "careful", "ok"] as const) {
      const t = messages(emailLang(lang, allTrue));
      const trigger = verdict === "ok" ? ("summary" as const) : ("stop" as const);
      const mail = composeHelperEmail({ ...INPUT, trigger, verdict, reasons: verdict === "ok" ? [] : INPUT.reasons }, t);
      expect(mail.subject).toBe(t.email.noName[trigger === "summary" ? "subjectSummary" : "subjectStop"]);
      expect(mail.text.startsWith(t.email.noName.opening)).toBe(true);
      for (const english of englishEmailStrings()) {
        expect(`${mail.subject}\n${mail.text}`, `${lang} ${verdict}: "${english}"`).not.toContain(english);
      }
      expect(mail.text).toContain(t.email.headingReal);
      if (verdict !== "ok") expect(mail.text).toContain(t.email.noName.whatToDo);
    }
  });

  test(`${lang}: with any one email.* key unreviewed, the whole email is English (byte for byte)`, () => {
    const english = composeHelperEmail(INPUT, en);
    for (const key of EMAIL_KEYS) {
      const flags = { ...allTrue, [key]: false };
      const chosen: Lang = emailLang(lang, flags);
      expect(chosen, key).toBe("en");
      expect(composeHelperEmail(INPUT, messages(chosen)), key).toEqual(english);
    }
  });

  test(`${lang}: the call time is written in the language's own date format`, () => {
    const time = formatEmailTime(INPUT.startTime, INPUT.timeZone, new Date("2026-12-18T00:00:00.000Z"), messages(lang));
    if (lang === "fr") expect(time).toMatch(/mercredi 16 décembre à 15 h 05/);
    else expect(time).toMatch(/miércoles, 16 de diciembre, 3:05 p\.m\./);
    // English keeps its fixed en-US format.
    expect(formatEmailTime(INPUT.startTime, INPUT.timeZone, new Date("2026-12-18T00:00:00.000Z"))).toBe(
      "Wednesday, December 16 at 3:05 PM Eastern Time",
    );
  });
}

test("no dictionary string contains a literal ${ or {NB}, and composed emails have no unresolved {token}", () => {
  // Reviewer Round 5 / PR 183 block: template bugs (single quotes around ${NB}) and a missing $
  // shipped literal text; also every placeholder in a composed email must be filled.
  for (const lang of ["en", "fr", "es"] as const) {
    const bad: string[] = [];
    const walk = (o: unknown, key: string) => {
      if (typeof o === "string") {
        if (o.includes("${") || o.includes("{NB}")) bad.push(`${key}: ${o.slice(0, 60)}`);
      } else if (Array.isArray(o)) o.forEach((v, i) => walk(v, `${key}[${i}]`));
      else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) walk(v, key ? `${key}.${k}` : k);
    };
    walk(messages(lang), "");
    expect(bad, lang).toEqual([]);
    const t = messages(lang);
    for (const trigger of ["stop", "summary"] as const) {
      for (const verdict of ["stop", "careful", "ok"] as const) {
        const mail = composeHelperEmail(
          {
            ...INPUT,
            trigger,
            verdict,
            reasons: verdict === "ok" ? [] : INPUT.reasons,
            personFirstName: "Margaret",
            summaryTitle: "Call from the bank",
          },
          t,
        );
        for (const text of [mail.subject, mail.text]) {
          const left = text.match(/\{[A-Za-z][A-Za-z0-9]*\}/g);
          expect(left, `${lang} ${trigger} ${verdict}: unresolved tokens in "${text.slice(0, 80)}"`).toBeNull();
        }
      }
    }
  }
});

// The route, end to end on the server side: the body's lang reaches the composer.
const SECRET = "playwright-test-session-secret";
function authedRequest(body: object) {
  const token = mintSessionToken(Date.now(), SECRET).token;
  return new Request(`${MCH_TEST_BASE}/api/helper-email`, {
    method: "POST",
    headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "content-type": "application/json", [SESSION_HEADER]: token },
    body: JSON.stringify(body),
  });
}

test.describe("live-site helper email language", () => {
  let previousEnv: string | undefined;
  let previousSessionSecret: string | undefined;
  test.beforeEach(() => {
    previousEnv = process.env.VERCEL_ENV;
    previousSessionSecret = process.env.SESSION_SECRET;
    process.env.VERCEL_ENV = "production";
    resetPaidRouteBucketsForTests();
    resetHelperEmailCapsForTests();
    process.env.SESSION_SECRET = SECRET;
    process.env.HELPER_EMAIL_ENABLED = "on";
  });
  test.afterEach(() => {
    if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSessionSecret;
    if (previousEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousEnv;
  });

  async function send(body: object) {
    const sent: Array<{ subject: string; text: string; html: string }> = [];
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ id: "x" }), { status: 200 });
    }) as typeof fetch;
    const gate = guardPaidRoute(authedRequest(body), "helper_email");
    if (!gate.ok) throw new Error("gate");
    const res = await handleHelperEmailRequest(authedRequest(body), gate.clientKey, {
      fetchImpl, apiKey: "test-key", log: () => {},
    });
    return { res, sent };
  }

  for (const lang of ["fr", "es"] as const) {
    test(`route: ${lang} sends an English email on the live site`, async () => {
      const startTime = new Date(Date.now() - 60_000).toISOString();
      const body = {
        callId: `call-${Date.now()}-${lang}1234`,
        trigger: "stop",
        helper: { name: "Sarah", email: "delivered@resend.dev" },
        call: { startTime, verdict: "stop", reasons: INPUT.reasons },
        timeZone: "UTC",
        lang,
      };
      const { res, sent } = await send(body);
      expect(res.status).toBe(200);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject(composeHelperEmail({ ...INPUT, startTime, timeZone: "UTC" }, en));
    });
  }

  test("saved French call sends an English email from the browser on the live site", async ({ page }) => {
    const call = {
      id: `call-${Date.now()}-savedfr`, startTime: new Date(Date.now() - 60_000).toISOString(),
      length: 60, title: "Bank call", about: [], notes: [], fullText: "read me the code",
      verdict: "stop", reasons: INPUT.reasons, todoStates: {}, falseAlarm: false, hungUp: true, lang: "fr",
    };
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (record) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(record);
      await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "" });
    }, call);
    const sent: Array<{ subject: string; text: string; html: string }> = [];
    let requestLang: string | undefined;
    await page.route("**/api/helper-email", async (route) => {
      const body = route.request().postDataJSON();
      requestLang = body.lang;
      expect(body.utcOffsetMinutes).toBe(await page.evaluate(start => 0 - new Date(start).getTimezoneOffset(), call.startTime));
      expect(body.when).toBeUndefined();
      const result = await send(body);
      sent.push(...result.sent);
      await route.fulfill({ status: result.res.status, contentType: "application/json", body: await result.res.text() });
    });
    await page.goto(`${APP}call?id=${call.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah");
    expect(requestLang).toBe("fr");
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe(en.email.noName.subjectSummary);
    expect(sent[0].text.startsWith(en.email.noName.opening)).toBe(true);
    expect(sent[0].text).toContain(formatEmailTime(call.startTime, await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)));
  });
});
