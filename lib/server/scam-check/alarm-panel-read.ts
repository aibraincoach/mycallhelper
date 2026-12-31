import { alarmAccessAllowed, localAlarmFixtureAllowed } from "./alarm-access";
import { createAlarmRecorder, type AlarmStore } from "./alarm-recorder";

export async function readAlarmPanel(
  store: AlarmStore | undefined,
  options: { env?: Record<string, string | undefined>; fetcher?: typeof fetch; fixture?: boolean; now?: number } = {},
) {
  const env = options.env ?? process.env;
  const permitted = options.fixture ? localAlarmFixtureAllowed(env) : await alarmAccessAllowed(env, options.fetcher);
  if (!permitted || !store) return null;
  try {
    return { ok: true as const, ...await createAlarmRecorder(store).snapshot(options.now) };
  } catch {
    return { ok: false as const };
  }
}
