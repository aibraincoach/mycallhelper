# Adopting the deploy gate on paid routes

PR #40 (`/api/check`) and PR #41 (`/api/summary`) should call the guard before any provider work:

```ts
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "check"); // or "summary"
  if (!gate.ok) return gate.response;
  return handleCheckRequest(request); // or handleSummaryRequest
}
```

Browser clients should use `sessionFetch` from `lib/session/client.ts` (same as `fetchClientSecret` in `lib/listening/listen.ts`). `SessionBootstrap` in the root layout already mints tokens on load.