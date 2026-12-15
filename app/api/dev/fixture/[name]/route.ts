import { readFile } from "node:fs/promises";
import path from "node:path";

// Development only: serves a committed audio fixture to the dev audio switch
// (lib/listening/audio-source.ts, ?audioSource=fixture:<name>). 404 in
// production, and only the named fixtures are served.

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["sample-call", "label-call", "runon-call"]);

export async function GET(_request: Request, context: { params: Promise<{ name: string }> }): Promise<Response> {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const { name } = await context.params;
  if (!ALLOWED.has(name)) return new Response(null, { status: 404 });
  const bytes = await readFile(path.join(process.cwd(), "fixtures", name, `${name}.wav`));
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
}
