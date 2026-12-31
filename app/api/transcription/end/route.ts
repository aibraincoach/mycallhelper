import { admissionFor, speechCost } from "@/lib/server/deploy-gate/admission-context";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { sameOrigin } from "@/lib/server/deploy-gate/origin";
import { endTranscriptionPass, verifyCallPass } from "@/lib/server/transcription-call";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

// The signed call pass is the end authorization. This path must work during
// page exit even if the browser's ordinary session token needs refreshing.
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return new Response(null, { status: 403, headers: noStore });
  try {
    const body = await readJsonBody(request, 2048);
    if (!body.ok) return new Response(null, {status:body.status,headers:noStore});
    const input = body.value as {pass?: unknown} | null;
    const pass = verifyCallPass(input?.pass);
    if (!pass) return new Response(null, { status: 400, headers: noStore });
    const admission = admissionFor(request,"transcription_secret",pass.operationId);
    const status = await endTranscriptionPass(pass, async at => { await admission.settle(pass.operationId,speechCost(pass.startedAt,at)); });
    if (status !== null && status >= 200 && status < 300) return Response.json({ok:true}, {headers:noStore});
    return new Response(null, {status:status===404 ? 404 : 502,headers:noStore});
  } catch { return new Response(null, { status: 502, headers: noStore }); }
}
