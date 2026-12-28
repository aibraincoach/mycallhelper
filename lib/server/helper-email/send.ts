const RESEND_URL = "https://api.resend.com/emails";

export type ResendSendInput = {
  from: string;
  to: string;
  subject: string;
  text: string;
  /** Slice 53 (issue 171): the same words as `text`, as a plain single-column HTML body. */
  html?: string;
  /** Alarm mail and the #328 helper invitation. Call emails leave this unset. */
  idempotencyKey?: string;
  /** Alarm mail only. Helper email sends can finish after the phone times out. */
  signal?: AbortSignal;
};

export type ResendSendResult =
  | { ok: true; id: string }
  | { ok: false; error: string; status?: number; conflict?: "different_payload" | "in_progress"; retryAfterMs?: number };

export async function sendViaResend(
  input: ResendSendInput,
  deps: { fetchImpl?: typeof fetch; apiKey?: string } = {},
): Promise<ResendSendResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const apiKey = deps.apiKey ?? process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: "missing_api_key" };
  try {
    const response = await fetchImpl(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
      },
      ...(input.signal ? { signal: input.signal } : {}),
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; name?: string };
    if (!response.ok) {
      // The provider's own text is never copied into the result, only this mapping.
      if (response.status === 429 && body.name === "rate_limit_exceeded") {
        // Resend documents retry-after in seconds. Daily/monthly quota errors
        // do not have this name and never get a retry.
        const header = response.headers.get("retry-after");
        const seconds = header === null ? 1 : Number(header);
        const retryAfterMs = Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds * 1_000, 1_000) : 1_000;
        return { ok: false, error: "resend_error", status: 429, retryAfterMs };
      }
      if (response.status === 409) {
        if (body.name === "invalid_idempotent_request") {
          return { ok: false, error: "resend_error", status: 409, conflict: "different_payload" };
        }
        if (body.name === "concurrent_idempotent_requests") {
          return { ok: false, error: "resend_error", status: 409, conflict: "in_progress" };
        }
      }
      return { ok: false, error: "resend_error", status: response.status };
    }
    return { ok: true, id: body.id ?? "unknown" };
  } catch {
    return { ok: false, error: "network_error" };
  }
}
