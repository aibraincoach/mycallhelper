// Test-only preload. No provider request can leave the process via fetch.
// Instrumentation still installs the real paid-call guard; the fake only
// handles exact synthetic credentials + known endpoint shapes.
const fs = require("node:fs");
const { setTimeout: delay } = require("node:timers/promises");
if (process.env.MCH_TEST !== "1" || process.env.NODE_ENV === "production" || !process.env.MCH_LOAD_LOG) {
  throw new Error("Load provider shim requires an isolated non-production test run");
}
const fakeKey = "mch-load-fake";
const original = globalThis.fetch;
function log(entry) {
  fs.appendFileSync(process.env.MCH_LOAD_LOG, JSON.stringify({ pid: process.pid, ...entry }) + "\n");
}
function urlOf(input) {
  return new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
}
async function localOnly(input, init) {
  const url = urlOf(input);
  // Next's development startup asks npm for version metadata. Return the
  // installed version locally, without allowing registry network traffic.
  if (url.href === "https://registry.npmjs.org/-/package/next/dist-tags") {
    const version = require("next/package.json").version;
    log({ event: "local-version-metadata" });
    return Response.json({ latest: version, canary: version });
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    log({ event: "unexpected-host", host: url.hostname });
    throw new Error("Non-loopback network blocked by load shim");
  }
  return original(input, init);
}
let active = localOnly;
let nexusRequests = 0;
const contacts = new Map();
Object.defineProperty(globalThis, "fetch", {
  configurable: true,
  get: () => active,
  set: next => {
    if (!next.__mchPaidCallGuard) {
      active = next;
      return;
    }
    log({ event: "guard-installed" });
    const fake = async (input, init) => {
      const url = urlOf(input);
      const headers = new Headers(init?.headers);
      const method = (init?.method ?? "GET").toUpperCase();
      if (headers.get("authorization") !== "Bearer " + fakeKey) return next(input, init);
      if (url.hostname === "api.resend.com" && url.pathname === "/contact-properties" && method === "GET") {
        log({ event: "contact-property" });
        return Response.json({ data: [{ key: "helper_consent" }], has_more: false });
      }
      if (url.hostname === "api.resend.com" && url.pathname.startsWith("/contacts/")) {
        const address = decodeURIComponent(url.pathname.slice("/contacts/".length));
        if (method === "GET") {
          log({ event: "contact-read", kind: address.startsWith("invite") ? "invite" : address.startsWith("confirm") ? "confirm" : "status-or-email" });
          const answer = contacts.get(address) ?? (address.startsWith("synthetic") ? "yes" : undefined);
          return answer ? Response.json({ object: "contact", email: address, properties: { helper_consent: answer } })
            : Response.json({}, { status: 404 });
        }
        if (method === "PATCH") {
          contacts.set(address, JSON.parse(String(init?.body)).properties.helper_consent);
          log({ event: "contact-write", kind: "confirm" });
          return Response.json({ id: "fake-contact" });
        }
      }
      if (url.href === "https://api.resend.com/contacts" && method === "POST") {
        const payload = JSON.parse(String(init?.body));
        contacts.set(payload.email, payload.properties.helper_consent);
        log({ event: "contact-write", kind: "confirm" });
        return Response.json({ id: "fake-contact" });
      }
      if (method !== "POST") return next(input, init);
      const body = JSON.parse(String(init?.body ?? "{}"));
      let kind, payload;
      if (url.href === "https://api.openai.com/v1/realtime/client_secrets") {
        kind = "start";
        payload = { value: "fake-local-secret", expires_at: 0 };
      } else if (url.href === "https://api.fireworks.ai/inference/v1/chat/completions" || url.href === "https://api.openai.com/v1/responses") {
        const user = JSON.parse(body.messages?.find(message => message.role === "user")?.content ?? body.input ?? "{}");
        const isSummary = body.text?.format?.name === "call_summary" || (typeof user.text === "string" && !("last_level" in user));
        kind = isSummary ? "summary" : "check";
        const result = isSummary
          ? { title: "Synthetic call", about: ["Test only."], verdict: "ok", reasons: [], todo: [] }
          : { level: "ok", notes: ["Synthetic test line."], reasons: [], highlight_note_index: null };
        payload = url.hostname === "api.fireworks.ai"
          ? { choices: [{ message: { content: JSON.stringify(result) } }] }
          : { output_text: JSON.stringify(result) };
      } else if (url.href === "https://api.resend.com/emails") {
        kind = body.to?.[0]?.startsWith("invite") ? "invite" : "email";
        payload = { id: "fake-local-mail" };
      } else {
        return next(input, init);
      }
      const fallbackPct = Number(process.env.MCH_LOAD_FALLBACK_PCT ?? 0);
      const fallback = url.hostname === "api.fireworks.ai" &&
        (++nexusRequests % 100 < fallbackPct || fallbackPct === 100);
      log({ event: "provider", kind, host: url.hostname, failure: fallback ? 402 : null });
      const ms = kind === "check" && url.hostname === "api.openai.com"
        ? Number(process.env.MCH_LOAD_ASTRA_MS ?? process.env.MCH_LOAD_LATENCY_MS ?? 0)
        : Number(process.env["MCH_LOAD_"+kind.toUpperCase()+"_MS"] ?? process.env.MCH_LOAD_LATENCY_MS ?? 0);
      if (ms > 0) await delay(ms, undefined, { signal: init?.signal });
      return fallback ? Response.json({ error: "synthetic provider refusal" }, { status: 402 }) : Response.json(payload);
    };
    fake.__mchPaidCallGuard = true;
    active = fake;
  },
});
