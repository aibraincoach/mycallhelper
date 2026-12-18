// Next.js runs register() once per server instance, before any route handles a request.
// Issue 173: under the Playwright test server (MCH_TEST=1) it installs the paid-call fetch
// guard (lib/server/test-fetch-guard.ts). In production, and whenever MCH_TEST is not "1",
// it does nothing. The Node-only code sits behind the NEXT_RUNTIME check, as Next
// requires, so the edge bundle never includes it.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installTestFetchGuardForServer } = await import("./lib/server/test-fetch-guard");
    installTestFetchGuardForServer();
  }
}
