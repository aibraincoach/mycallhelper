import type { CallReason, Verdict } from "@/lib/db";
import { sessionFetch } from "@/lib/session/client";
import { summaryText } from "./summary-text";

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

export async function requestSummary(text: string, lang?: "en" | "fr" | "es"): Promise<SummaryApiResult> {
  try {
    const response = await sessionFetch(SUMMARY_ROUTE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // #77: a call longer than the route takes sends its start and its end.
      // Issue 228: fr/es send the call's language; en sends nothing (unchanged request).
      body: JSON.stringify({ text: summaryText(text), ...(lang && lang !== "en" ? { lang } : {}) }),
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