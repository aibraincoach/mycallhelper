import type { AlarmKind, AlarmOperation } from "@/lib/server/scam-check/alarm-recorder";

export function alarmWords(kind: AlarmKind, operation: AlarmOperation): { title: string; detail: string } {
  const subject = operation === "check" ? "Scam checks during calls" : "Call summaries";
  switch (kind) {
    case "nexus_429": return { title: `${subject}: too many requests`, detail: "Nexus · 429" };
    case "nexus_402": return { title: `${subject}: usage limit reached`, detail: "Nexus · 402" };
    case "breaker_check": return { title: "Scam checks during calls: hourly limit reached", detail: "Our own hourly limit" };
    case "breaker_check_astra": return { title: "Backup scam checks: hourly limit reached", detail: "Our own hourly limit" };
    case "breaker_transcription_secret": return { title: "Starting listening: hourly limit reached", detail: "Our own hourly limit" };
    case "breaker_summary": return { title: "Call summaries: hourly limit reached", detail: "Our own hourly limit" };
    case "breaker_summary_astra": return { title: "Backup call summaries: hourly limit reached", detail: "Our own hourly limit" };
    case "breaker_helper_email": return { title: `${operation === "helper_email_stop" ? "STOP helper emails" : "Summary helper emails"}: hourly limit reached`, detail: "Our own hourly limit" };
    case "breaker_helper_invite": return { title: "Helper invitations: hourly limit reached", detail: "Our own hourly limit" };
    case "breaker_helper_confirm": return { title: "Helper yes and no answers: hourly limit reached", detail: "Our own hourly limit" };
    case "breaker_helper_status": return { title: `${operation === "helper_link" ? "Helper link checks" : "Helper status checks"}: hourly limit reached`, detail: "Our own hourly limit" };
  }
}
