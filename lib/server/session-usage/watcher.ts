if (typeof window !== "undefined") throw new Error("Session usage measurement is server-only");

import { COMPLETED, createUsageCounter, type UsageEvent } from "./counter";

export interface SessionSocket extends EventTarget {
  send(message: string): void;
  close(): void;
}
type EventRecord = { type: string; atMs: number; seconds?: number; bytes: number; code?: string };
type WatchOptions = {
  callId: string;
  until: number;
  signal?: AbortSignal;
  connect?: (callId: string) => SessionSocket;
  hangup: () => Promise<number | null>;
  probeCommit: boolean;
  now?: () => number;
  schedule?: typeof setTimeout;
  cancel?: typeof clearTimeout;
};

export function connectSession(callId: string): SessionSocket {
  const url = `wss://api.openai.com/v1/realtime?call_id=${encodeURIComponent(callId)}`;
  const headers = { Authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` };
  return new WebSocket(url, { headers } as unknown as string[]);
}

export type MeasurementResult = {
  connected: boolean;
  reason: string;
  nodeMajor: number;
  totalSeconds: number;
  unknown: number;
  probeSent: boolean;
  hangupStatus: number | null;
  sinceStartMs: number;
  events: EventRecord[];
  extraEvents: number;
};

export async function watchSession(options: WatchOptions): Promise<MeasurementResult> {
  const now = options.now ?? Date.now;
  const started = now();
  const schedule = options.schedule ?? setTimeout;
  const cancel = options.cancel ?? clearTimeout;
  const counter = createUsageCounter();
  const events: EventRecord[] = [];
  let connected = false;
  let reason = "timeout";
  let probeSent = false;
  let committed = 0;
  let probeItem: string | undefined;
  let hangupStatus: number | null = null;
  let extraEvents = 0;
  let socket: SessionSocket | undefined;
  let finishing = false;
  let closed = false;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  let probeTimer: ReturnType<typeof setTimeout> | undefined;
  let drainTimer: ReturnType<typeof setTimeout> | undefined;
  let resolveDone!: () => void;
  const done = new Promise<void>(resolve => { resolveDone = resolve; });
  let resolveDrain!: () => void;
  const drained = new Promise<void>(resolve => { resolveDrain = resolve; });
  const clearTimers = () => {
    cancel(connectTimer);
    cancel(endTimer);
    cancel(probeTimer);
    cancel(drainTimer);
  };
  const finish = async (why: string) => {
    if (finishing) return;
    finishing = true;
    reason = why;
    clearTimers();
    const drain = closed || !connected ? Promise.resolve() : drained;
    drainTimer = schedule(() => { closed = true; resolveDrain(); try { socket?.close(); } catch {} }, 3000);
    try { hangupStatus = await options.hangup(); } catch { hangupStatus = null; }
    await drain;
    clearTimers();
    resolveDone();
  };
  const onOpen = () => {
    connected = true;
    cancel(connectTimer);
  };
  const onClose = () => {
    closed = true;
    if (finishing) resolveDrain();
    else void finish("closed");
  };
  const onError = () => {
    closed = true;
    if (finishing) resolveDrain();
    else void finish("connection_error");
  };
  const onAbort = () => { void finish("aborted"); };
  const onMessage = (message: Event) => {
    if (closed) return;
    const data = (message as MessageEvent).data;
    if (typeof data !== "string") { void finish("invalid_event"); return; }
    let value: UsageEvent;
    try {
      value = JSON.parse(data);
      if (!value || typeof value !== "object") throw new Error();
    } catch { void finish("invalid_event"); return; }
    const type = typeof value.type === "string" && /^[a-z_.]{1,80}$/.test(value.type) ? value.type : "other";
    const seconds = counter.record(value);
    const error = value.error as {code?: unknown} | undefined;
    const code = type === "error" && typeof error?.code === "string" && /^[a-z0-9_]{1,80}$/.test(error.code) ? error.code : undefined;
    if (events.length < 400) events.push({ type, atMs: Math.max(0, now() - started), bytes: Buffer.byteLength(data), ...(seconds === undefined ? {} : {seconds}), ...(code === undefined ? {} : {code}) });
    else extraEvents++;
    if (type === "input_audio_buffer.committed" && !finishing) {
      committed++;
      if (probeSent && probeItem === undefined && typeof value.item_id === "string") probeItem = value.item_id;
      cancel(probeTimer);
      if (options.probeCommit && committed >= 6 && !probeSent) {
        probeTimer = schedule(() => {
          if (finishing || probeSent) return;
          probeSent = true;
          try { socket?.send(JSON.stringify({type:"input_audio_buffer.commit"})); }
          catch { void finish("probe_error"); }
        },8000);
      }
    }
    if (type === COMPLETED && probeItem !== undefined && value.item_id === probeItem && seconds !== undefined) void finish("probe_complete");
  };
  try {
    if (!options.connect && typeof globalThis.WebSocket !== "function") await finish("unsupported");
    else if (options.signal?.aborted) await finish("aborted");
    else if (options.until <= now()) await finish("timeout");
    else {
      try {
        socket = (options.connect ?? connectSession)(options.callId);
        socket.addEventListener("open",onOpen);
        socket.addEventListener("message",onMessage);
        socket.addEventListener("close",onClose);
        socket.addEventListener("error",onError);
        options.signal?.addEventListener("abort",onAbort,{once:true});
        connectTimer = schedule(() => { void finish("connect_timeout"); },5000);
        endTimer = schedule(() => { void finish("timeout"); },Math.max(0,options.until-now()));
      } catch { await finish("connection_error"); }
    }
    await done;
  } finally {
    clearTimers();
    options.signal?.removeEventListener("abort",onAbort);
    if (socket) {
      socket.removeEventListener("open",onOpen);
      socket.removeEventListener("message",onMessage);
      socket.removeEventListener("close",onClose);
      socket.removeEventListener("error",onError);
      try { socket.close(); } catch {}
    }
  }
  return { connected, reason, nodeMajor: Number(process.versions.node.split(".")[0]), totalSeconds: counter.totalSeconds,
    unknown:counter.unknown, probeSent, hangupStatus, sinceStartMs:Math.max(0,now()-started), events, extraEvents };
}
