"use client";

import Link from "next/link";
import type { CallRecord } from "@/lib/db";
import { localeOf } from "@/lib/i18n";
import { formatRowMeta } from "@/lib/calls/format-row";
import { heardNothing } from "@/lib/calls/heard-nothing";
import { verdictLabel } from "@/lib/calls/label";
import { listTitle } from "@/lib/calls/list-line";
import { partlyChecked, shownVerdict, uncheckedCall } from "@/lib/summary/display";
import styles from "@/app/my-calls/my-calls.module.css";
import { useT } from "@/lib/i18n/react";
import { unbrokenNumbers } from "@/components/UnbrokenNumbers";
import type { RefObject } from "react";

const STATUS: Record<string, string> = {
  "verdict-ok": styles.statusOk,
  "verdict-careful": styles.statusCareful,
  "verdict-stop": styles.statusStop,
  "verdict-none": styles.statusNone,
};

export function CallRow({ call, now, showDay = true, firstRowLineRef }: { call: CallRecord & { about?: string[] }; now?: Date; showDay?: boolean; firstRowLineRef?: RefObject<HTMLSpanElement | null> | null }) {
  // #85: a call dismissed as a false alarm is listed as Be careful.
  const t = useT();
  const shown = shownVerdict(call);
  // Issue 420: a call the app heard no words of never looks safe — but only
  // when the stored verdict is "ok"; a saved warning always shows.
  const silent = shown === "ok" && heardNothing(call);
  // Issue 378: words heard but never checked: the hollow ring and "Not checked", never "No warning signs".
  const unchecked = uncheckedCall(call) || partlyChecked(call);
  const label = silent
    ? { text: t.myCalls.verdict.none, icon: "", className: "verdict-none" }
    : unchecked
      ? { text: t.myCalls.verdict.notChecked, icon: "", className: "verdict-none" }
      : verdictLabel(shown, t);
  const status = STATUS[label.className] ?? styles.statusOk;
  const date = new Date(call.startTime);
  const month = date.toLocaleDateString(localeOf(t) || "en-US", { month: "short" }).replace(".", "").toUpperCase();
  const day = date.getDate();
  const title = listTitle(call, t);
  // Designer 8130950119 point 2: the list pill watches the bottom of the first
  // title line. A missing title uses the first line of words of the row.
  const titleHasWords = title.trim().length > 0;
  const lineMark = firstRowLineRef ? (
    <span ref={firstRowLineRef} className={styles.firstRowLine} data-testid="first-row-line" aria-hidden="true" />
  ) : null;
  return (
    <Link href={`/call?id=${encodeURIComponent(call.id)}`} className={styles.callRow} data-testid="call-row">
      <span className={styles.dateTile} aria-hidden="true">
        <span className={styles.dateMonth}>{month}</span>
        <span className={styles.dateDay}>{day}</span>
      </span>
      <span className={styles.callRowBody}>
        <span className={styles.callRowTitle}>
          {unbrokenNumbers(title)}
          {titleHasWords ? lineMark : null}
        </span>
        <span className={styles.callRowMeta}>
          {formatRowMeta(call.startTime, call.length, now, t, !showDay)}
          {!titleHasWords ? lineMark : null}
        </span>
        <span className={`${styles.status} ${status}`} data-verdict={silent ? "none" : unchecked ? "unchecked" : shown} data-testid="call-row-label">
          <span className={styles.statusDot} aria-hidden="true" />
          {label.text}
        </span>
      </span>
    </Link>
  );
}
