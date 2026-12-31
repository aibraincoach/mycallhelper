import { expect, test } from "@playwright/test";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { mintInviteToken, resetConsentCacheForTests } from "../lib/server/helper-email/consent";
import { REVIEWED } from "../lib/i18n";
import {
  handleHelperEmailRequest,
  resetHelperEmailCapsForTests,
} from "../lib/server/helper-email/route-handler";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Issue 328 PR (1): server consent gate. Node-level, keyless, stand-in Resend only.
// No real email and no key is read. The contact key name is RESEND_CONTACTS_API_KEY.

const SECRET = "playwright-test-session-secret";
const SEND_KEY = "send-test-key";
const CONTACT_KEY = "contacts-test-key";
const HELPER = "sarah@example.test";

const ASK = "You haven't said yes to emails from My Call Helper yet. I sent this one because Margaret's call looked like a scam.";
const NO_LINKS = "This email has no links and no attachments.";

type Contact = {
  email: string;
  unsubscribed: boolean;
  properties: Record<string, { value: string; type: string }>;
};

type SentMail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  authorization: string;
  idempotencyKey: string;
};

/** Parse the confirm token from the /helper/confirm#t=...&a=... link in an email. */
function tokenFromMail(text: string): string {
  const link = text.match(/https?:\/\/\S+/)?.[0] ?? "";
  expect(link).toContain("/helper/confirm#t=");
  expect(link).not.toContain("?t=");
  return (link.split("#t=")[1] ?? "").split("&")[0] ?? "";
}

/** The agree/stop action carried by a confirm link in an email. */
function actionFromMail(text: string): string {
  const link = text.match(/https?:\/\/\S+/)?.[0] ?? "";
  return new URLSearchParams(link.split("#")[1] ?? "").get("a") ?? "";
}

/** HTML escapes & in hrefs; mail clients decode it back before following the link. */
function hrefAction(html: string, linkText: string): string {
  const href = html.match(new RegExp(`<a[^>]*href="([^"]+)"[^>]*>${linkText}<\\/a>`))?.[1] ?? "";
  expect(href).toContain("/helper/confirm#t=");
  return new URLSearchParams((href.replaceAll("&amp;", "&").split("#")[1] ?? "")).get("a") ?? "";
}

function authedRequest(path: string, body: object, method = "POST") {
  const token = mintSessionToken(Date.now(), SECRET).token;
  return new Request(`${MCH_TEST_BASE}${path}`, {
    method,
    headers: {
      host: MCH_TEST_HOST_HEADER,
      origin: MCH_TEST_BASE,
      "content-type": "application/json",
      [SESSION_HEADER]: token,
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}

function stopBody(callId: string, trigger: "stop" | "summary" = "stop") {
  return {
    callId,
    trigger,
    demo: false,
    helper: { name: "Sarah", email: HELPER },
    person: { firstName: "Margaret" },
    call: {
      startTime: new Date().toISOString(),
      verdict: trigger === "stop" ? ("stop" as const) : ("ok" as const),
      reasons: trigger === "stop" ? [{ quote: "gift cards", why: "Scam pattern." }] : [],
      title: "A call",
    },
    lang: "en",
    timeZone: "UTC",
  };
}

function makeStandIn(
  opts: {
    property?: boolean;
    lookup?: "ok" | "fail";
    hangContacts?: boolean;
    hangList?: boolean;
    hangContact?: boolean;
    listFail?: boolean;
    badList?: "unreadable" | "odd" | "empty" | "more" | "noflag";
    badContact?: "unreadable" | "odd" | "wrong" | "noprops" | "oddprops" | "novalue";
    slowWriteMs?: number;
    conflictEmails?: "in_progress";
  } = {},
) {
  const contacts = new Map<string, Contact>();
  const mail: SentMail[] = [];
  const contactCalls: { method: string; url: string; authorization: string }[] = [];
  const property = opts.property !== false;
  const lookup = opts.lookup ?? "ok";
  // Mutable mid-test: flip net.listFail after a success to prove the cached switch.
  const net = {
    hangList: opts.hangList === true || opts.hangContacts === true,
    hangContact: opts.hangContact === true || opts.hangContacts === true,
    listFail: opts.listFail === true,
    badList: opts.badList,
    badContact: opts.badContact,
    slowWriteMs: opts.slowWriteMs ?? 0,
    conflictEmails: opts.conflictEmails,
  };
  // Resend's idempotency table: same key + same body replays, same key +
  // different body is 409 invalid_idempotent_request (docs, read 2026-12-28).
  const idem = new Map<string, { body: string; id: string }>();

  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const authorization = headers.get("authorization") ?? "";
    if (url.startsWith("https://api.resend.com/emails")) {
      if (net.conflictEmails === "in_progress") {
        return new Response(JSON.stringify({ name: "concurrent_idempotent_requests" }), { status: 409 });
      }
      const raw = String(init?.body ?? "{}");
      const body = JSON.parse(raw) as {
        to?: string[];
        subject?: string;
        text?: string;
        html?: string;
      };
      const idemKey = headers.get("idempotency-key") ?? "";
      if (idemKey) {
        const prev = idem.get(idemKey);
        if (prev) {
          if (prev.body === raw) return new Response(JSON.stringify({ id: prev.id }), { status: 200 });
          return new Response(JSON.stringify({ name: "invalid_idempotent_request" }), { status: 409 });
        }
      }
      const id = `mail-${mail.length}`;
      if (idemKey) idem.set(idemKey, { body: raw, id });
      mail.push({
        to: body.to?.[0] ?? "",
        subject: body.subject ?? "",
        text: body.text ?? "",
        html: body.html ?? "",
        authorization,
        idempotencyKey: idemKey,
      });
      return new Response(JSON.stringify({ id }), { status: 200 });
    }
    contactCalls.push({ method, url, authorization });
    if (authorization !== `Bearer ${CONTACT_KEY}`) {
      return new Response(JSON.stringify({ name: "restricted_api_key" }), { status: 401 });
    }
    if (
      net.hangList &&
      url.startsWith("https://api.resend.com/contact-properties")
    ) {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal as AbortSignal | null | undefined;
        if (signal?.aborted) return reject(new DOMException("aborted", "AbortError"));
        signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }
    if (net.hangContact && url.includes("/contacts")) {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal as AbortSignal | null | undefined;
        if (signal?.aborted) return reject(new DOMException("aborted", "AbortError"));
        signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }
    if (lookup === "fail" && url.includes("/contacts")) {
      return new Response(JSON.stringify({ message: "down" }), { status: 500 });
    }
    if (url.startsWith("https://api.resend.com/contact-properties") && method === "GET") {
      if (net.listFail) return new Response(JSON.stringify({ message: "down" }), { status: 500 });
      if (net.badList === "unreadable") return new Response("cut off {{", { status: 200 });
      if (net.badList === "odd")
        return new Response(JSON.stringify({ data: [{}], has_more: false }), { status: 200 });
      if (net.badList === "empty") return new Response(JSON.stringify({}), { status: 200 });
      if (net.badList === "more") return new Response(JSON.stringify({ data: [], has_more: true }), { status: 200 });
      if (net.badList === "noflag") return new Response(JSON.stringify({ data: [] }), { status: 200 });
      const data = property
        ? [{ key: "helper_consent", type: "string", fallback_value: "" }]
        : [];
      return new Response(JSON.stringify({ data, has_more: false }), { status: 200 });
    }
    const contactMatch = url.match(/^https:\/\/api\.resend\.com\/contacts\/([^/?]+)$/);
    if (contactMatch) {
      const email = decodeURIComponent(contactMatch[1]).toLowerCase();
      if (method === "GET") {
        if (net.badContact === "unreadable") return new Response("cut off {{", { status: 200 });
        if (net.badContact === "odd") return new Response(JSON.stringify(["contact"]), { status: 200 });
        if (net.badContact === "wrong") {
          return new Response(
            JSON.stringify({ object: "contact", id: "c9", email: "someone@else.test", unsubscribed: false, properties: {} }),
            { status: 200 },
          );
        }
        if (net.badContact === "noprops") {
          return new Response(JSON.stringify({ object: "contact", id: "c9", email: HELPER, unsubscribed: false }), {
            status: 200,
          });
        }
        if (net.badContact === "oddprops") {
          return new Response(
            JSON.stringify({ object: "contact", id: "c9", email: HELPER, unsubscribed: false, properties: "yes" }),
            { status: 200 },
          );
        }
        if (net.badContact === "novalue") {
          return new Response(
            JSON.stringify({
              object: "contact",
              id: "c9",
              email: HELPER,
              unsubscribed: false,
              properties: { helper_consent: { type: "string" } },
            }),
            { status: 200 },
          );
        }
        const found = contacts.get(email);
        if (!found) return new Response(JSON.stringify({ message: "not found" }), { status: 404 });
        return new Response(JSON.stringify({ object: "contact", ...found }), { status: 200 });
      }
      if (method === "PATCH" || method === "POST") {
        if (net.slowWriteMs > 0) await new Promise((r) => setTimeout(r, net.slowWriteMs));
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          unsubscribed?: boolean;
          properties?: Record<string, string>;
        };
        const current = contacts.get(email) ?? { email, unsubscribed: false, properties: {} };
        if (body.properties?.helper_consent) {
          if (!property) return new Response(JSON.stringify({ message: "property missing" }), { status: 422 });
          current.properties.helper_consent = { value: body.properties.helper_consent, type: "string" };
        }
        if (typeof body.unsubscribed === "boolean") current.unsubscribed = body.unsubscribed;
        contacts.set(email, current);
        return new Response(JSON.stringify({ object: "contact", id: "c1" }), { status: 200 });
      }
    }
    if (url === "https://api.resend.com/contacts" && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        email?: string;
        unsubscribed?: boolean;
        properties?: Record<string, string>;
      };
      const email = (body.email ?? "").toLowerCase();
      if (body.properties?.helper_consent && !property) {
        return new Response(JSON.stringify({ message: "property missing" }), { status: 422 });
      }
      contacts.set(email, {
        email,
        unsubscribed: body.unsubscribed === true,
        properties: body.properties?.helper_consent
          ? { helper_consent: { value: body.properties.helper_consent, type: "string" } }
          : {},
      });
      return new Response(JSON.stringify({ object: "contact", id: "c1" }), { status: 200 });
    }
    return new Response(JSON.stringify({ message: "unexpected" }), { status: 500 });
  }) as typeof fetch;

  return { fetchImpl, contacts, mail, contactCalls, net };
}

async function sendCall(
  body: object,
  fetchImpl: typeof fetch,
  log: (entry: Record<string, unknown>) => void = () => {},
) {
  const req = authedRequest("/api/helper-email", body);
  const gate = guardPaidRoute(req, "helper_email");
  if (!gate.ok) throw new Error("gate");
  return handleHelperEmailRequest(authedRequest("/api/helper-email", body), gate.clientKey, {
    fetchImpl,
    log,
  });
}

let previousSessionSecret: string | undefined;
test.beforeEach(() => {
  previousSessionSecret = process.env.SESSION_SECRET;
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
  resetConsentCacheForTests();
  process.env.SESSION_SECRET = SECRET;
  process.env.HELPER_EMAIL_ENABLED = "on";
  process.env.RESEND_API_KEY = SEND_KEY;
  delete process.env.RESEND_CONTACTS_API_KEY;
});

test.afterEach(() => {
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
  process.env.RESEND_API_KEY = "";
  process.env.RESEND_CONTACTS_API_KEY = "";
  resetConsentCacheForTests();
});

test("without the contact key a STOP email still goes out and Resend contacts are not asked", async () => {
  const standIn = makeStandIn();
  const res = await sendCall(stopBody(`call-${Date.now()}-off1`), standIn.fetchImpl);
  expect(res.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].text).toContain(NO_LINKS);
  expect(standIn.mail[0].text).not.toContain(ASK);
  expect(standIn.contactCalls).toHaveLength(0);
});

test("with the contact key and no helper_consent property the send stays as today", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn({ property: false });
  const res = await sendCall(stopBody(`call-${Date.now()}-noprop`), standIn.fetchImpl);
  expect(res.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].text).toContain(NO_LINKS);
  expect(standIn.mail[0].text).not.toContain(ASK);
});

test("unanswered STOP sends once with the ask and Stop these emails; the no-links line is left off", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const res = await sendCall(stopBody(`call-${Date.now()}-ask1`), standIn.fetchImpl);
  expect(res.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].to).toBe(HELPER);
  expect(standIn.mail[0].text).toContain(ASK);
  expect(standIn.mail[0].text).toContain("Yes, email me");
  expect(standIn.mail[0].text).toContain("Stop these emails");
  expect(standIn.mail[0].html).toContain("Yes, email me");
  expect(standIn.mail[0].html).toContain("Stop these emails");
  // The real warning stays, only the no-links sentence goes: heading and
  // warning in the usual place in normal colour, ahead of the muted ask block.
  expect(standIn.mail[0].text).toContain("How to know this email is real");
  expect(standIn.mail[0].text).toContain("never asks you for money, codes, or passwords");
  const headingAt = standIn.mail[0].html.indexOf("How to know this email is real");
  const mutedAt = standIn.mail[0].html.indexOf("margin-top:24px");
  expect(headingAt).toBeGreaterThan(-1);
  expect(mutedAt).toBeGreaterThan(-1);
  expect(headingAt).toBeLessThan(mutedAt);
  expect(standIn.mail[0].html).toContain("never asks you for money, codes, or passwords");
  // Designer buttons: an olive button for yes, an underlined link for stop.
  expect(standIn.mail[0].html).toContain("background:#46521a");
  expect(standIn.mail[0].html).toContain("text-decoration:underline");
  expect(hrefAction(standIn.mail[0].html, "Yes, email me")).toBe("agree");
  expect(hrefAction(standIn.mail[0].html, "Stop these emails")).toBe("stop");
  expect(actionFromMail(standIn.mail[0].text)).toBe("agree");
  expect(standIn.mail[0].text).toContain("a=stop");
  expect(standIn.mail[0].text).not.toContain(NO_LINKS);
  expect(standIn.mail[0].authorization).toBe(`Bearer ${SEND_KEY}`);
  expect(standIn.contactCalls.length).toBeGreaterThan(0);
  for (const call of standIn.contactCalls) {
    expect(call.authorization).toBe(`Bearer ${CONTACT_KEY}`);
  }
});

test("an unanswered summary is not sent", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const res = await sendCall(stopBody(`call-${Date.now()}-sum1`, "summary"), standIn.fetchImpl);
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ ok: false, error: "not_confirmed", answer: "waiting" });
  expect(standIn.mail).toHaveLength(0);
});

test("a helper who said yes gets the STOP email and the summary with a Stop link", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "yes", type: "string" } },
  });
  const stop = await sendCall(stopBody(`call-${Date.now()}-yes1`), standIn.fetchImpl);
  expect(stop.status).toBe(200);
  expect(standIn.mail[0].text).not.toContain(NO_LINKS);
  expect(standIn.mail[0].text).toContain("Stop these emails");
  expect(standIn.mail[0].text).not.toContain(ASK);
  const summary = await sendCall(stopBody(`call-${Date.now()}-yes2`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(200);
  expect(standIn.mail).toHaveLength(2);
  expect(standIn.mail[1].text).not.toContain(NO_LINKS);
  expect(standIn.mail[1].text).toContain("Stop these emails");
});

test("a helper who said no gets neither the STOP email nor the summary", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "no", type: "string" } },
  });
  const stop = await sendCall(stopBody(`call-${Date.now()}-no1`), standIn.fetchImpl);
  expect(stop.status).toBe(403);
  expect(await stop.json()).toEqual({ ok: false, error: "not_confirmed", answer: "no" });
  const summary = await sendCall(stopBody(`call-${Date.now()}-no2`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(403);
  expect(standIn.mail).toHaveLength(0);
});

test("when the contact lookup fails the STOP email still goes out and the summary waits", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn({ lookup: "fail" });
  const stop = await sendCall(stopBody(`call-${Date.now()}-failstop`), standIn.fetchImpl);
  expect(stop.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  const summary = await sendCall(stopBody(`call-${Date.now()}-failsum`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(403);
  expect(standIn.mail).toHaveLength(1);
});

test("the invitation uses the designer words and a signed link, and a yes is a POST", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const invite = await import("../lib/server/helper-email/invite-handler");
  const confirm = await import("../lib/server/helper-email/confirm-handler");
  const inviteBody = {
    helper: { name: "Sarah", email: HELPER },
    person: { firstName: "Margaret" },
    lang: "en",
  };
  const inviteReq = authedRequest("/api/helper-email/invite", inviteBody);
  const inviteGate = guardPaidRoute(inviteReq, "helper_invite" as "helper_email");
  expect(inviteGate.ok).toBe(true);
  if (!inviteGate.ok) return;
  const invited = await invite.handleHelperInviteRequest(
    authedRequest("/api/helper-email/invite", inviteBody),
    inviteGate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(invited.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].subject).toBe("Margaret would like you to be their call helper");
  expect(standIn.mail[0].text).toContain(
    "Hello Sarah, Margaret uses My Call Helper, a free app that listens to their phone calls for signs of a scam. If a call looks like a scam, it can email you, so you can check on Margaret. Would you like these emails?",
  );
  expect(standIn.mail[0].text).toContain("Yes, email me");
  expect(standIn.mail[0].text).toContain(
    "If you don't know Margaret, please ignore this email. You won't get anything else from us.",
  );
  // Invitation: the same olive button, last line muted; the button is the agree link.
  expect(standIn.mail[0].html).toContain("background:#46521a");
  expect(hrefAction(standIn.mail[0].html, "Yes, email me")).toBe("agree");
  const token = tokenFromMail(standIn.mail[0].text);
  expect(token.length).toBeGreaterThan(20);
  expect(token).not.toContain(HELPER);

  const getRes = await confirm.handleHelperConfirmRequest(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }, "GET"),
    inviteGate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(getRes.status).toBeGreaterThanOrEqual(400);
  expect(standIn.contacts.get(HELPER)?.properties.helper_consent?.value).not.toBe("yes");

  const yes = await confirm.handleHelperConfirmRequest(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }),
    inviteGate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(yes.status).toBe(200);
  expect(standIn.contacts.get(HELPER)?.properties.helper_consent?.value).toBe("yes");

  const stop = await sendCall(stopBody(`call-${Date.now()}-afteryes`), standIn.fetchImpl);
  expect(stop.status).toBe(200);
  expect(standIn.mail.at(-1)?.text).not.toContain(NO_LINKS);
  expect(standIn.mail.at(-1)?.text).toContain("Stop these emails");
  expect(standIn.mail.at(-1)?.text).not.toContain(ASK);
});

test("Stop these emails records no, and a bad link writes nothing", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const invite = await import("../lib/server/helper-email/invite-handler");
  const confirm = await import("../lib/server/helper-email/confirm-handler");
  const inviteBody = {
    helper: { name: "Sarah", email: HELPER },
    person: { firstName: "Margaret" },
    lang: "en",
  };
  const gate = guardPaidRoute(authedRequest("/api/helper-email/invite", inviteBody), "helper_invite" as "helper_email");
  if (!gate.ok) throw new Error("gate");
  await invite.handleHelperInviteRequest(
    authedRequest("/api/helper-email/invite", inviteBody),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  const token = tokenFromMail(standIn.mail[0].text);

  const bad = await confirm.handleHelperConfirmRequest(
    authedRequest("/api/helper-email/confirm", { token: `${token}x`, action: "stop" }),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(bad.status).toBe(403);
  expect(standIn.contacts.get(HELPER)?.properties.helper_consent?.value).not.toBe("no");

  const stopped = await confirm.handleHelperConfirmRequest(
    authedRequest("/api/helper-email/confirm", { token, action: "stop" }),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(stopped.status).toBe(200);
  expect(standIn.contacts.get(HELPER)?.properties.helper_consent?.value).toBe("no");

  const send = await sendCall(stopBody(`call-${Date.now()}-afterstop`), standIn.fetchImpl);
  expect(send.status).toBe(403);
  expect(standIn.mail).toHaveLength(1);
});

test("handler logs do not contain the helper address or the invite token", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const lines: string[] = [];
  const log = (entry: Record<string, unknown>) => {
    lines.push(JSON.stringify(entry));
  };
  await sendCall(stopBody(`call-${Date.now()}-log1`), standIn.fetchImpl, log);
  const invite = await import("../lib/server/helper-email/invite-handler");
  const inviteBody = {
    helper: { name: "Sarah", email: HELPER },
    person: { firstName: "Margaret" },
    lang: "en",
  };
  const gate = guardPaidRoute(authedRequest("/api/helper-email/invite", inviteBody), "helper_invite" as "helper_email");
  if (!gate.ok) throw new Error("gate");
  await invite.handleHelperInviteRequest(
    authedRequest("/api/helper-email/invite", inviteBody),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log },
  );
  const token = tokenFromMail(standIn.mail.at(-1)?.text ?? "");
  const joined = lines.join("\n");
  expect(joined).not.toContain(HELPER);
  expect(joined).not.toContain("@");
  if (token) expect(joined).not.toContain(token);
});

async function sendInvite(
  standIn: ReturnType<typeof makeStandIn>,
  helper: { name: string; email: string },
  log: (entry: Record<string, unknown>) => void = () => {},
) {
  const invite = await import("../lib/server/helper-email/invite-handler");
  const body = { helper, person: { firstName: "Margaret" }, lang: "en" };
  const gate = guardPaidRoute(authedRequest("/api/helper-email/invite", body), "helper_invite" as "helper_email");
  if (!gate.ok) throw new Error("gate");
  const res = await invite.handleHelperInviteRequest(
    authedRequest("/api/helper-email/invite", body),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log },
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

test("a hanging property list never holds up a STOP email", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn({ hangList: true });
  const start = Date.now();
  const stop = await sendCall(stopBody(`call-${Date.now()}-hanglist`), standIn.fetchImpl);
  expect(Date.now() - start).toBeLessThan(3000);
  expect(stop.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  const summary = await sendCall(stopBody(`call-${Date.now()}-hanglistsum`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(403);
  expect(standIn.mail).toHaveLength(1);
});

test("a hanging contact read never holds up a STOP email", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn({ hangContact: true });
  const start = Date.now();
  const stop = await sendCall(stopBody(`call-${Date.now()}-hangread`), standIn.fetchImpl);
  expect(Date.now() - start).toBeLessThan(3000);
  expect(stop.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  const summary = await sendCall(stopBody(`call-${Date.now()}-hangreadsum`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(403);
  expect(standIn.mail).toHaveLength(1);
});

test("a failed property list is lookup-failed, not switch-off", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn({ listFail: true });
  const stop = await sendCall(stopBody(`call-${Date.now()}-listfail`), standIn.fetchImpl);
  expect(stop.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].text).toContain(NO_LINKS);
  expect(standIn.mail[0].text).not.toContain(ASK);
  const summary = await sendCall(stopBody(`call-${Date.now()}-listfailsum`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(403);
  expect(await summary.json()).toEqual({ ok: false, error: "not_confirmed", answer: "unknown" });
  expect(standIn.mail).toHaveLength(1);

  const invited = await sendInvite(standIn, { name: "Sarah", email: HELPER });
  expect(invited.status).toBe(503);
  expect(standIn.mail).toHaveLength(1);

  const confirm = await import("../lib/server/helper-email/confirm-handler");
  const token = mintInviteToken({ email: HELPER, helperName: "Sarah", personFirstName: "Margaret" }, Date.now(), SECRET);
  const gate = guardPaidRoute(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }),
    "helper_confirm" as "helper_email",
  );
  if (!gate.ok) throw new Error("gate");
  const answered = await confirm.handleHelperConfirmRequest(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(answered.status).toBe(503);
});

test("a property once seen stays on when the list later fails", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "yes", type: "string" } },
  });
  const first = await sendCall(stopBody(`call-${Date.now()}-cache1`, "summary"), standIn.fetchImpl);
  expect(first.status).toBe(200);
  standIn.net.listFail = true;
  const second = await sendCall(stopBody(`call-${Date.now()}-cache2`, "summary"), standIn.fetchImpl);
  expect(second.status).toBe(200);
  expect(standIn.mail).toHaveLength(2);
});

test("one invitation per address per day", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const first = await sendInvite(standIn, { name: "Sarah", email: HELPER });
  expect(first.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  const key = standIn.mail[0].idempotencyKey;
  expect(key).toMatch(/^mch-invite-v1\/\d{4}-\d{2}-\d{2}\//);
  expect(key).not.toContain(HELPER);

  const second = await sendInvite(standIn, { name: "Sarah Smith", email: HELPER });
  expect(second.status).toBe(200);
  expect(second.body).toEqual({ ok: true, alreadySent: true, ticket: expect.any(String) });
  expect(standIn.mail).toHaveLength(1);
});

test("an unreadable or odd Resend body is can't-tell, not off or unanswered", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const modes = [
    { badList: "unreadable" },
    { badList: "odd" },
    { badList: "empty" },
    { badList: "more" },
    { badList: "noflag" },
    { badContact: "unreadable" },
    { badContact: "odd" },
    { badContact: "wrong" },
    { badContact: "noprops" },
    { badContact: "oddprops" },
    { badContact: "novalue" },
  ] as const;
  for (const mode of modes) {
    resetPaidRouteBucketsForTests();
    resetHelperEmailCapsForTests();
    resetConsentCacheForTests();
    const standIn = makeStandIn(mode);
    const stop = await sendCall(stopBody(`call-${Date.now()}-badbody`), standIn.fetchImpl);
    expect(stop.status).toBe(200);
    expect(standIn.mail).toHaveLength(1);
    if ("badList" in mode) {
      expect(standIn.mail[0].text).toContain(NO_LINKS);
      expect(standIn.mail[0].text).not.toContain("Stop these emails");
    } else {
      expect(standIn.mail[0].text).not.toContain(NO_LINKS);
      expect(standIn.mail[0].text).toContain("Stop these emails");
    }
    expect(standIn.mail[0].text).not.toContain(ASK);
    const summary = await sendCall(stopBody(`call-${Date.now()}-badbodysum`, "summary"), standIn.fetchImpl);
    expect(summary.status).toBe(403);
    expect(await summary.json()).toEqual({ ok: false, error: "not_confirmed", answer: "unknown" });
  }
});

test("a non-contact answer is lookup_failed even with the right address", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "yes", type: "string" } },
  });
  const raw = standIn.fetchImpl;
  standIn.fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await raw(input, init);
    if (String(input).includes("/contacts/")) {
      const body = (await res.json()) as Record<string, unknown>;
      return new Response(JSON.stringify({ ...body, object: "other" }), { status: res.status });
    }
    return res;
  }) as typeof fetch;
  const stop = await sendCall(stopBody(`call-${Date.now()}-notcontact`), standIn.fetchImpl);
  expect(stop.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].text).not.toContain(ASK);
  const summary = await sendCall(stopBody(`call-${Date.now()}-notctsum`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(403);
  expect(await summary.json()).toEqual({ ok: false, error: "not_confirmed", answer: "unknown" });
});

test("an unexpected consent value is lookup-failed", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "maybe", type: "string" } },
  });
  const stop = await sendCall(stopBody(`call-${Date.now()}-unexp1`), standIn.fetchImpl);
  expect(stop.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].text).not.toContain(ASK);
  const summary = await sendCall(stopBody(`call-${Date.now()}-unexpsum`, "summary"), standIn.fetchImpl);
  expect(summary.status).toBe(403);
});

test("a slow yes write still lands within its own limit", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn({ slowWriteMs: 3000 });
  const invited = await sendInvite(standIn, { name: "Sarah", email: HELPER });
  expect(invited.status).toBe(200);
  const token = tokenFromMail(standIn.mail[0].text);

  const confirm = await import("../lib/server/helper-email/confirm-handler");
  const gate = guardPaidRoute(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }),
    "helper_confirm" as "helper_email",
  );
  if (!gate.ok) throw new Error("gate");
  const yes = await confirm.handleHelperConfirmRequest(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(yes.status).toBe(200);
  expect(standIn.contacts.get(HELPER)?.properties.helper_consent?.value).toBe("yes");
});

test("real-looking names get invitations, web addresses arrive defanged", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const plain = await sendInvite(standIn, { name: "J.Smith", email: "jsmith@example.test" });
  expect(plain.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].text).toContain("Hello J.Smith,");
  expect(standIn.mail[0].html).toContain("Hello J.Smith,");

  for (const [name, email] of [
    ["www.example.com", "weblink1@example.test"],
    ["https://evil.test/x", "weblink2@example.test"],
  ]) {
    const res = await sendInvite(standIn, { name, email });
    expect(res.status).toBe(200);
  }
  expect(standIn.mail).toHaveLength(3);
  for (const sent of standIn.mail.slice(1)) {
    expect(sent.text).not.toContain("www.example.com");
    expect(sent.text).not.toContain("evil.test");
    expect(sent.text).not.toContain("https://");
    expect(sent.text).toContain("[web address removed]");
    expect(sent.html).not.toContain("www.example.com");
    expect(sent.html).not.toContain("evil.test");
    expect(sent.subject).not.toContain("http");
    expect(sent.subject).not.toContain("www.");
  }
});

test("an invitation works without the person's first name", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const invite = await import("../lib/server/helper-email/invite-handler");
  const body = { helper: { name: "Sarah", email: HELPER }, lang: "en" };
  const gate = guardPaidRoute(authedRequest("/api/helper-email/invite", body), "helper_invite" as "helper_email");
  if (!gate.ok) throw new Error("gate");
  const invited = await invite.handleHelperInviteRequest(
    authedRequest("/api/helper-email/invite", body),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(invited.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  expect(standIn.mail[0].subject).toBe("Someone you know would like you to be their call helper");
  expect(standIn.mail[0].text).toContain("someone you know");
  expect(standIn.mail[0].text).toContain("their phone calls");
  expect(standIn.mail[0].text).toContain("check on them");
  expect(standIn.mail[0].text).toContain(
    "If you don't know who this could be, please ignore this email. You won't get anything else from us.",
  );
});

test("an in-progress invitation is never reported as sent", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn({ conflictEmails: "in_progress" });
  const res = await sendInvite(standIn, { name: "Sarah", email: HELPER });
  expect(res.status).toBe(503);
  expect(res.body).toEqual({ ok: false, error: "send_failed" });
  expect(standIn.mail).toHaveLength(0);
});

test("realAsk is reviewed in fr and es", () => {
  expect(REVIEWED.fr["email.realAsk"]).toBe(true);
  expect(REVIEWED.es["email.realAsk"]).toBe(true);
});

test("the confirm link carries the token after #", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const invited = await sendInvite(standIn, { name: "Sarah", email: HELPER });
  expect(invited.status).toBe(200);
  const token = tokenFromMail(standIn.mail[0].text);
  expect(token.length).toBeGreaterThan(20);

  const confirm = await import("../lib/server/helper-email/confirm-handler");
  const gate = guardPaidRoute(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }),
    "helper_confirm" as "helper_email",
  );
  if (!gate.ok) throw new Error("gate");
  const yes = await confirm.handleHelperConfirmRequest(
    authedRequest("/api/helper-email/confirm", { token, action: "agree" }),
    gate.clientKey,
    { fetchImpl: standIn.fetchImpl, log: () => {} },
  );
  expect(yes.status).toBe(200);
  expect(standIn.contacts.get(HELPER)?.properties.helper_consent?.value).toBe("yes");
});

test("helper emails off with both fake keys: no mail, consent yes/no and status still work", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const first = await sendInvite(standIn, { name: "Sarah", email: HELPER });
  expect(first.status).toBe(200);
  const token = tokenFromMail(standIn.mail[0].text);
  const ticket = first.body.ticket;
  process.env.HELPER_EMAIL_ENABLED = "off";
  const invite = await sendInvite(standIn, { name: "Jordan", email: "jordan@example.test" });
  expect(invite.body).toEqual({ ok: false, error: "disabled" });
  for (const trigger of ["stop", "summary"] as const) {
    const result = await sendCall(stopBody(`call-${Date.now()}-${trigger}`, trigger), standIn.fetchImpl);
    expect(await result.json()).toEqual({ ok: false, error: "disabled" });
  }
  expect(standIn.mail).toHaveLength(1);
  const { handleHelperConfirmRequest } = await import("../lib/server/helper-email/confirm-handler");
  const { handleHelperStatusRequest } = await import("../lib/server/helper-email/status-handler");
  for (const action of ["agree", "stop"] as const) {
    const confirmed = await handleHelperConfirmRequest(authedRequest("/api/helper-email/confirm", { token, action }), "test", { fetchImpl: standIn.fetchImpl, log: () => {} });
    expect(confirmed.status).toBe(200);
    const status = await handleHelperStatusRequest(authedRequest("/api/helper-email/status", { ticket }), "test", { fetchImpl: standIn.fetchImpl, log: () => {} });
    expect(await status.json()).toEqual({ ok: true, status: action === "agree" ? "yes" : "no" });
  }
  expect(standIn.mail).toHaveLength(1);
  process.env.HELPER_EMAIL_ENABLED = "on";
  expect((await sendInvite(standIn, { name: "Jordan", email: "jordan@example.test" })).status).toBe(200);
  expect(standIn.mail).toHaveLength(2);
});

test("helper switch turned off during an invite lookup refuses to start sending", async () => {
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
  const standIn = makeStandIn();
  const fetchImpl = (async (input, init) => {
    const result = await standIn.fetchImpl(input, init);
    if (!String(input).endsWith("/emails")) process.env.HELPER_EMAIL_ENABLED = "off";
    return result;
  }) as typeof fetch;
  const invite = await sendInvite({ ...standIn, fetchImpl }, { name: "Sarah", email: HELPER });
  expect(invite.body).toEqual({ ok: false, error: "disabled" });
  expect(standIn.mail).toHaveLength(0);
});

test("helper switch turned off before STOP retry does not start the second send", async () => {
  let attempts = 0;
  const fetchImpl = (async (input) => {
    expect(String(input)).toContain("/emails");
    attempts++;
    process.env.HELPER_EMAIL_ENABLED = "off";
    return new Response(JSON.stringify({ name: "rate_limit_exceeded" }), { status: 429, headers: { "retry-after": "0" } });
  }) as typeof fetch;
  const result = await sendCall(stopBody(`call-${Date.now()}-offretry`), fetchImpl);
  expect(await result.json()).toEqual({ ok: false, error: "disabled" });
  expect(attempts).toBe(1);
});
