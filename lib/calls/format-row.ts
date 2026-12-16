/** Row meta line, e.g. "11:30 · 6 min" (packet §4.2). */
export function formatRowMeta(startTime: string, lengthSeconds: number): string {
  const time = new Date(startTime).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const minutes = Math.max(1, Math.round(lengthSeconds / 60));
  return `${time} · ${minutes} min`;
}