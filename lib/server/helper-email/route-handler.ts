import type { AdmissionContext } from "@/lib/server/deploy-gate/admission-context";
import { breakerResponse, takeHelperEmailProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { createHash, createHmac } from "node:crypto";
import { getSessionSecret } from "@/lib/server/deploy-gate/session-token";
import type { CallReason, Verdict } from "@/lib/db";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { checkSlidingWindow, pruneWindows, type RateLimitWindow } from "@/lib/server/deploy-gate/rate-limit";
import { composeHelperEmail, validTimeZone } from "./compose";
import { emailLang, isLang, messages, type Lang } from "@/lib/i18n";
import { helperEmailFromAddress, isHelperEmailEnabled } from "./enabled";
import { sendViaResend } from "./send";
import {
  CONSENT_LOOKUP_TIMEOUT_MS,
  type ConsentAnswer,
  consentSwitchState,
  helperConfirmUrl,
  mintInviteToken,
  readHelperConsent,
} from "./consent";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/route-handler.ts is server-only.");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Request body cap in bytes (#82). */
export const HELPER_EMAIL_MAX_BODY_BYTES = 8_192;

/** Field bounds (#82). */
export { HELPER_EMAIL_LIMITS } from "@/lib/helper-email/limits";
import { HELPER_EMAIL_LIMITS, NAME_CONTROL_CHARS } from "@/lib/helper-email/limits";

/** The app's own call ids: `call-<ms timestamp>-<random base36>` (ListeningScreen). */
const CALL_ID_RE = /^call-\d{10,16}-[a-z0-9]{1,12}$/;


export type HelperEmailRequestBody = {
  callId: string;
  trigger: "stop" | "summary";
  demo?: boolean;
  helper: { name: string; email: string };
  call: { startTime: string; verdict: Verdict; reasons: CallReason[]; title?: string };
  /** Slice 53 (issue 171): the person's own first name as typed; the email keeps it only when it is a plain name. */
  person?: { firstName?: string };
  /** The person's IANA time zone; UTC when missing or unknown (#74). */
  timeZone: string;
  utcOffsetMinutes?: number;
  /**
   * Slice 49 (issue 14): the call's language. The email is written in it once its email.*
   * strings are reviewed (emailLang); until then, and when missing or unknown, in English.
   */
  lang: Lang;
};

type CallSendCounts = { stop: number; summary: number };
/** Issue 204: when each trigger's email went, and to whom (as recipientKey), per call. */
type CallSent = { stop?: { at: string; recipient: string }; summary?: { at: string; recipient: string } };

const perCallCounts = new Map<string, CallSendCounts & { at: number; sent?: CallSent }>();
const perRecipient = new Map<string, RateLimitWindow>();

export function resetHelperEmailCapsForTests(): void {
  perCallCounts.clear();
  perRecipient.clear();
}

function callMailKey(callId: string, trigger: HelperEmailRequestBody["trigger"], address: string): string {
  // Keep SESSION_SECRET stable across deployments during Resend's 24-hour
  // idempotency window. A corrected recipient has its own provider key.
  const digest = createHmac("sha256", getSessionSecret())
    .update(JSON.stringify(["mch-call-mail-v1", callId, trigger, address.trim().toLowerCase()]))
    .digest("hex");
  return `mch-call-mail-v1/${digest}`;
}

/** The recipient is held only as a hash of the lower-cased address (packet §6). */
function recipientKey(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 24);
}

function json(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function validateBody(raw: unknown, now: number): HelperEmailRequestBody | null {
  const L = HELPER_EMAIL_LIMITS;
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const trigger = o.trigger;
  if (trigger !== "stop" && trigger !== "summary") return null;
  if (typeof o.callId !== "string" || !CALL_ID_RE.test(o.callId.trim())) return null;
  const helper = o.helper;
  if (!helper || typeof helper !== "object") return null;
  const h = helper as Record<string, unknown>;
  if (typeof h.name !== "string" || typeof h.email !== "string") return null;
  // Issue 233 (R3): count characters (code points), so an 80-emoji name is 80 characters, not 160.
  if ([...h.name.trim()].length > L.nameChars || new RegExp(NAME_CONTROL_CHARS.source).test(h.name)) return null;
  if (h.email.trim().length > L.emailChars || !EMAIL_RE.test(h.email.trim())) return null;
  const call = o.call;
  if (!call || typeof call !== "object") return null;
  const c = call as Record<string, unknown>;
  if (typeof c.startTime !== "string") return null;
  const started = Date.parse(c.startTime);
  // Any age is fine (the caller sets startTime, so an age rule stops nobody); it must parse and not be in the future.
  if (!Number.isFinite(started) || started > now + L.clockSkewMs) return null;
  const verdict = c.verdict;
  if (verdict !== "ok" && verdict !== "careful" && verdict !== "stop") return null;
  if (!Array.isArray(c.reasons) || c.reasons.length > L.reasons) return null;
  for (const r of c.reasons) {
    if (!r || typeof r !== "object") return null;
    const rr = r as Record<string, unknown>;
    if (typeof rr.quote !== "string" || typeof rr.why !== "string") return null;
    if (rr.quote.length > L.quoteChars || rr.why.length > L.whyChars) return null;
  }
  // Slice 53 (issue 171): both optional. A title over its bound is refused like any field;
  // a first name that isn't a plain name is dropped silently by the composer.
  if (c.title !== undefined && (typeof c.title !== "string" || c.title.length > L.titleChars)) return null;
  const person = o.person && typeof o.person === "object" ? (o.person as Record<string, unknown>) : null;
  const firstName =
    typeof person?.firstName === "string" && person.firstName.length <= L.personNameChars ? person.firstName : undefined;
  return {
    callId: o.callId.trim(),
    trigger,
    demo: o.demo === true,
    helper: { name: h.name.trim(), email: h.email.trim() },
    call: {
      startTime: c.startTime,
      verdict,
      reasons: c.reasons as CallReason[],
      ...(typeof c.title === "string" ? { title: c.title } : {}),
    },
    ...(firstName !== undefined ? { person: { firstName } } : {}),
    timeZone: validTimeZone(o.timeZone) ? o.timeZone : "UTC",
    ...(validTimeZone(o.timeZone) && typeof o.utcOffsetMinutes === "number"
      ? { utcOffsetMinutes: o.utcOffsetMinutes } : {}),
    lang: isLang(o.lang) ? o.lang : "en",
  };
}

/**
 * Take a per-call send slot BEFORE sending (#82), so parallel requests cannot
 * both pass. Returns false when the call's cap is used up. Issue 204: one summary
 * email per call, like the stop alert, so a double press can't send it twice (a
 * failed send gives its slot back, so "Try again" still works).
 */
function takeCallSlot(callId: string, trigger: "stop" | "summary", now: number): boolean {
  for (const [id, c] of perCallCounts) if (now - c.at > HELPER_EMAIL_LIMITS.callSlotEvictMs) perCallCounts.delete(id);
  const counts = perCallCounts.get(callId) ?? { stop: 0, summary: 0, at: now };
  if (trigger === "stop" && counts.stop >= 1) return false;
  if (trigger === "summary" && counts.summary >= 1) return false;
  if (counts.stop + counts.summary >= 3) return false;
  if (trigger === "stop") counts.stop += 1;
  else counts.summary += 1;
  perCallCounts.set(callId, counts);
  return true;
}

/** Give the slot back when the send failed, so a retry can go out. */
function releaseCallSlot(callId: string, trigger: "stop" | "summary"): void {
  const counts = perCallCounts.get(callId);
  if (!counts) return;
  if (trigger === "stop") counts.stop = Math.max(0, counts.stop - 1);
  else counts.summary = Math.max(0, counts.summary - 1);
}

/** At most 3 emails per recipient per 24 hours, slot taken before the send. */
function takeRecipientSlot(key: string, now: number): boolean {
  const cfg = HELPER_EMAIL_LIMITS.perRecipient;
  pruneWindows(perRecipient, cfg.windowMs, now);
  const result = checkSlidingWindow(perRecipient.get(key) ?? { timestamps: [] }, cfg, now);
  perRecipient.set(key, result.state);
  return result.allowed;
}

function releaseRecipientSlot(key: string, now: number): void {
  const w = perRecipient.get(key);
  if (!w) return;
  const i = w.timestamps.lastIndexOf(now);
  if (i >= 0) w.timestamps.splice(i, 1);
}

export type HelperEmailRouteDeps = {
  admission?: AdmissionContext;
  fetchImpl?: typeof fetch;
  apiKey?: string;
  log?: (entry: Record<string, unknown>) => void;
};

export async function handleHelperEmailRequest(
  request: Request,
  clientKey: string,
  deps: HelperEmailRouteDeps = {},
): Promise<Response> {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  if (!isHelperEmailEnabled()) {
    log({ t: new Date().toISOString(), route: "helper_email", clientKey, status: "disabled" });
    return json(503, { ok: false, error: "disabled" });
  }

  // #82: the byte cap holds whether or not Content-Length is sent.
  const read = await readJsonBody(request, HELPER_EMAIL_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.status === 413 ? json(413, { ok: false, error: "too_long" }) : json(400, { ok: false, error: "invalid_json" });
  }

  const now = Date.now();
  const body = validateBody(read.value, now);
  if (!body) return json(400, { ok: false, error: "invalid_body" });
  if (body.demo) {
    log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "demo_blocked" });
    return json(403, { ok: false, error: "demo_blocked" });
  }

  // Issue 328: with the contact key set and helper_consent present, a no never
  // sends, a summary waits for a yes, and an unanswered STOP still goes once.
  // A failed lookup is not a no: STOP still goes, the summary waits. A failed
  // property list is "can't tell", not "off": same treatment, plain STOP.
  // Without the contact key, or until the property exists, send exactly as today.
  // Both lookups together get 2 seconds; this lookup stays ahead of the
  // per-call slot: nothing may await between the in-progress check and
  // takeCallSlot, or two requests at once both pass.
  let consentAsk: { yesUrl: string; stopUrl: string } | undefined;
  let consentStopUrl: string | undefined;
  // The first send is allowed to finish even after the phone's deadline.
  // Only starting a second attempt is bounded by the remaining time.
  const stopDeadline = Date.now() + 9_000;
  const gateSignal = AbortSignal.timeout(CONSENT_LOOKUP_TIMEOUT_MS);
  const switchState = await consentSwitchState({ fetchImpl: deps.fetchImpl, signal: gateSignal });
  let consent: ConsentAnswer | "off";
  if (switchState === "on") {
    consent = await readHelperConsent(body.helper.email, { fetchImpl: deps.fetchImpl, signal: gateSignal });
  } else {
    consent = switchState === "unknown" ? "lookup_failed" : "off";
  }
  if (consent !== "off") {
    // Round 2.6: the 403 carries which answer refused the send, so the phone
    // can show the right sentence: no, waiting (an unanswered summary), or
    // unknown (the lookup failed).
    if (consent === "no" || (body.trigger === "summary" && consent !== "yes")) {
      const answer = consent === "no" ? "no" : consent === "unanswered" ? "waiting" : "unknown";
      log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "not_confirmed" });
      return json(403, { ok: false, error: "not_confirmed", answer });
    }
    if (body.trigger === "stop" && consent === "unanswered") {
      const personFirstName = sanitizePersonFirstName(body.person?.firstName) ?? "";
      const token = mintInviteToken({
        email: body.helper.email,
        helperName: body.helper.name,
        personFirstName,
      });
      consentAsk = {
        yesUrl: helperConfirmUrl(request, token, "agree"),
        stopUrl: helperConfirmUrl(request, token, "stop"),
      };
    } else if (switchState === "on") {
      // Every other send while the switch is on (a yes helper, or a lookup
      // that failed) ends with the muted stop link instead: the ask block
      // above already carries its own.
      const personFirstName = sanitizePersonFirstName(body.person?.firstName) ?? "";
      const token = mintInviteToken({
        email: body.helper.email,
        helperName: body.helper.name,
        personFirstName,
      });
      consentStopUrl = helperConfirmUrl(request, token, "stop");
    }
  }

  // A request that began while enabled may finish its lookup after switch-off.
  if (!isHelperEmailEnabled()) return json(503, { ok: false, error: "disabled" });
  const recipient = recipientKey(body.helper.email);
  // Issue 204: this call's email already went to this helper (a retry after the device lost
  // its record of it). Nothing is sent; the answer says when it went, so the screen shows that.
  // "Already sent" only after the provider accepted it (sent is recorded after a success, never
  // for a send still running or one that failed).
  const callCounts = perCallCounts.get(body.callId);
  const earlier = callCounts?.sent?.[body.trigger];
  if (earlier && earlier.recipient === recipient) {
    log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "already_sent" });
    return json(200, { ok: true, alreadySent: true, sentAt: earlier.at });
  }
  // A send for this call is still running: say so, never "sent". (A failed send gave its slot back.)
  if (!earlier && callCounts && callCounts[body.trigger] >= 1) {
    log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "in_progress" });
    return json(409, { ok: false, error: "in_progress" });
  }
  const idempotencyKey = callMailKey(body.callId, body.trigger, body.helper.email);
  if (!takeCallSlot(body.callId, body.trigger, now)) {
    log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "cap_exceeded" });
    return json(429, { ok: false, error: "cap_exceeded" });
  }
  if (!takeRecipientSlot(recipient, now)) {
    releaseCallSlot(body.callId, body.trigger);
    log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "recipient_cap_exceeded" });
    return json(429, { ok: false, error: "cap_exceeded" });
  }

  if (!takeHelperEmailProviderCall(body.trigger, now)) {
    releaseRecipientSlot(recipient, now);
    releaseCallSlot(body.callId, body.trigger);
    return breakerResponse();
  }

  const admission=deps.admission;
  if (admission && admission.mode !== "off" && body.trigger !== "stop") {
    if (await admission.admit() !== "granted" || await admission.reserve("resend","helper_email","resend",1n) !== "granted") {
      releaseRecipientSlot(recipient,now);
      releaseCallSlot(body.callId,body.trigger);
      return breakerResponse();
    }
  }

  const { subject, text, html } = composeHelperEmail({
    trigger: body.trigger,
    startTime: body.call.startTime,
    verdict: body.call.verdict,
    reasons: body.call.reasons,
    timeZone: body.timeZone,
    utcOffsetMinutes: body.utcOffsetMinutes,
    personFirstName: body.person?.firstName,
    summaryTitle: body.call.title,
    consentAsk,
    consentStopUrl,
  }, messages(emailLang(body.lang)));

  const sendInput = {
    from: helperEmailFromAddress(),
    to: body.helper.email,
    subject,
    text,
    html,
    idempotencyKey,
  };
  let result = await sendViaResend(sendInput, deps);
  if (body.trigger === "stop" && admission?.mode !== "off") void admission?.reserve("resend","helper_email","resend",1n,true);
  if (body.trigger === "stop" && !result.ok && result.retryAfterMs !== undefined &&
      Date.now() + result.retryAfterMs < stopDeadline) {
    const retryAfterMs = result.retryAfterMs;
    await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
    if (Date.now() < stopDeadline) {
      if (isHelperEmailEnabled()) {
        result = await sendViaResend(sendInput, deps);
        if (admission?.mode !== "off") void admission?.reserve("resend_retry","helper_email","resend",1n,true);
      } else result = { ok:false,error:"disabled" };
    }
  }

  log({
    t: new Date().toISOString(),
    route: "helper_email",
    trigger: body.trigger,
    callId: body.callId,
    clientKey,
    resendStatus: result.ok ? "ok" : result.error,
    resendHttp: result.ok ? 200 : "status" in result ? result.status ?? null : null,
  });

  if (!result.ok) {
    releaseCallSlot(body.callId, body.trigger);
    releaseRecipientSlot(recipient, now);
    if (result.conflict === "in_progress") return json(409, { ok: false, error: "in_progress" });
    return json(503, { ok: false, error: result.error === "disabled" ? "disabled" : "send_failed" });
  }

  const counts = perCallCounts.get(body.callId);
  if (counts) counts.sent = { ...counts.sent, [body.trigger]: { at: new Date().toISOString(), recipient } };
  return json(200, { ok: true, id: result.id });
}
