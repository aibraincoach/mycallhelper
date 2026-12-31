import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperLinkCheckRequest, HELPER_CONFIRM_MAX_BODY_BYTES } from "@/lib/server/helper-email/confirm-handler";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "helper_status", { alarmOperation: "helper_link", maxBodyBytes: HELPER_CONFIRM_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperLinkCheckRequest(request);
}
