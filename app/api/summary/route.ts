import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleSummaryRequest, SUMMARY_MAX_BODY_BYTES } from "@/lib/server/scam-check/summary-route";

// POST /mycallhelper/api/summary — after-call summary (#22, slice 08).
// Deploy gate (#2): session token, rate limits, same-origin (slice 10).
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "summary", {
    maxBodyBytes: SUMMARY_MAX_BODY_BYTES,
  });
  if (!gate.ok) return gate.response;
  return handleSummaryRequest(request);
}