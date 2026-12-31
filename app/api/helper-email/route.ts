import { after } from "next/server";
import { alarmRecordingEnabled, raiseAlarm } from "@/lib/server/scam-check/alarm";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { isHelperEmailEnabled } from "@/lib/server/helper-email/enabled";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperEmailRequest, HELPER_EMAIL_MAX_BODY_BYTES } from "@/lib/server/helper-email/route-handler";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!isHelperEmailEnabled()) {
    return Response.json({ ok: false, error: "disabled" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const gate = guardPaidRoute(request, "helper_email", { maxBodyBytes: HELPER_EMAIL_MAX_BODY_BYTES });
  if (!gate.ok) {
    if (gate.breaker && alarmRecordingEnabled()) {
      const at = Date.now();
      // The shared breaker refuses before body parsing. Classify only the
      // bounded trigger after the response; the alarm layer never sees the body.
      try {
        after(async () => {
          const read = await readJsonBody(request, HELPER_EMAIL_MAX_BODY_BYTES);
          if (!read.ok || !read.value || typeof read.value !== "object") return;
          const trigger = (read.value as { trigger?: unknown }).trigger;
          if (trigger === "stop" || trigger === "summary") raiseAlarm({
            kind: "breaker_helper_email", operation: trigger === "stop" ? "helper_email_stop" : "helper_email_summary", at,
          });
        });
      } catch { /* no request scope, log already written */ }
    }
    return gate.response;
  }
  return handleHelperEmailRequest(request, gate.clientKey);
}