// Private, allowlisted observations only. No call data or provider payloads.
export const alarmOperations = {
  nexus_429: ["check", "summary"],
  nexus_402: ["check", "summary"],
  breaker_check: ["check"],
  breaker_check_astra: ["check"],
  breaker_transcription_secret: ["transcription_secret"],
  breaker_summary: ["summary"],
  breaker_summary_astra: ["summary"],
  breaker_helper_email: ["helper_email_stop", "helper_email_summary"],
  breaker_helper_invite: ["helper_invite"],
  breaker_helper_confirm: ["helper_confirm"],
  breaker_helper_status: ["helper_status", "helper_link"],
} as const;

export type AlarmKind = keyof typeof alarmOperations;
export type AlarmOperation = typeof alarmOperations[AlarmKind][number];
export type AlarmProvider = "nexus" | "astra" | "route" | "resend" | "local";
export type AlarmRecord = {
  kind: AlarmKind;
  operation: AlarmOperation;
  firstAt: number;
  lastAt: number;
  count: number;
  successAt: number | null;
  backupAt: number | null;
};
export type AlarmRow = AlarmRecord & { state: "works" | "backup" | "unknown" };
export interface AlarmStore {
  readStart(): Promise<number | null>;
  createStart(at: number): Promise<boolean>;
  read(key: string): Promise<{ version: number; record: AlarmRecord } | null>;
  compareAndSet(key: string, version: number | null, record: AlarmRecord): Promise<boolean>;
  list(): Promise<AlarmRecord[]>;
}
const DAY = 86400000;
const RETENTION = 30 * DAY;
const CACHE_MS = 3 * 60_000;
const OBSERVATION_INTERVAL = 60_000;
const keyOf = (kind: AlarmKind, operation: AlarmOperation, at: number) =>
  `${kind}/${operation}/${Math.floor(at / DAY)}`;
const newer = (a: number | null, b: number | null) => a === null ? b : b === null ? a : Math.max(a, b);
function valid(kind: AlarmKind, operation: AlarmOperation): boolean {
  return Object.hasOwn(alarmOperations, kind) && (alarmOperations[kind] as readonly string[]).includes(operation);
}
function state(record: AlarmRecord): AlarmRow["state"] {
  if ((record.successAt ?? -1) > record.lastAt) return "works";
  if ((record.backupAt ?? -1) > record.lastAt) return "backup";
  return "unknown";
}
export function alarmRows(records: AlarmRecord[], now = Date.now()): AlarmRow[] {
  const rows = new Map<string, AlarmRecord>();
  for (const input of records) {
    if (!valid(input.kind, input.operation) || !Number.isFinite(input.firstAt) || !Number.isFinite(input.lastAt) ||
        input.firstAt > input.lastAt || input.firstAt < now - RETENTION || input.lastAt > now ||
        !Number.isInteger(input.count) || input.count < 1) continue;
    const record: AlarmRecord = { kind: input.kind, operation: input.operation,
      firstAt: input.firstAt, lastAt: input.lastAt, count: Math.min(999, input.count),
      successAt: input.successAt !== null && Number.isFinite(input.successAt) && input.successAt <= now ? input.successAt : null,
      backupAt: input.backupAt !== null && Number.isFinite(input.backupAt) && input.backupAt <= now ? input.backupAt : null };
    const key = `${record.kind}/${record.operation}`;
    const previous = rows.get(key);
    rows.set(key, previous ? {
      kind: record.kind, operation: record.operation,
      firstAt: Math.min(previous.firstAt, record.firstAt),
      lastAt: Math.max(previous.lastAt, record.lastAt),
      count: Math.min(999, previous.count + record.count),
      successAt: newer(previous.successAt, record.successAt),
      backupAt: newer(previous.backupAt, record.backupAt),
    } : { ...record });
  }
  return [...rows.values()].map(record => ({ ...record, state: state(record) })).sort((a, b) => b.lastAt - a.lastAt);
}

function matches(kind: AlarmKind, operation: AlarmOperation, provider: AlarmProvider): "successAt" | "backupAt" | null {
  if (kind === "nexus_402" || kind === "nexus_429") {
    return provider === "nexus" ? "successAt" : provider === "astra" ? "backupAt" : null;
  }
  if (kind.endsWith("_astra") || kind === "breaker_transcription_secret") return provider === "astra" ? "successAt" : null;
  if (kind === "breaker_check" || kind === "breaker_summary") return provider === "nexus" || provider === "astra" ? "successAt" : null;
  if (operation === "helper_link") return provider === "local" ? "successAt" : null;
  return provider === "resend" ? "successAt" : null;
}

async function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("alarm storage timeout")), 500);
    })]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

export function createAlarmRecorder(store: AlarmStore) {
  // Only known open rows warrant success writes. A panel read or another alarm
  // can refresh evidence, but a normal check never reads or writes storage.
  const open = new Map<string, { record: AlarmRecord; until: number }>();
  const remember = (record: AlarmRecord, at: number, local = false) => {
    const key = keyOf(record.kind, record.operation, record.lastAt);
    if (state(record) === "works") open.delete(key);
    else open.set(key, { record, until: at + (local ? RETENTION : CACHE_MS) });
  };
  async function update(key: string, merge: (record: AlarmRecord | null) => AlarmRecord | null, at: number) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await bounded(store.read(key));
      const record = merge(existing?.record ?? null);
      if (!record) return;
      if (await bounded(store.compareAndSet(key, existing?.version ?? null, record))) {
        remember(record, at, true);
        return;
      }
    }
    throw new Error("alarm storage conflict");
  }
  return {
    // Called explicitly when recording is activated. A concurrent initializer
    // can only create the one immutable start object, never replace its date.
    async start(at = Date.now()): Promise<number> {
      const existing = await bounded(store.readStart());
      if (existing !== null) return existing;
      if (await bounded(store.createStart(at))) return at;
      const winner = await bounded(store.readStart());
      if (winner === null) throw new Error("alarm recording start missing");
      return winner;
    },
    async alarm(kind: AlarmKind, operation: AlarmOperation, at = Date.now()) {
      if (!valid(kind, operation) || !Number.isFinite(at)) return;
      const key = keyOf(kind, operation, at);
      const recent = open.get(key)?.record;
      if (recent && state(recent) === "unknown" && at >= recent.lastAt && at - recent.lastAt < OBSERVATION_INTERVAL) return;
      await update(key, previous => ({
        kind, operation, firstAt: Math.min(previous?.firstAt ?? at, at),
        lastAt: Math.max(previous?.lastAt ?? at, at), count: Math.min(999, (previous?.count ?? 0) + 1),
        successAt: previous?.successAt ?? null, backupAt: previous?.backupAt ?? null,
      }), at);
    },
    async success(operation: AlarmOperation, provider: AlarmProvider, at = Date.now()) {
      for (const [key, entry] of open) {
        const { record } = entry;
        if (record.lastAt < at - RETENTION || entry.until < at) { open.delete(key); continue; }
        if (record.operation !== operation || at <= record.lastAt) continue;
        const field = matches(record.kind, operation, provider);
        if (!field || (record[field] ?? -1) >= at || (field === "backupAt" && state(record) === "backup")) continue;
        await update(key, previous => {
          if (!previous || state(previous) === "works" || at <= previous.lastAt || (previous[field] ?? -1) >= at) return null;
          return { ...previous, [field]: at };
        }, at);
      }
    },
    async read(at = Date.now()) {
      const records = await bounded(store.list());
      for (const record of records) if (record.lastAt >= at - RETENTION && valid(record.kind, record.operation)) remember(record, at);
      return alarmRows(records, at);
    },
    async snapshot(at = Date.now()) {
      const startedAt = await bounded(store.readStart());
      if (startedAt === null || !Number.isFinite(startedAt) || startedAt > at) throw new Error("alarm recording start missing");
      return { rows: await this.read(at), startedAt, updatedAt: at };
    },
  };
}
