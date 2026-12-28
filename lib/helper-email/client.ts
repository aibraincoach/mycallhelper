import type { CallReason, Verdict } from "@/lib/db";
import { sessionFetch } from "@/lib/session/client";

export const HELPER_EMAIL_ROUTE = "/api/helper-email";

export type HelperEmailPayload = {
  callId: string;
  trigger: "stop" | "summary";
  demo?: boolean;
  helper: { name: string; email: string };
  call: { startTime: string; verdict: Verdict; reasons: CallReason[]; title?: string };
  /** Slice 53 (issue 171): the person's own first name, when they gave one on Welcome. */
  person?: { firstName: string };
  /** The browser's IANA time zone, so the email shows the person's own time (#74). */
  timeZone?: string;
  /** Issue 538: the call time as this device wrote it, so the email matches the person's own clock. */
  when?: string;
  /** Slice 49 (issue 14): the call's language, so the email is written in it. */
  lang?: "en" | "fr" | "es";
};

/**
 * Issue 204: alreadySent means the server sent this call's email earlier (sentAt says when) and
 * sent nothing now. The client treats it as sent.
 */
export type HelperEmailApiResult =
  | { ok: true; id?: string; alreadySent?: boolean; sentAt?: string }
  | { ok: false; error: string; answer?: unknown };

/** Issue 383: a send that never answers is a failed send; the STOP line leaves "Emailing…". */
export const HELPER_EMAIL_TIMEOUT_MS = 10_000;

export async function postHelperEmail(body: HelperEmailPayload): Promise<HelperEmailApiResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HELPER_EMAIL_TIMEOUT_MS);
  try {
    const response = await sessionFetch(HELPER_EMAIL_ROUTE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const parsed = (await response.json()) as HelperEmailApiResult;
    if (!response.ok || !parsed.ok) {
      if ("ok" in parsed && !parsed.ok) return { ok: false, error: parsed.error, answer: parsed.answer };
      return { ok: false, error: "request_failed" };
    }
    return parsed;
  } catch {
    return { ok: false, error: "network" };
  } finally {
    clearTimeout(timer);
  }
}
