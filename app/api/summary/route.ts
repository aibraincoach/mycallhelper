import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleSummaryRequest, MAX_SUMMARY_TEXT_CHARS } from "@/lib/server/scam-check/summary-route";

// POST /mycallhelper/api/summary — after-call summary (#22, slice 08).
// Deploy gate (#2): session token, rate limits, same-origin (slice 10).
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "summary", {
    maxBodyBytes: MAX_SUMMARY_TEXT_CHARS + 4096,
  });
  if (!gate.ok) return gate.response;
  return handleSummaryRequest(request);
}