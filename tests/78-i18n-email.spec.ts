import { expect, test } from "@playwright/test";
import { en, emailLang, messages, type Lang, type ReviewedFlags } from "../lib/i18n";
import { frReviewed } from "../lib/i18n/fr.reviewed";
import { composeHelperEmail, formatCallTime } from "../lib/server/helper-email/compose";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Slice 49 (issue 14), phase (b): the helper email in the call's language.
// PM default (2026-12-18): one email is wholly English or wholly French/Spanish, never
// mixed. Until every email.* key of the language is reviewed, the email is English.

const INPUT = {
  startTime: "2026-12-16T20:05:00.000Z",
  verdict: "stop" as const,
  reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
  timeZone: "America/Toronto",
};

const EMAIL_KEYS = Object.keys(frReviewed).filter((k) => k.startsWith("email."));
const allTrue = Object.fromEntries(Object.keys(frReviewed).map((k) => [k, true])) as ReviewedFlags;

/** Every English sentence the email section and its verdict lines can put in the email. */
function englishEmailStrings(): string[] {
  return [
    ...Object.values(en.email.subject),
    ...Object.values(en.email.opening),
    en.email.mayWantToCall,
    en.email.callTime(""),
    ...Object.values(en.summary.verdict).flatMap((v) => [v.heading, v.body]),
  ].map((s) => s.trim());
}

for (const lang of ["fr", "es"] as const) {
  test(`${lang}: with every email.* key reviewed, the whole email is in ${lang}, with no English line`, () => {
    expect(emailLang(lang, allTrue)).toBe(lang);
    for (const verdict of ["stop", "careful", "ok"] as const) {
      const t = messages(emailLang(lang, allTrue));
      const mail = composeHelperEmail({ ...INPUT, verdict, reasons: verdict === "ok" ? [] : INPUT.reasons }, t);
      expect(mail.subject).toBe(t.email.subject[verdict]);
      expect(mail.text.startsWith(t.email.opening[verdict])).toBe(true);
      for (const english of englishEmailStrings()) {
        expect(`${mail.subject}\n${mail.text}`, `${lang} ${verdict}: "${english}"`).not.toContain(english);
      }
      if (verdict !== "ok") expect(mail.text).toContain(t.email.mayWantToCall);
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
    const time = formatCallTime(INPUT.startTime, INPUT.timeZone, messages(lang).format.locale);
    if (lang === "fr") expect(time).toMatch(/16 décembre 2026.*15 h 05/);
    else expect(time).toMatch(/16 de diciembre de 2026.*3:05/);
    // English keeps its fixed format.
    expect(formatCallTime(INPUT.startTime, INPUT.timeZone)).toBe("Dec 16, 2026, 3:05 PM EST");
  });
}

test("the live flags: a French call's email is English while email.* is unreviewed", () => {
  const unreviewed = EMAIL_KEYS.filter((k) => !frReviewed[k as keyof typeof frReviewed]);
  if (unreviewed.length === 0) test.skip(true, "every French email key is reviewed now");
  expect(emailLang("fr")).toBe("en");
  expect(emailLang("es")).toBe("en");
});

// The route, end to end on the server side: the body's lang reaches the composer.
const SECRET = "playwright-test-session-secret";
function authedRequest(body: object) {
  const token = mintSessionToken(Date.now(), SECRET).token;
  return new Request(`${MCH_TEST_BASE}/mycallhelper/api/helper-email`, {
    method: "POST",
    headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "content-type": "application/json", [SESSION_HEADER]: token },
    body: JSON.stringify(body),
  });
}

test("route: a French call's email (lang: fr) goes out wholly in English while email.* is unreviewed", async () => {
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
  process.env.SESSION_SECRET = SECRET;
  process.env.HELPER_EMAIL_ENABLED = "on";
  process.env.RESEND_API_KEY = "test-key";
  const sent: Array<{ subject: string; text: string }> = [];
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ id: "x" }), { status: 200 });
  }) as typeof fetch;
  const body = {
    callId: `call-${Date.now()}-fr1234`,
    trigger: "stop",
    helper: { name: "Sarah", email: "delivered@resend.dev" },
    call: { startTime: new Date(Date.now() - 60_000).toISOString(), verdict: "stop", reasons: INPUT.reasons },
    timeZone: "UTC",
    lang: "fr",
  };
  const gate = guardPaidRoute(authedRequest(body), "helper_email");
  if (!gate.ok) throw new Error("gate");
  const res = await handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl, log: () => {} });
  expect(res.status).toBe(200);
  expect(sent).toHaveLength(1);
  const expected = emailLang("fr") === "fr" ? messages("fr") : en;
  expect(sent[0].subject).toBe(expected.email.subject.stop);
  expect(sent[0].text.startsWith(expected.email.opening.stop)).toBe(true);
});
