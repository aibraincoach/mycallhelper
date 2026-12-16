import { sameOrigin } from "@/lib/server/deploy-gate/origin";
import { mintSessionToken } from "@/lib/server/deploy-gate/session-token";

// GET /mycallhelper/api/session — mints a short-lived signed token when the app loads (#2).
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!sameOrigin(request)) {
    return new Response(JSON.stringify({ ok: false, error: "forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  try {
    const { token, expiresAt } = mintSessionToken();
    return Response.json({ token, expiresAt }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("session mint failed:", (error as Error).message.slice(0, 120));
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}