// Pure analysis of one harness run's event log (slice 04). Definitions from
// the slice plan, so the arithmetic can be checked:
//   delta delay     = when the line's LAST WORD first appears in the
//                     accumulated delta text  - end(L)
//   completed delay = when the `completed` event arrives for the item that
//                     holds that word         - end(L)
// end(L) = audioStart + the line's endMs from the fixture's script.json.
// Words: lowercase, punctuation (and apostrophes) stripped, numbers as words.

export type ScriptLine = { speaker: string; text: string; startMs: number; endMs: number };
export type TimedEvent = { t: number; from: "server" | "client"; type: string; data?: any };

const SMALL = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
const TENS = ["", "", "twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];

function numberWords(n: number): string[] {
  if (n < 20) return [SMALL[n]];
  if (n < 100) return n % 10 ? [TENS[Math.floor(n / 10)], SMALL[n % 10]] : [TENS[n / 10]];
  if (n < 1000) return [SMALL[Math.floor(n / 100)], "hundred", ...(n % 100 ? numberWords(n % 100) : [])];
  return [String(n)];
}

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[‘’']/g, "")
    .replace(/\$(\d+)/g, "$1 dollar")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => (/^\d+$/.test(w) && Number(w) < 1000 ? numberWords(Number(w)) : [w]));
}

export type LineResult = {
  line: number;
  speaker: string;
  lastWord: string;
  endAbs: number;
  deltaDelayMs: number | null;
  completedDelayMs: number | null;
  itemId: string | null;
};

export type RunResult = {
  lines: LineResult[];
  finalTranscript: string;
  triggers: Record<string, boolean>;
  commits: Array<{ t: number; reason: string }>;
  speakerFieldsSeen: string[];
};

export const TRIGGERS = ["cut off today", "install AnyDesk", "Read me the code"];

export function analyse(script: ScriptLine[], audioStart: number, events: TimedEvent[]): RunResult {
  const server = events.filter((e) => e.from === "server").sort((a, b) => a.t - b.t);

  // Item order: first time each item_id is seen.
  const order: string[] = [];
  const seen = (id?: string) => {
    if (id && !order.includes(id)) order.push(id);
  };
  for (const e of server) seen(e.data?.item_id);

  // Snapshots of the accumulated delta text, word by word, with item tags.
  const text: Record<string, string> = {};
  type Snap = { t: number; tokens: Array<{ w: string; item: string }> };
  const snaps: Snap[] = [];
  for (const e of server) {
    if (e.type !== "conversation.item.input_audio_transcription.delta") continue;
    const id = e.data.item_id as string;
    text[id] = (text[id] ?? "") + (e.data.delta ?? "");
    const tokens = order.flatMap((item) => words(text[item] ?? "").map((w) => ({ w, item })));
    snaps.push({ t: e.t, tokens });
  }

  const completed: Record<string, { t: number; transcript: string }> = {};
  for (const e of server) {
    if (e.type === "conversation.item.input_audio_transcription.completed" && !completed[e.data.item_id]) {
      completed[e.data.item_id] = { t: e.t, transcript: e.data.transcript ?? "" };
    }
  }

  const lines: LineResult[] = [];
  let prevIdx = -1;
  script.forEach((line, i) => {
    const target = words(line.text).slice(-1)[0];
    const endAbs = audioStart + line.endMs;
    let found: { t: number; idx: number; item: string } | null = null;
    for (const s of snaps) {
      const idx = s.tokens.findIndex((tok, j) => j > prevIdx && tok.w === target);
      if (idx !== -1) {
        found = { t: s.t, idx, item: s.tokens[idx].item };
        break;
      }
    }
    if (found) prevIdx = found.idx;
    const done = found ? completed[found.item] : undefined;
    lines.push({
      line: i,
      speaker: line.speaker,
      lastWord: target,
      endAbs,
      deltaDelayMs: found ? Math.round(found.t - endAbs) : null,
      completedDelayMs: done ? Math.round(done.t - endAbs) : null,
      itemId: found?.item ?? null,
    });
  });

  const finalTranscript = order.map((id) => completed[id]?.transcript ?? text[id] ?? "").join(" ").replace(/\s+/g, " ").trim();
  const finalWords = ` ${words(finalTranscript).join(" ")} `;
  const triggers: Record<string, boolean> = {};
  for (const t of TRIGGERS) triggers[t] = finalWords.includes(` ${words(t).join(" ")} `);

  const commits = events
    .filter((e) => e.type === "commit-sent")
    .map((e) => ({ t: Math.round(e.t - audioStart), reason: String(e.data?.reason ?? "") }));

  // Any speaker/diarization field anywhere in what the server sent.
  const speakerFieldsSeen = new Set<string>();
  const scan = (value: unknown, pathSoFar: string) => {
    if (!value || typeof value !== "object") return;
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const p = pathSoFar ? `${pathSoFar}.${k}` : k;
      if (/speaker|diariz/i.test(k)) speakerFieldsSeen.add(p);
      scan(v, p);
    }
  };
  for (const e of server) scan(e.data, e.type);

  return { lines, finalTranscript, triggers, commits, speakerFieldsSeen: [...speakerFieldsSeen] };
}

export function stats(values: number[]): { n: number; median: number; p90: number; worst: number } | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const at = (p: number) => v[Math.max(0, Math.ceil((p / 100) * v.length) - 1)];
  return { n: v.length, median: at(50), p90: at(90), worst: v[v.length - 1] };
}
