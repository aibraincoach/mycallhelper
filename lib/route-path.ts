// Next preserves trailing slashes for legacy redirects, so compare canonical
// page paths everywhere that chooses behavior based on the current route.
export function cleanPath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}
