"use client";

import type { CallRecord } from "@/lib/db";
import { localeOf } from "@/lib/i18n";
import { formatClockTime } from "@/lib/time/clock";
import { verdictLabel } from "@/lib/calls/label";
import { listTitle } from "@/lib/calls/list-line";
import { heardNothing } from "@/lib/calls/heard-nothing";
import { partlyChecked, shownVerdict, uncheckedCall } from "@/lib/summary/display";
import { ListRow } from "@/components/v5/ListRow";
import { useT } from "@/lib/i18n/react";
import { unbrokenNumbers } from "@/components/UnbrokenNumbers";

export function CallRow({ call }: { call: CallRecord }) {
  const t = useT();
  const shown = shownVerdict(call);
  const silent = shown === "ok" && heardNothing(call);
  const unchecked = uncheckedCall(call) || partlyChecked(call);
  const label = silent ? t.myCalls.verdict.none : unchecked ? t.myCalls.verdict.notChecked
    : shown === "stop" ? t.listening.v4.stop.word : verdictLabel(shown, t).text;
  return <ListRow href={`/call?id=${encodeURIComponent(call.id)}`} linkTestId="call-row" statusTestId="call-row-label"
    title={unbrokenNumbers(listTitle(call, t))}
    meta={t.time.v5RowMeta(formatClockTime(new Date(call.startTime), localeOf(t)), Math.max(1, Math.round(call.length / 60)))}
    status={{ tone: silent || unchecked ? "not-checked" : shown, label, verdict: silent ? "none" : unchecked ? "unchecked" : shown }} />;
}
