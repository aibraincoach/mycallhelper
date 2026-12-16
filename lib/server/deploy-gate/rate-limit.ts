export type RateLimitConfig = {
  limit: number;
  windowMs: number;
};

export type RateLimitWindow = {
  timestamps: number[];
};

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