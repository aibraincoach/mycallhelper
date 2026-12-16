import type { CallReason, Verdict } from "@/lib/db";
import { composeHelperEmail } from "./compose";
import { helperEmailFromAddress, isHelperEmailEnabled } from "./enabled";
import { sendViaResend } from "./send";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/route-handler.ts is server-only.");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type HelperEmailRequestBody = {
  callId: string;
  trigger: "stop" | "summary";
  demo?: boolean;
  helper: { name: string; email: string };
  call: { startTime: string; verdict: Verdict; reasons: CallReason[] };
};

type CallSendCounts = { stop: number; summary: number };

const perCallCounts = new Map<string, CallSendCounts>();

export function resetHelperEmailCapsForTests(): void {
  perCallCounts.clear();
}

function json(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function validateBody(raw: unknown): HelperEmailRequestBody | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const trigger = o.trigger;
  if (trigger !== "stop" && trigger !== "summary") return null;
  if (typeof o.callId !== "string" || !o.callId.trim()) return null;
  const helper = o.helper;
  if (!helper || typeof helper !== "object") return null;
  const h = helper as Record<string, unknown>;
  if (typeof h.name !== "string" || typeof h.email !== "string") return null;
  if (!EMAIL_RE.test(h.email.trim())) return null;
  const call = o.call;
  if (!call || typeof call !== "object") return null;
  const c = call as Record<string, unknown>;
  if (typeof c.startTime !== "string") return null;
  const verdict = c.verdict;
  if (verdict !== "ok" && verdict !== "careful" && verdict !== "stop") return null;
  if (!Array.isArray(c.reasons)) return null;
  for (const r of c.reasons) {
    if (!r || typeof r !== "object") return null;
    const rr = r as Record<string, unknown>;
    if (typeof rr.quote !== "string" || typeof rr.why !== "string") return null;
  }
  return {
    callId: o.callId.trim(),
    trigger,
    demo: o.demo === true,
    helper: { name: h.name.trim(), email: h.email.trim() },
    call: {
      startTime: c.startTime,
      verdict,
      reasons: c.reasons as CallReason[],
    },
  };
}

function withinPerCallCap(callId: string, trigger: "stop" | "summary"): boolean {
  const counts = perCallCounts.get(callId) ?? { stop: 0, summary: 0 };
  if (trigger === "stop" && counts.stop >= 1) return false;
  if (trigger === "summary" && counts.summary >= 2) return false;
  if (counts.stop + counts.summary >= 3) return false;
  return true;
}

function recordSend(callId: string, trigger: "stop" | "summary"): void {
  const counts = perCallCounts.get(callId) ?? { stop: 0, summary: 0 };
  if (trigger === "stop") counts.stop += 1;
  else counts.summary += 1;
  perCallCounts.set(callId, counts);
}

export type HelperEmailRouteDeps = {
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

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }

  const body = validateBody(raw);
  if (!body) return json(400, { ok: false, error: "invalid_body" });
  if (body.demo) {
    log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "demo_blocked" });
    return json(403, { ok: false, error: "demo_blocked" });
  }
  if (!withinPerCallCap(body.callId, body.trigger)) {
    log({ t: new Date().toISOString(), route: "helper_email", trigger: body.trigger, callId: body.callId, clientKey, status: "cap_exceeded" });
    return json(429, { ok: false, error: "cap_exceeded" });
  }

  const { subject, text } = composeHelperEmail({
    helperName: body.helper.name,
    startTime: body.call.startTime,
    verdict: body.call.verdict,
    reasons: body.call.reasons,
  });

  const result = await sendViaResend(
    {
      from: helperEmailFromAddress(),
      to: body.helper.email,
      subject,
      text,
    },
    deps,
  );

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
    return json(503, { ok: false, error: "send_failed" });
  }

  recordSend(body.callId, body.trigger);
  return json(200, { ok: true, id: result.id });
}