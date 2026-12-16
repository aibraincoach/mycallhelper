import { handleCheckRequest } from "@/lib/server/scam-check/check-route";

// POST /mycallhelper/api/check — the in-call check (#21, slice 07 wave B).
// Nexus auto first, Astra on a 429 or timeout. See lib/server/scam-check/check-route.ts.
//
// Open before deploy (raised in the slice 07 plan, for #2): once public, anyone
// can call this route and spend API credit. It needs rate limiting or a signed
// session token before it ships.

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleCheckRequest(request);
}
