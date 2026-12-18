import { existsSync, readFileSync, rmSync } from "node:fs";
import { guardFiles } from "../lib/server/test-fetch-guard";

// Issue 173: fail the run if the test server tried to reach a paid provider. The guard
// (lib/server/test-fetch-guard.ts) already threw inside the route, but a test that only
// asserts "not 403" would not notice the 5xx, so the run fails here instead.
export default function paidCallGuardTeardown(): void {
  const runId = process.env.MCH_TEST_RUN_ID;
  if (!runId) return;
  const files = guardFiles(runId);
  const blocked = existsSync(files.blocked) ? readFileSync(files.blocked, "utf8").trim() : "";
  const installed = existsSync(files.installed);
  rmSync(files.blocked, { force: true });
  rmSync(files.installed, { force: true });
  // A server that skipped instrumentation (so no guard) must not pass silently: every
  // run checks the marker here, not only runs that include tests/92.
  if (!installed) {
    throw new Error(
      "The test server never installed the paid-call guard for this run (issue 173): " +
        "instrumentation did not run, or the run reused a server started outside this config.",
    );
  }
  if (blocked) {
    throw new Error(`The test server tried to call a paid provider (issue 173):\n${blocked}`);
  }
}
