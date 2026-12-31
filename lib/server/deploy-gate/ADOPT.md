# Adopting the deploy gate on paid routes

`/api/transcription/secret` and `/api/summary` are gated on `feat/10-deploy-gate`. PR #40 (`/api/check`) should call the guard before any provider work:

```ts
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "check"); // or "summary"
  if (!gate.ok) return gate.response;
  return handleCheckRequest(request); // or handleSummaryRequest
}
```

Browser clients should use `sessionFetch` from `lib/session/client.ts` (as used by `openServerTranscription` in `lib/transcription/server-client.ts`). `SessionBootstrap` in the root layout already mints tokens on load.