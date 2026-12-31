import { handleMeasurement } from "@/lib/server/session-usage/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function POST(request: Request): Promise<Response> {
  return handleMeasurement(request);
}
