import { after } from "next/server";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { alarmsSettled } from "@/lib/server/scam-check/alarm";
import { handleSummaryRequest, SUMMARY_MAX_BODY_BYTES } from "@/lib/server/scam-check/summary-route";

// POST /api/summary — after-call summary (#22, slice 08).
// Deploy gate (#2): session token, rate limits, same-origin (slice 10).
export const dynamic = "force-dynamic";
// Worst case is 45 s (15 s Nexus, then 30 s Astra, slice 50), so the limit is set here
// rather than left to the hosting default. 60 s is allowed on every Vercel plan.
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  // An alarm email started by this request finishes after the answer.
  after(() => alarmsSettled());
  const gate = guardPaidRoute(request, "summary", {
    maxBodyBytes: SUMMARY_MAX_BODY_BYTES,
  });
  if (!gate.ok) return gate.response;
  return handleSummaryRequest(request);
}