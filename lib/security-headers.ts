// Issues 330 and 335: the security headers every response carries. Set from
// next.config.ts headers(). The CSP has no nonce: a nonce would make every page
// a server render. Every origin below is one the app really uses.

/** true: the CSP blocks. The first build ships with the policy on. */
export const CSP_ENFORCED = true;

/** The one outside origin the browser calls: the realtime call set-up. */
export const OPENAI_ORIGIN = "https://api.openai.com";

export function contentSecurityPolicy(production: boolean, enforced: boolean = CSP_ENFORCED): string {
  const directives: Array<[string, string[]]> = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(production ? [] : ["'unsafe-eval'"])]],
    // Inline handler attributes are refused even though inline script is not.
    ["script-src-attr", ["'none'"]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'"]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", OPENAI_ORIGIN, ...(production ? [] : ["ws:"])]],
    ["media-src", ["'self'"]],
    ["worker-src", ["'self'"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["frame-src", ["'none'"]],
    ["frame-ancestors", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  // Browsers ignore this directive in a report-only header and log a console message.
  if (production && enforced) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export const PERMISSIONS_POLICY =
  "microphone=(self), screen-wake-lock=(self), camera=(), geolocation=(), payment=(), usb=(), display-capture=()";

export function securityHeaders(
  production: boolean,
  enforced: boolean = CSP_ENFORCED,
): Array<{ key: string; value: string }> {
  return [
    {
      key: enforced ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
      value: contentSecurityPolicy(production, enforced),
    },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
}
