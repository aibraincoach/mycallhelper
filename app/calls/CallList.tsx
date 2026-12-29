"use client";

import Link from "next/link";
import type { CallRecord } from "@/lib/db";
import { groupCallsByDay } from "@/lib/calls/group-by-day";
import { CallRow } from "./CallRow";
import styles from "@/app/my-calls/my-calls.module.css";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { useT } from "@/lib/i18n/react";

type Props = {
  calls: CallRecord[];
  searchQuery: string;
  now?: Date;
};

export function CallList({ calls, searchQuery, now }: Props) {
  const t = useT();
  if (!calls.length) {
    if (searchQuery.trim()) {
      return (
        <p className={styles.callListEmpty} data-testid="call-search-no-results">
          {t.myCalls.noMatch(searchQuery.trim())}
        </p>
      );
    }
    return (
      <hgroup className={styles.callListEmpty} data-testid="call-list-empty">
        <p>{t.myCalls.empty}</p>
        <p>
          {/* #80: create the sample's audio inside the press (needed on Safari). */}
          <Link href="/demo" className="text-link" data-testid="try-sample-call" onClick={() => {primeDemoAudio(); rememberSampleStart(window.location.pathname)}}>
            {t.myCalls.trySample}
          </Link>
        </p>
      </hgroup>
    );
  }

  const groups = groupCallsByDay(calls, now, t);
  return (
    <div className={styles.callList}>
      {groups.map((group) => (
        <section key={group.heading} className={styles.callDayGroup} data-testid="call-day-group">
          <h3 className={styles.callDayHeading}>{group.heading}</h3>
          <ul role="list" className={styles.callDayRows}>
            {group.calls.map(call => <CallRow key={call.id} call={call} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}