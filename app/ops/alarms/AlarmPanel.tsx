"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/v5/Card";
import { Button } from "@/components/v5/Button";
import { MoreBelow } from "@/components/MoreBelow";
import type { AlarmRow } from "@/lib/server/scam-check/alarm-recorder";
import { alarmWords } from "./words";
import styles from "./alarms.module.css";

export type AlarmSnapshot = { ok: false } | { ok: true; rows: AlarmRow[]; updatedAt: number; startedAt: number };
const zone = "Asia/Bangkok";
const time = (at: number) => new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(at);
const date = (at: number) => new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "short", day: "numeric" }).format(at);
const calendar = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
export function alarmDate(at: number, now: number): string {
  const day = calendar(at);
  return `${day === calendar(now) ? "Today" : day === calendar(now - 86400000) ? "Yesterday" : date(at)}, ${time(at)}`;
}
const updated = (at: number) => `${time(at)}, ${new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "long", month: "long", day: "numeric" }).format(at)} (Bangkok time)`;

export function AlarmPanel({ snapshot }: { snapshot: AlarmSnapshot }) {
  const router = useRouter();
  const [last, setLast] = useState(snapshot.ok ? snapshot : null);
  const [now, setNow] = useState(Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (snapshot.ok) setLast(snapshot); setRefreshing(false); setNow(Date.now()); }, [snapshot]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const refresh = () => { if (!refreshing) { setRefreshing(true); router.refresh(); } };
  const stale = last && now - last.updatedAt >= 15 * 60000;
  return <section className={styles.panel} data-v5-screen="" data-alarm-panel="">
    <div className={styles.body}>
      <h1>Alarms</h1>
      {!snapshot.ok ? <Card tone="plain" className={styles.problem}>
        <h2>I can't read the alarms right now</h2>
        <p>This doesn't affect calls or emails. Please try again in a few minutes.</p>
        <Button kind="plain" onClick={refresh} aria-disabled={refreshing}>Try again</Button>
      </Card> : !stale && last ? <>
        <p className={styles.muted}>Updated {updated(last.updatedAt)}</p>
        <button type="button" className={styles.refresh} onClick={refresh} disabled={refreshing}>Refresh</button>
      </> : null}
      {last && (stale || !snapshot.ok) && <Card tone="plain" className={styles.problem}>
        <h2><span aria-hidden="true" className={styles.bang}>!</span> This list may be out of date</h2>
        <p>It was last updated {updated(last.updatedAt)}. Please press Refresh.</p>
        <Button kind="plain" onClick={refresh} aria-disabled={refreshing}>Refresh</Button>
      </Card>}
      {last && (last.rows.length === 0 ? <p>{last.updatedAt - last.startedAt < 30 * 86400000 ? `No alarms since recording began on ${new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "long", month: "long", day: "numeric" }).format(last.startedAt)}.` : "No alarms in the last 30 days."}</p> : <>
        <ul className={styles.list}>{last.rows.map(row => {
          const words = alarmWords(row.kind, row.operation);
          return <li className={styles.row} key={`${row.kind}/${row.operation}`}>
            <span className={styles.pill} data-state={row.state}><i aria-hidden="true" />{row.state === "works" ? "Works again" : row.state === "backup" ? "Only the backup works" : "Not known yet"}</span>
            <h2>{words.title}</h2>
            <p className={styles.muted}>{words.detail}</p>
            <p className={styles.times}><span>First seen {alarmDate(row.firstAt, now)}</span><span>Last seen {alarmDate(row.lastAt, now)}</span><span>{row.count === 999 ? "999 alarms or more" : `${row.count} ${row.count === 1 ? "alarm" : "alarms"}`}</span></p>
            {row.state === "works" && row.successAt !== null && <p className="v5-small">First seen working again {alarmDate(row.successAt, now)}</p>}
          </li>;
        })}</ul>
        <p className={styles.muted}>Works again: the same service answered correctly after the alarm. Only the backup works: the backup answered, but the main service hasn't shown it works yet. Not known yet: nothing since the alarm has shown whether it works.</p>
      </>)}
      <div ref={end} />
    </div>
    <MoreBelow target={end} />
  </section>;
}
