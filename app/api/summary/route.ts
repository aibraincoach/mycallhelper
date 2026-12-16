import { handleSummaryRequest } from "@/lib/server/scam-check/summary-route";

// POST /mycallhelper/api/summary — after-call summary (#22, slice 08).
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleSummaryRequest(request);
}