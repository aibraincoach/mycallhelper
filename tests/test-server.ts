/** Playwright dev server origin; honors MCH_TEST_PORT and OpenRig seat defaults (NOTES.md). */
export function defaultMchTestPort(): number {
  if (process.env.MCH_TEST_PORT) return Number(process.env.MCH_TEST_PORT);
  const seat = process.env.OPENRIG_SESSION_NAME ?? "";
  if (seat.includes("builder2")) return 3120;
  if (seat.includes("reviewer")) return 3130;
  if (seat.includes("builder")) return 3110;
  return 3100;
}

export const MCH_TEST_HOST = "127.0.0.1";
export const MCH_TEST_PORT = defaultMchTestPort();
export const MCH_TEST_BASE =
  process.env.PLAYWRIGHT_BASE_URL ?? `http://${MCH_TEST_HOST}:${MCH_TEST_PORT}`;
export const MCH_TEST_HOST_HEADER = `${MCH_TEST_HOST}:${MCH_TEST_PORT}`;