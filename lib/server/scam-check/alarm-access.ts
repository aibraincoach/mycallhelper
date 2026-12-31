// The anonymous probe proves deployment protection on the canonical preview.
export function alarmPreviewOrigin(env: Record<string, string | undefined> = process.env): string | null {
  if (env.VERCEL_ENV !== "preview" || env.VERCEL_GIT_COMMIT_REF !== "ops-alarms") return null;
  const host = env.VERCEL_BRANCH_URL;
  if (!host || !/^[a-z0-9-]+\.vercel\.app$/i.test(host)) return null;
  return `https://${host}`;
}

export async function alarmAccessAllowed(env: Record<string, string | undefined> = process.env, fetcher = fetch): Promise<boolean> {
  const origin = alarmPreviewOrigin(env);
  if (!origin) return false;
  const target = `${origin}/ops/alarms?probe=1`;
  try {
    const response = await fetcher(target, {
      method: "GET", redirect: "manual", cache: "no-store", credentials: "omit",
      signal: AbortSignal.timeout(1500),
    });
    if (response.status !== 302) return false;
    const redirect = new URL(response.headers.get("location") ?? "");
    return redirect.origin === "https://vercel.com" && redirect.pathname === "/sso-api" &&
      redirect.searchParams.get("url") === target;
  } catch { return false; }
}

export function localAlarmFixtureAllowed(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV !== "production" && env.MCH_TEST === "1" && !env.VERCEL && !env.VERCEL_ENV;
}
