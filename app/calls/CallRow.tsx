"use client";

import { useSyncExternalStore } from "react";
import { getEndingSave, subscribeEndingSaves } from "@/lib/listening/finish-call";
import type { CallRecord } from "@/lib/db";
import { localeOf } from "@/lib/i18n";
import { formatClockTime } from "@/lib/time/clock";
import { verdictLabel } from "@/lib/calls/label";
import { listTitle } from "@/lib/calls/list-line";
import { heardNothing, lostCallWords } from "@/lib/calls/heard-nothing";
import { partlyChecked, shownVerdict, uncheckedCall } from "@/lib/summary/display";
import { ListRow } from "@/components/v5/ListRow";
import { useT } from "@/lib/i18n/react";
import { unbrokenNumbers } from "@/components/UnbrokenNumbers";

export function CallRow({ call }: { call: CallRecord }) {
  const t = useT();
  const ending = useSyncExternalStore(subscribeEndingSaves, () => getEndingSave(call.id), () => getEndingSave(null));
  const failedWords = ending.status === "words-failed" || lostCallWords(call);
  const pending = ending.status === "pending";
  const shown = shownVerdict(ending.status !== "saved" ? ending.outcome : ending.outcome ?? call);
  const silent = !pending && !failedWords && shown === "ok" && heardNothing(call);
  const unchecked = shown === "ok" && (failedWords || uncheckedCall(call) || partlyChecked(call));
  const label = silent ? t.myCalls.verdict.none : unchecked ? t.myCalls.verdict.notChecked
    : shown === "stop" ? t.listening.v4.stop.word : verdictLabel(shown, t).text;
  return <ListRow href={`/call?id=${encodeURIComponent(call.id)}`} linkTestId="call-row" statusTestId="call-row-label"
    title={unbrokenNumbers(listTitle(call, t))}
    meta={t.time.v5RowMeta(formatClockTime(new Date(call.startTime), localeOf(t)), Math.max(1, Math.round(call.length / 60)))}
    status={pending && shown === "ok" ? { tone: "not-checked", label: t.myCalls.v5.saving, verdict: "saving" } : { tone: silent || unchecked ? "not-checked" : shown, label, verdict: silent ? "none" : unchecked ? "unchecked" : shown }} />;
}
