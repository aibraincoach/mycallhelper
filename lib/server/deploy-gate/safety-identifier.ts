import { createHmac } from "node:crypto";
import { getSessionSecret } from "./session-token";

if (typeof window !== "undefined") {
  throw new Error("safety-identifier.ts is server-only.");
}

export function safetyIdentifier(request: Request, tokenId: string): string {
  const nonce = request.headers.get("x-mch-safety-session");
  const valid = nonce?.length === 36 && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nonce);
  const input = valid
    ? "mch-openai-safety-session:v1:" + nonce.toLowerCase()
    : "mch-openai-safety-pass:v1:" + tokenId;
  return createHmac("sha256", getSessionSecret()).update(input).digest("hex");
}
