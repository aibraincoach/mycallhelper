"use client";

import Link from "next/link";
import type { CallRecord } from "@/lib/db";
import { groupCallsByDay } from "@/lib/calls/group-by-day";
import { CallRow } from "./CallRow";
import styles from "@/app/my-calls/my-calls.module.css";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { useT } from "@/lib/i18n/react";
import type { RefObject } from "react";

type Props = {
  calls: CallRecord[];
  searchQuery: string;
  now?: Date;
  /** A 1px mark at the very top of the first call row, for the list pill to watch. */
  firstRowTopRef?: RefObject<HTMLSpanElement | null> | null;
};

export function CallList({ calls, searchQuery, now, firstRowTopRef }: Props) {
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
  // #84: hide the day heading only when every call is from Today or from Yesterday
  // (the rows already say so); otherwise nothing on screen would say which day.
  const showDayHeadings = groups.length > 1 || ![t.time.today, t.time.yesterday].includes(groups[0]?.heading ?? "");
  return (
    <div className={styles.callList}>
      {groups.map((group) => (
        <section key={group.heading} className={styles.callDayGroup} data-testid="call-day-group">
          {showDayHeadings ? <h3 className={styles.callDayHeading}>{group.heading}</h3> : null}
          <ul role="list" className={styles.callDayRows}>
            {group.calls.map((call, index) => (
              <li key={call.id}>
                {firstRowTopRef && group === groups[0] && index === 0 ? (
                  <span ref={firstRowTopRef} className={styles.firstRowTop} data-testid="first-row-top" aria-hidden="true" />
                ) : null}
                <CallRow call={call} now={now} showDay={showDayHeadings} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}