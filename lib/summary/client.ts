import type { CallReason, Verdict } from "@/lib/db";
import { sessionFetch } from "@/lib/session/client";

export const SUMMARY_ROUTE = "/mycallhelper/api/summary";

export type SummaryApiSuccess = {
  ok: true;
  title: string;
  about: string[];
  verdict: Verdict;
  reasons: CallReason[];
  todo: string[];
};

export type SummaryApiResult =
  | SummaryApiSuccess
  | { ok: false; error: string };

export async function requestSummary(text: string): Promise<SummaryApiResult> {
  try {
    const response = await sessionFetch(SUMMARY_ROUTE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const body = (await response.json()) as SummaryApiResult;
    if (!response.ok || !body.ok) {
      return { ok: false, error: "service_unavailable" };
    }
    return body;
  } catch {
    return { ok: false, error: "service_unavailable" };
  }
}