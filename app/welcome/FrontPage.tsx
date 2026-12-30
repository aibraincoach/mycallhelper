"use client";

import { useRef, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { canListen, fixtureName, microphonePermission } from "@/lib/listening/audio-source";
import { usePendingCallStart } from "@/lib/listening/use-pending-call-start";
import { markStartIntent } from "@/lib/listening/start-intent";
import { useT } from "@/lib/i18n/react";
import { unbrokenNumbers } from "@/components/UnbrokenNumbers";
import { Card } from "@/components/v5/Card";
import { NoteRow } from "@/components/v5/NoteRow";
import { Button } from "@/components/v5/Button";
import { usePhoneBigText } from "@/lib/listening/use-phone-big-text";
import { usePinnedDock } from "@/components/v5/usePinnedDock";
import { MoreBelow } from "@/components/MoreBelow";
import styles from "./front.module.css";

/** Visible addresses wrap after a dot or slash, without cutting a letter. */
function breakableAddress(text: string) {
  const out: ReactNode[] = [];
  text.split(/([./]+)/).forEach((part, i) => {
    if (!part) return;
    out.push(<span key={i}>{part}</span>);
    if (/^[./]+$/.test(part)) out.push(<wbr key={`w${i}`} />);
  });
  return out;
}

export function FrontPage() {
  const t = useT();
  const f = t.welcome.front;
  const v = f.v5;
  const n = t.privacyNotice;
  const router = useRouter();
  const narrowBig = usePhoneBigText("(max-width: 359.98px)");
  const dock = usePinnedDock(true, narrowBig);
  const end = useRef<HTMLElement>(null);
  const pendingStart = usePendingCallStart();
  const stats = [f.stats.fbi, f.stats.ftcPhone, f.stats.cafc];
  const notes = [v.n1, v.n2, v.n3, v.n4, v.n5];
  const times = ["0:09", "0:12", "0:31", "1:05", "1:22"];
  const maker = t.help.items.whoMade;
  const makerParts = maker.p2.split("holdoncheckfirst.org");
  const toSample = (event: MouseEvent<HTMLAnchorElement>) => {
    // Modified links open the practice call elsewhere; the pending real
    // call in this tab still belongs to the person's earlier press.
    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) pendingStart.cancel();
    markFirstVisitDone();
    primeDemoAudio();
    rememberSampleStart("/");
  };
  const start = async () => {
    const press = pendingStart.begin();
    if (!press) return;
    markFirstVisitDone();
    const fixture = process.env.NODE_ENV !== "production" ? fixtureName(window.location.search) : null;
    if (fixture) { pendingStart.accept(press, () => router.push(`/listening?audioSource=fixture:${fixture}`)); return; }
    if (!canListen()) { pendingStart.accept(press, () => router.push("/problem?kind=e")); return; }
    const permission = await microphonePermission();
    pendingStart.accept(press, () => {
      if (permission === "granted") {
        markStartIntent();
        router.push("/listening");
      } else {
        router.push("/allow-microphone?from=front");
      }
    });
  };

  const actions = (
    <div className={styles.actions} ref={dock} data-v5-page-dock="">
      <Button kind="main" href="/demo" data-testid="welcome-try-sample" onClick={toSample}>{f.trySample}</Button>
      <Button kind="plain" data-testid="front-open-app" busyLabel={pendingStart.pending ? v.startReal : undefined} onClick={() => void start()}>{v.startReal}</Button>
    </div>
  );

  return (
    <div className={styles.front} data-v5-screen="" data-testid="front-page">
      <div className={styles.opening}>
        <div className={styles.intro}>
          <h1>{v.headline}</h1>
          {narrowBig && actions}
          <p className={styles.small}>{v.privacyLine}</p>
        </div>
        {!narrowBig && actions}
      </div>
      <section className={styles.example} data-testid="front-example" aria-label={v.example}>
        <div className={styles.exampleHead}>
          <strong>{v.example}</strong>
          <span className={styles.desktopWarning}>{v.exampleWarning}</span>
          <span className={styles.phoneWarning}>{v.exampleShort}</span>
        </div>
        <div className={styles.exampleBody}>
          <Card tone="stop" data-testid="front-example-stop">
            <h2><span className="v5-stop-word">{t.listening.v4.stop.word}</span></h2>
            <h2>{t.listening.advice.stop.hangUp.long}</h2>
            <p>{v.stopWhy}</p>
          </Card>
          <div className={styles.exampleNotes}>
            <h2>{t.listening.v5.notesTitle}</h2>
            <ul role="list">
              {notes.map((note, index) => <NoteRow time={times[index]} newest={index === 4} className={styles.exampleNote} data-testid="front-example-note" key={times[index]}
                warning={index === 3 ? { tone: "careful", label: t.listening.advice.careful.title } : index === 4 ? { tone: "stop", label: t.listening.v4.stop.word } : undefined}>{unbrokenNumbers(note)}</NoteRow>)}
            </ul>
          </div>
        </div>
      </section>
      <section className={styles.why} data-testid="front-why">
        <h2>{v.statsTitle}</h2>
        <ul role="list" className={styles.stats}>
          {stats.map(stat => <li key={stat.value} className={styles.stat} data-testid="front-stat">
            <p className={styles.statValue} data-v5-heading>{unbrokenNumbers(stat.value)}</p>
            <div><p>{unbrokenNumbers(stat.label)}</p><a className={styles.small} href={stat.href} target="_blank" rel="noopener noreferrer">{stat.source}</a></div>
          </li>)}
        </ul>
      </section>
      <div className={styles.about}>
        <section data-testid="front-privacy">
          <h2>{v.whoListens}</h2>
          <p>{v.computer} {n.sent}</p>
          <p>{n.why}</p>
        </section>
        <section>
          <h2>{v.whoMade}</h2>
          <p>{maker.p1}</p>
          <p>{makerParts.length === 2 ? <>{makerParts[0]}<a href="https://holdoncheckfirst.org">{breakableAddress("holdoncheckfirst.org")}</a>{makerParts[1]}</> : maker.p2}</p>
        </section>
      </div>
      <footer ref={end} className={styles.lost} data-testid="front-lost-money">
        <h2>{f.lostTitle}</h2>
        <p>{f.lostBody}</p>
        <ul role="list">
          <li><strong>{f.us.label}</strong> {f.us.before}{" "}<a href="https://reportfraud.ftc.gov">{breakableAddress(f.us.link)}</a> {f.us.middle}{" "}<a href="tel:+18779083360">{f.us.phone}</a>.</li>
          <li><strong>{f.ca.label}</strong> {f.ca.before}{" "}<a href="tel:+18884958501">{f.ca.phone}</a>.</li>
        </ul>
      </footer>
      <MoreBelow target={end} dockRef={dock} />
    </div>
  );
}
