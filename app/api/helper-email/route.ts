import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperEmailRequest, HELPER_EMAIL_MAX_BODY_BYTES } from "@/lib/server/helper-email/route-handler";
import { scheduleAlarmMail } from "@/lib/server/scam-check/schedule-alarm-mail";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  // An alarm email started by this request finishes after the answer.
  scheduleAlarmMail();
  const gate = guardPaidRoute(request, "helper_email", { maxBodyBytes: HELPER_EMAIL_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperEmailRequest(request, gate.clientKey);
}