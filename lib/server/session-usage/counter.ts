export const COMPLETED = "conversation.item.input_audio_transcription.completed";

export type UsageEvent = {
  [field: string]: unknown;
  type?: unknown;
  item_id?: unknown;
  usage?: { type?: unknown; seconds?: unknown } | null;
};

export function createUsageCounter() {
  const counted = new Set<string>();
  let totalSeconds = 0;
  let unknown = 0;
  return {
    record(event: UsageEvent): number | undefined {
      if (event.type !== COMPLETED) return;
      const id = event.item_id;
      if (typeof id !== "string" || !id) {
        unknown++;
        return;
      }
      if (counted.has(id)) return;
      const seconds = event.usage?.seconds;
      if (event.usage?.type !== "duration" || typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
        unknown++;
        return;
      }
      counted.add(id);
      totalSeconds += seconds;
      return seconds;
    },
    get totalSeconds() { return totalSeconds; },
    get unknown() { return unknown; },
  };
}
