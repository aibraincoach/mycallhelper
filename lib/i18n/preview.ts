// Slice 49 (issue 14), PM ruling on PR 183: ?lang= is for review only. In production
// (VERCEL_ENV === "production") it is ignored and English shows, so screens nobody has
// tested can't reach a real person through a shared link. Previews and local keep it.
//
// next.config.ts turns VERCEL_ENV into MCH_LANG_PREVIEW ("on" / "off") at build time,
// so the browser code can read it (Next inlines `env` values).

/** Whether ?lang= previews are allowed for a deployment's VERCEL_ENV. */
export function langPreviewAllowedFor(vercelEnv: string | undefined): boolean {
  return vercelEnv !== "production";
}

/** The build-time value next.config.ts exposes as MCH_LANG_PREVIEW. */
export function langPreviewFlag(vercelEnv: string | undefined): "on" | "off" {
  return langPreviewAllowedFor(vercelEnv) ? "on" : "off";
}

/**
 * The preview language to use: the URL's ?lang= first, then the one kept for the tab;
 * none at all when previews are off.
 */
export function previewLangFrom(allowed: boolean, fromUrl: string | null, stored: string | null): string | null {
  if (!allowed) return null;
  return fromUrl ?? stored;
}
