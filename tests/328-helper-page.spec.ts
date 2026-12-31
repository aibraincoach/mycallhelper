import { expect, test } from "@playwright/test";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { mintInviteToken, mintStatusTicket, resetConsentCacheForTests } from "../lib/server/helper-email/consent";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { handleHelperInviteRequest } from "../lib/server/helper-email/invite-handler";
import { handleHelperConfirmRequest } from "../lib/server/helper-email/confirm-handler";
import { handleHelperStatusRequest } from "../lib/server/helper-email/status-handler";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Issue 328 PR (2): status ticket, invite-first lookup, stop footer, expired links.
// Node-level, keyless, stand-in Resend only. No real email, no key is read.

const SECRET = "playwright-test-session-secret";
const SEND_KEY = "send-test-key";
const CONTACT_KEY = "contacts-test-key";
const HELPER = "sarah@example.test";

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

function inviteBody() {
  return {
    helper: { name: "Sarah", email: HELPER, firstName: "Sarah" },
    person: { firstName: "Margaret" },
  };
}

function makeStandIn(opts: { lookup?: "ok" | "fail"; contactFail?: boolean; propertyMissing?: boolean } = {}) {
  const contacts = new Map<string, Contact>();
  const mail: SentMail[] = [];
  const contactCalls: { method: string; url: string; authorization: string }[] = [];
  const idem = new Map<string, { body: string; id: string }>();
  const lookup = opts.lookup ?? "ok";
  const contactFail = opts.contactFail ?? false;

  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const authorization = headers.get("authorization") ?? "";
    if (url.startsWith("https://api.resend.com/emails")) {
      const raw = String(init?.body ?? "{}");
      const body = JSON.parse(raw) as { to?: string[]; subject?: string; text?: string; html?: string };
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
    if (url.startsWith("https://api.resend.com/contact-properties") && method === "GET") {
      if (lookup === "fail") return new Response(JSON.stringify({ message: "down" }), { status: 500 });
      return new Response(
        JSON.stringify({ data: opts.propertyMissing ? [] : [{ key: "helper_consent", type: "string", fallback_value: "" }], has_more: false }),
        { status: 200 },
      );
    }
    const contactMatch = url.match(/^https:\/\/api\.resend\.com\/contacts\/([^/?]+)$/);
    if (contactMatch) {
      const email = decodeURIComponent(contactMatch[1]).toLowerCase();
      if (method === "GET") {
        if (lookup === "fail" || contactFail) {
          return new Response(JSON.stringify({ message: "down" }), { status: 500 });
        }
        const found = contacts.get(email);
        if (!found) return new Response(JSON.stringify({ message: "not found" }), { status: 404 });
        return new Response(JSON.stringify({ object: "contact", ...found }), { status: 200 });
      }
      if (method === "PATCH" || method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          unsubscribed?: boolean;
          properties?: Record<string, string>;
        };
        const current = contacts.get(email) ?? { email, unsubscribed: false, properties: {} };
        if (body.properties?.helper_consent) {
          current.properties.helper_consent = { value: body.properties.helper_consent, type: "string" };
        }
        contacts.set(email, current);
        return new Response(JSON.stringify({ object: "contact", id: "c1" }), { status: 200 });
      }
    }
    if (url === "https://api.resend.com/contacts" && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { email?: string; properties?: Record<string, string> };
      const email = (body.email ?? "").toLowerCase();
      contacts.set(email, {
        email,
        unsubscribed: false,
        properties: body.properties?.helper_consent
          ? { helper_consent: { value: body.properties.helper_consent, type: "string" } }
          : {},
      });
      return new Response(JSON.stringify({ object: "contact", id: "c1" }), { status: 200 });
    }
    return new Response(JSON.stringify({ message: "unexpected" }), { status: 500 });
  }) as typeof fetch;

  return { fetchImpl, contacts, mail, contactCalls };
}

async function gateCall(
  route: "helper_email" | "helper_invite" | "helper_confirm" | "helper_status",
  path: string,
  body: object,
  fetchImpl: typeof fetch,
  log: (entry: Record<string, unknown>) => void = () => {},
) {
  const gate = guardPaidRoute(authedRequest(path, body), route);
  if (!gate.ok) throw new Error("gate");
  const req = authedRequest(path, body);
  if (route === "helper_invite") return handleHelperInviteRequest(req, gate.clientKey, { fetchImpl, log });
  if (route === "helper_confirm") return handleHelperConfirmRequest(req, gate.clientKey, { fetchImpl, log });
  if (route === "helper_status") return handleHelperStatusRequest(req, gate.clientKey, { fetchImpl, log });
  return handleHelperEmailRequest(req, gate.clientKey, { fetchImpl, log });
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
  process.env.RESEND_CONTACTS_API_KEY = CONTACT_KEY;
});

test.afterEach(() => {
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
  process.env.RESEND_API_KEY = "";
  process.env.RESEND_CONTACTS_API_KEY = "";
  resetConsentCacheForTests();
});

test("a complete property list without consent answers disabled quietly for invite and status", async () => {
  const standIn = makeStandIn({ propertyMissing: true });
  const invite = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
  expect(invite.status).toBe(200);
  expect(await invite.json()).toEqual({ ok: false, error: "disabled" });
  const status = await gateCall("helper_status", "/api/helper-email/status", { ticket: mintStatusTicket(HELPER) }, standIn.fetchImpl);
  expect(status.status).toBe(200);
  expect(await status.json()).toEqual({ ok: false, error: "disabled" });
  expect(standIn.mail).toHaveLength(0);
  expect(standIn.contactCalls.every((call) => call.url.includes("/contact-properties"))).toBe(true);
});

test("the invite answer carries a status ticket; the status route answers waiting", async () => {
  const standIn = makeStandIn();
  const res = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { ok: boolean; id?: string; ticket?: string };
  expect(body.ok).toBe(true);
  expect(typeof body.ticket).toBe("string");

  const status = await gateCall(
    "helper_status",
    "/api/helper-email/status",
    { ticket: body.ticket },
    standIn.fetchImpl,
  );
  expect(status.status).toBe(200);
  expect(await status.json()).toEqual({ ok: true, status: "waiting" });
});

test("the status follows the answer: yes after agree, no after stop, unknown when the lookup fails", async () => {
  const standIn = makeStandIn();
  const invite = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
  const ticket = ((await invite.json()) as { ticket: string }).ticket;

  const agreed = await gateCall(
    "helper_confirm",
    "/api/helper-email/confirm",
    { token: ticketFromInvite(standIn), action: "agree" },
    standIn.fetchImpl,
  );
  expect(agreed.status).toBe(200);
  const yes = await gateCall("helper_status", "/api/helper-email/status", { ticket }, standIn.fetchImpl);
  expect(await yes.json()).toEqual({ ok: true, status: "yes" });

  const stopped = await gateCall(
    "helper_confirm",
    "/api/helper-email/confirm",
    { token: ticketFromInvite(standIn), action: "stop" },
    standIn.fetchImpl,
  );
  expect(stopped.status).toBe(200);
  const no = await gateCall("helper_status", "/api/helper-email/status", { ticket }, standIn.fetchImpl);
  expect(await no.json()).toEqual({ ok: true, status: "no" });

  const failing = makeStandIn({ contactFail: true });
  const unknown = await gateCall("helper_status", "/api/helper-email/status", { ticket }, failing.fetchImpl);
  expect(unknown.status).toBe(200);
  expect(await unknown.json()).toEqual({ ok: true, status: "unknown" });
});

test("the same still-valid invitation can turn a no into yes", async () => {
  const standIn = makeStandIn();
  const response = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
  const ticket = ((await response.json()) as { ticket: string }).ticket;
  const token = ticketFromInvite(standIn);
  for (const action of ["stop", "agree"] as const) {
    const answer = await gateCall("helper_confirm", "/api/helper-email/confirm", { token, action }, standIn.fetchImpl);
    expect(answer.status).toBe(200);
    const status = await gateCall("helper_status", "/api/helper-email/status", { ticket }, standIn.fetchImpl);
    expect(await status.json()).toEqual({ ok: true, status: action === "stop" ? "no" : "yes" });
  }
  expect(standIn.mail).toHaveLength(1);
});

function ticketFromInvite(standIn: { mail: SentMail[] }): string {
  const link = standIn.mail[0].text.match(/https?:\/\/\S+/)?.[0] ?? "";
  return (link.split("#t=")[1] ?? "").split("&")[0] ?? "";
}

test("a status ticket is refused at /confirm and an invite token at /status", async () => {
  const standIn = makeStandIn();
  const invite = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
  const ticket = ((await invite.json()) as { ticket: string }).ticket;
  const linkToken = ticketFromInvite(standIn);

  const atConfirm = await gateCall(
    "helper_confirm",
    "/api/helper-email/confirm",
    { token: ticket, action: "stop" },
    standIn.fetchImpl,
  );
  expect(atConfirm.status).toBe(403);

  const atStatus = await gateCall(
    "helper_status",
    "/api/helper-email/status",
    { ticket: linkToken },
    standIn.fetchImpl,
  );
  expect(atStatus.status).toBe(401);

  const garbage = await gateCall("helper_status", "/api/helper-email/status", { ticket: "nope" }, standIn.fetchImpl);
  expect(garbage.status).toBe(401);
});

test("an invite for a helper who already said yes answers yes and sends nothing", async () => {
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "yes", type: "string" } },
  });
  const res = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { ok: boolean; answer?: string; ticket?: string };
  expect(body.answer).toBe("yes");
  expect(typeof body.ticket).toBe("string");
  expect(standIn.mail).toHaveLength(0);
});

test("an invite for a helper who said no answers no, sends nothing, and a second invite still says no", async () => {
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "no", type: "string" } },
  });
  for (let i = 0; i < 2; i += 1) {
    const res = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { answer?: string }).answer).toBe("no");
  }
  expect(standIn.mail).toHaveLength(0);
});

test("an invite the lookup cannot answer sends nothing and says to try again later", async () => {
  const standIn = makeStandIn({ lookup: "fail" });
  const res = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl);
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ ok: false, error: "confirm_unavailable" });
  expect(standIn.mail).toHaveLength(0);
});

test("a yes-consent STOP email ends with the Stop these emails link", async () => {
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "yes", type: "string" } },
  });
  const res = await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-stopf`), standIn.fetchImpl);
  expect(res.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  const text = standIn.mail[0].text;
  expect(text).not.toContain("This email has no links");
  expect(standIn.mail[0].html).not.toContain("This email has no links");
  expect(text.endsWith(`Stop these emails\n${stopLinkFromMail(text)}`)).toBe(true);
  const link = stopLinkFromMail(text);
  expect(link).toContain("/helper/confirm#t=");
  expect(link).toContain("a=stop");
  expect(standIn.mail[0].html).toContain("text-decoration:underline");
  expect(standIn.mail[0].html).toContain("Stop these emails");
});

test("only a known-on switch adds the Stop link to a STOP with a failed lookup", async () => {
  const unknown = makeStandIn({ lookup: "fail" });
  expect((await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-unknown`), unknown.fetchImpl)).status).toBe(200);
  expect(unknown.mail[0].text).not.toContain("Stop these emails");
  expect(unknown.mail[0].text).toContain("This email has no links");
  resetConsentCacheForTests();
  const known = makeStandIn({ contactFail: true });
  expect((await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-known`), known.fetchImpl)).status).toBe(200);
  expect(known.mail[0].text).toContain("Stop these emails");
  expect(known.mail[0].text).not.toContain("This email has no links");
});

for (const [trigger, name, expected] of [["stop", "rate_limit_exceeded", 2], ["stop", "daily_quota_exceeded", 1], ["summary", "rate_limit_exceeded", 1]] as const) {
  test(`Resend ${name}: ${trigger} makes ${expected} send attempt(s)`, async () => {
    const standIn = makeStandIn();
    standIn.contacts.set(HELPER, { email: HELPER, unsubscribed: false, properties: { helper_consent: { type: "string", value: "yes" } } });
    let attempts = 0;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/emails") && ++attempts === 1) {
        return new Response(JSON.stringify({ name }), { status: 429, headers: { "retry-after": "0" } });
      }
      return standIn.fetchImpl(input, init);
    }) as typeof fetch;
    const res = await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-retry`, trigger), fetchImpl);
    expect(attempts).toBe(expected);
    expect(res.status).toBe(expected === 2 ? 200 : 503);
    expect(standIn.mail).toHaveLength(expected === 2 ? 1 : 0);
  });
}

test("STOP waits at most one second and never retries a second rate-limit response", async () => {
  delete process.env.RESEND_CONTACTS_API_KEY;
  const attempts: number[] = [];
  const fetchImpl = (async () => {
    attempts.push(Date.now());
    return new Response(JSON.stringify({ name: "rate_limit_exceeded" }), { status: 429, headers: { "retry-after": "10" } });
  }) as typeof fetch;
  const res = await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-again`), fetchImpl);
  expect(res.status).toBe(503);
  expect(attempts).toHaveLength(2);
  expect(attempts[1] - attempts[0]).toBeGreaterThanOrEqual(900);
  expect(attempts[1] - attempts[0]).toBeLessThan(2_000);
});

for (const enabled of [false, true]) {
  test(`a first STOP send can finish after eleven seconds with consent switch ${enabled ? "on" : "off"}`, async () => {
    if (!enabled) delete process.env.RESEND_CONTACTS_API_KEY;
    const standIn = makeStandIn();
    standIn.contacts.set(HELPER, { email: HELPER, unsubscribed: false, properties: { helper_consent: { type: "string", value: "yes" } } });
    let sendSignal: AbortSignal | null | undefined;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/emails")) {
        sendSignal = init?.signal;
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 11_000);
          sendSignal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(sendSignal?.reason);
          }, { once: true });
        });
      }
      return standIn.fetchImpl(input, init);
    }) as typeof fetch;
    const response = await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-slowfirst`), fetchImpl);
    expect(response.status).toBe(200);
    expect(sendSignal).toBeUndefined();
    expect(standIn.mail).toHaveLength(1);
  });
}

test("a waiting helper's 31-day-old status ticket still reads the answer without an invitation", async () => {
  const standIn = makeStandIn();
  const ticket = mintStatusTicket(HELPER, Date.now() - 31 * 24 * 60 * 60 * 1000, SECRET);
  const response = await gateCall("helper_status", "/api/helper-email/status", { ticket }, standIn.fetchImpl);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, status: "waiting" });
  expect(standIn.mail).toHaveLength(0);
});

function stopLinkFromMail(text: string): string {
  const lines = text.split("\n");
  const at = lines.lastIndexOf("Stop these emails");
  return (lines[at + 1] ?? "").trim();
}

test("an unanswered STOP still carries one stop link, in the ask block only", async () => {
  const standIn = makeStandIn();
  const res = await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-askonce`), standIn.fetchImpl);
  expect(res.status).toBe(200);
  expect(standIn.mail).toHaveLength(1);
  const matches = standIn.mail[0].text.match(/Stop these emails/g) ?? [];
  expect(matches).toHaveLength(1);
});

test("an expired link still stops but no longer agrees", async () => {
  const standIn = makeStandIn();
  const old = mintInviteToken(
    { email: HELPER, helperName: "Sarah", personFirstName: "Margaret" },
    Date.now() - 31 * 24 * 60 * 60 * 1000,
    SECRET,
  );
  const agree = await gateCall(
    "helper_confirm",
    "/api/helper-email/confirm",
    { token: old, action: "agree" },
    standIn.fetchImpl,
  );
  expect(agree.status).toBe(410);

  const stop = await gateCall(
    "helper_confirm",
    "/api/helper-email/confirm",
    { token: old, action: "stop" },
    standIn.fetchImpl,
  );
  expect(stop.status).toBe(200);
  expect(standIn.contacts.get(HELPER)?.properties.helper_consent?.value).toBe("no");
});

test("a GET at the confirm and status handlers records nothing", async () => {
  const standIn = makeStandIn();
  const calls = standIn.contactCalls.length;
  const get = new Request(`${MCH_TEST_BASE}/api/helper-email/confirm`, { method: "GET" });
  const confirmRes = await handleHelperConfirmRequest(get, "test", { fetchImpl: standIn.fetchImpl, log: () => {} });
  expect(confirmRes.status).toBe(405);
  const statusRes = await handleHelperStatusRequest(get, "test", { fetchImpl: standIn.fetchImpl, log: () => {} });
  expect(statusRes.status).toBe(405);
  expect(standIn.contactCalls).toHaveLength(calls);
  expect(standIn.contacts.size).toBe(0);
});

test("a refused STOP for a no carries the answer", async () => {
  const standIn = makeStandIn();
  standIn.contacts.set(HELPER, {
    email: HELPER,
    unsubscribed: false,
    properties: { helper_consent: { value: "no", type: "string" } },
  });
  const res = await gateCall("helper_email", "/api/helper-email", stopBody(`call-${Date.now()}-refno`), standIn.fetchImpl);
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ ok: false, error: "not_confirmed", answer: "no" });
  expect(standIn.mail).toHaveLength(0);
});

test("a refused summary carries waiting for unanswered and unknown for can't-tell", async () => {
  const standIn = makeStandIn();
  const waiting = await gateCall(
    "helper_email",
    "/api/helper-email",
    stopBody(`call-${Date.now()}-refwait`, "summary"),
    standIn.fetchImpl,
  );
  expect(waiting.status).toBe(403);
  expect(await waiting.json()).toEqual({ ok: false, error: "not_confirmed", answer: "waiting" });

  const failing = makeStandIn({ contactFail: true });
  const unknown = await gateCall(
    "helper_email",
    "/api/helper-email",
    stopBody(`call-${Date.now()}-refunknown`, "summary"),
    failing.fetchImpl,
  );
  expect(unknown.status).toBe(403);
  expect(await unknown.json()).toEqual({ ok: false, error: "not_confirmed", answer: "unknown" });
});

test("the status hourly ceiling holds a check a minute for everyone together", async () => {
  const { PAID_ROUTE_HOURLY_CEILING } = await import("../lib/server/deploy-gate/paid-route-guard");
  expect(PAID_ROUTE_HOURLY_CEILING.helper_status).toBe(600);
});

test("status logs hold no address and no ticket", async () => {
  const standIn = makeStandIn();
  const seen: Record<string, unknown>[] = [];
  const invite = await gateCall("helper_invite", "/api/helper-email/invite", inviteBody(), standIn.fetchImpl, (e) =>
    seen.push(e),
  );
  const ticket = ((await invite.json()) as { ticket: string }).ticket;
  await gateCall("helper_status", "/api/helper-email/status", { ticket }, standIn.fetchImpl, (e) => seen.push(e));
  for (const entry of seen) {
    expect(JSON.stringify(entry)).not.toContain(HELPER);
    expect(JSON.stringify(entry)).not.toContain(ticket);
  }
});
