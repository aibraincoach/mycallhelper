import { after } from "next/server";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperEmailRequest, HELPER_EMAIL_MAX_BODY_BYTES } from "@/lib/server/helper-email/route-handler";
import { alarmsSettled } from "@/lib/server/scam-check/alarm";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  // An alarm email started by this request finishes after the answer.
  after(() => alarmsSettled());
  const gate = guardPaidRoute(request, "helper_email", { maxBodyBytes: HELPER_EMAIL_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperEmailRequest(request, gate.clientKey);
}