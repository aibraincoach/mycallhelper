export type RateLimitConfig = {
  limit: number;
  windowMs: number;
};

export type RateLimitWindow = {
  timestamps: number[];
};

/**
 * Drop windows whose newest entry is older than `windowMs` (#82), so the
 * in-memory maps cannot grow without bound. Runs at most once per
 * `windowMs` per map.
 */
const lastSweep = new WeakMap<Map<string, RateLimitWindow>, number>();
export function pruneWindows(store: Map<string, RateLimitWindow>, windowMs: number, now: number): void {
  const last = lastSweep.get(store);
  if (last !== undefined && now - last < windowMs) return;
  lastSweep.set(store, now);
  for (const [key, w] of store) {
    const newest = w.timestamps[w.timestamps.length - 1];
    if (newest === undefined || now - newest >= windowMs) store.delete(key);
  }
}

/** Pure sliding-window limiter for tests and in-memory buckets. */
export function checkSlidingWindow(
  state: RateLimitWindow,
  config: RateLimitConfig,
  now: number,
): { allowed: boolean; state: RateLimitWindow } {
  const timestamps = state.timestamps.filter((t) => now - t < config.windowMs);
  if (timestamps.length >= config.limit) {
    return { allowed: false, state: { timestamps } };
  }
  return { allowed: true, state: { timestamps: [...timestamps, now] } };
}