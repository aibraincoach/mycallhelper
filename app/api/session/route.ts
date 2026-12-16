import { guardMint } from "@/lib/server/deploy-gate/mint-guard";
import { mintSessionToken } from "@/lib/server/deploy-gate/session-token";

// GET /mycallhelper/api/session — mints a short-lived signed token when the app loads (#2).
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  // #82: a browser's own fetch only, and at most 20 mints per 10 minutes per IP.
  const refused = guardMint(request);
  if (refused) return refused;
  try {
    const { token, expiresAt } = mintSessionToken();
    return Response.json({ token, expiresAt }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("session mint failed:", (error as Error).message.slice(0, 120));
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}