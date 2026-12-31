import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { sameOrigin } from "@/lib/server/deploy-gate/origin";
import { endTranscriptionPass, verifyCallPass } from "@/lib/server/transcription-call";
import { checkPermit, permitUsed, usePermit } from "./permit";
import { watchSession } from "./watcher";

const noStore = { "Cache-Control": "no-store" };
const empty = (status: number) => new Response(null,{status,headers:noStore});

export async function handleMeasurement(request: Request, watch = watchSession): Promise<Response> {
  const value = request.headers.get("x-mch-measure");
  if (!checkPermit(value) || permitUsed()) return empty(404);
  if (!sameOrigin(request)) return empty(403);
  const body = await readJsonBody(request,2048);
  if (!body.ok) return empty(400);
  const pass = verifyCallPass((body.value as {pass?: unknown} | null)?.pass);
  if (!pass || Date.now()-pass.startedAt >= 20_000) return empty(400);
  // Recheck after the asynchronous body read. No await between check and claim.
  if (!checkPermit(value) || permitUsed()) return empty(404);
  usePermit();
  try {
    const result = await watch({callId:pass.callId,until:pass.startedAt+55_000,probeCommit:true,
      hangup:()=>endTranscriptionPass(pass)});
    return Response.json(result,{headers:noStore});
  } catch {
    await endTranscriptionPass(pass);
    return empty(502);
  }
}
