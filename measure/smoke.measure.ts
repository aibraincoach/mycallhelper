import { test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { runCheck, type Provider } from "@/lib/server/scam-check/service";

// One check call per provider on the first two lines of the §9 sample (not a
// hold-out call). Prints the outcome, never the keys.
test("smoke: one check per provider", async () => {
  const call = JSON.parse(readFileSync("fixtures/test-calls/scam-01-sample-public-mobile.json", "utf8"));
  const text = call.lines.slice(0, 2).map((l: { text: string }) => l.text).join(" ");
  const providers = (process.env.SMOKE_PROVIDERS ?? "nexus-auto,astra").split(",") as Provider[];
  for (const provider of providers) {
    const outcome = await runCheck({ provider, text, lastLevel: "ok" });
    console.log(
      JSON.stringify(
        {
          provider,
          ok: outcome.ok,
          latencyMs: outcome.latencyMs,
          servedModel: outcome.servedModel,
          usage: outcome.usage,
          error: outcome.error,
          level: outcome.result?.level,
          raw: outcome.raw.slice(0, 600),
        },
        null,
        2,
      ),
    );
  }
});
