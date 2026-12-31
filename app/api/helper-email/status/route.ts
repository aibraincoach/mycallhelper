import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { contactsApiKey } from "@/lib/server/helper-email/consent";
import { handleHelperStatusRequest, HELPER_STATUS_MAX_BODY_BYTES } from "@/lib/server/helper-email/status-handler";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  // With no contact key, this is a free background check, not a paid route.
  if (!contactsApiKey()) {
    return Response.json({ ok: false, error: "disabled" }, { headers: { "Cache-Control": "no-store" } });
  }
  const gate = guardPaidRoute(request, "helper_status", { alarmOperation: "helper_status", maxBodyBytes: HELPER_STATUS_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperStatusRequest(request, gate.clientKey);
}
