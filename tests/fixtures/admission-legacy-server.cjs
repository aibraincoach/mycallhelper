// Disposable, loopback-only HTTP process exercising the real local breaker.
const http = require("node:http");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const root = path.resolve(__dirname, "../..");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  return resolve.call(this, name.startsWith("@/") ? path.join(root, name.slice(2)) : name, ...args);
};
require.extensions[".ts"] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText, filename);
};
const { PAID_ROUTE_HOURLY_CEILING, takeProviderCall } = require("../../lib/server/deploy-gate/paid-route-guard.ts");
PAID_ROUTE_HOURLY_CEILING.check = 3; // Synthetic capacity for this isolated proof.
const pending = new Map();
process.on("message", message => {
  const response = pending.get(message.operation);
  if (!response) return;
  pending.delete(message.operation);
  response.statusCode = message.decision === "granted" ? 200 : 503;
  response.end();
});
const server = http.createServer((req, res) => {
  if (process.env.MCH_ADMISSION_MODE === "shared") {
    const operation = randomBytes(32).toString("hex");
    pending.set(operation, res);
    process.send({ operation });
    return;
  }
  res.statusCode = takeProviderCall("check", 0) ? 200 : 503;
  res.end();
});
server.listen(0, "127.0.0.1", () => process.send(server.address().port));
process.on("disconnect", () => server.close());
