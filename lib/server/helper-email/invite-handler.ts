import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { takeProviderCall, breakerResponse } from "@/lib/server/deploy-gate/paid-route-guard";
import { HELPER_EMAIL_LIMITS, NAME_CONTROL_CHARS } from "@/lib/helper-email/limits";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";
import { helperEmailFromAddress, isHelperEmailEnabled } from "./enabled";
import { composeHelperInvite } from "./invite-compose";
import { helperConfirmUrl, isHelperConsentSwitchOn, mintInviteToken } from "./consent";
import { sendViaResend } from "./send";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/invite-handler.ts is server-only.");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HELPER_INVITE_MAX_BODY_BYTES = 8_192;

export type HelperInviteDeps = {
  fetchImpl?: typeof fetch;
  apiKey?: string;
  contactsKey?: string;
  log?: (entry: Record<string, unknown>) => void;
};

function json(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function handleHelperInviteRequest(
  request: Request,
  clientKey: string,
  deps: HelperInviteDeps = {},
): Promise<Response> {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  if (!isHelperEmailEnabled()) {
    log({ t: new Date().toISOString(), route: "helper_invite", clientKey, status: "disabled" });
    return json(503, { ok: false, error: "disabled" });
  }

  const switchOn = await isHelperConsentSwitchOn({ fetchImpl: deps.fetchImpl, contactsKey: deps.contactsKey });
  if (!switchOn) {
    log({ t: new Date().toISOString(), route: "helper_invite", clientKey, status: "switch_off" });
    return json(503, { ok: false, error: "disabled" });
  }

  const read = await readJsonBody(request, HELPER_INVITE_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.status === 413 ? json(413, { ok: false, error: "too_long" }) : json(400, { ok: false, error: "invalid_json" });
  }
  const raw = read.value;
  if (!raw || typeof raw !== "object") return json(400, { ok: false, error: "invalid_body" });
  const o = raw as Record<string, unknown>;
  const helper = o.helper && typeof o.helper === "object" ? (o.helper as Record<string, unknown>) : null;
  const person = o.person && typeof o.person === "object" ? (o.person as Record<string, unknown>) : null;
  const helperName = typeof helper?.name === "string" ? helper.name.trim() : "";
  const email = typeof helper?.email === "string" ? helper.email.trim() : "";
  const personFirstName = sanitizePersonFirstName(person?.firstName);
  if (
    !helperName ||
    [...helperName].length > HELPER_EMAIL_LIMITS.nameChars ||
    new RegExp(NAME_CONTROL_CHARS.source).test(helperName) ||
    !email ||
    email.length > HELPER_EMAIL_LIMITS.emailChars ||
    !EMAIL_RE.test(email) ||
    !personFirstName
  ) {
    return json(400, { ok: false, error: "invalid_body" });
  }

  if (!takeProviderCall("helper_invite")) return breakerResponse();

  const token = mintInviteToken({ email, helperName, personFirstName });
  const confirmUrl = helperConfirmUrl(request, token);
  const mail = composeHelperInvite({ helperName, personFirstName, confirmUrl });
  const result = await sendViaResend(
    {
      from: helperEmailFromAddress(),
      to: email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    },
    { fetchImpl: deps.fetchImpl, apiKey: deps.apiKey },
  );

  log({
    t: new Date().toISOString(),
    route: "helper_invite",
    clientKey,
    resendStatus: result.ok ? "ok" : result.error,
  });

  if (!result.ok) return json(503, { ok: false, error: "send_failed" });
  return json(200, { ok: true, id: result.id });
}
