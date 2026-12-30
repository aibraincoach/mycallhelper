"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { useT } from "@/lib/i18n/react";
import { MoreBelow } from "@/components/MoreBelow";
import styles from "./help.module.css";

type HelpId = "start" | "stop" | "recorded" | "person" | "cost" | "cant-hear" | "who";

const IDS: readonly HelpId[] = ["start", "stop", "recorded", "person", "cost", "cant-hear", "who"];

function parseHash(): HelpId | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#/, "");
  return (IDS as readonly string[]).includes(raw) ? (raw as HelpId) : null;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M7.5 5l5 5-5 5" />
    </svg>
  );
}

export function HelpScreen() {
  const t = useT();
  const h = t.help;
  const q = h.items;
  const n = t.privacyNotice;

  const endRef = useRef<HTMLSpanElement>(null);
  const tryItRef = useRef<HTMLElement>(null);
  const [openId, setOpenId] = useState<HelpId | null>("start");

  useEffect(() => {
    const sync = () => {
      const target = parseHash();
      if (target) {
        setOpenId(target);
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const selectHash = (id: HelpId, open: boolean) => {
    setOpenId(open ? id : null);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${id}`);
    }
  };

  const items: Array<{
    id: HelpId;
    question: string;
    paragraphs: React.ReactNode[];
    cta?: { href: string; label: string; isSample?: boolean };
  }> = [
    {
      id: "start",
      question: q.start.q,
      paragraphs: [
        q.start.p1,
        <>
          {q.start.p2.before}
          <b>{q.start.p2.bold1}</b>
          {q.start.p2.mid}
          <b>{q.start.p2.bold2}</b>
          {q.start.p2.after}
        </>,
        q.start.p3,
      ],
      cta: { href: "/demo", label: t.myCalls.trySample, isSample: true },
    },
    {
      id: "stop",
      question: q.stop.q,
      paragraphs: [q.stop.p1, q.stop.p2, q.stop.p3],
    },
    {
      id: "recorded",
      question: q.recorded.q,
      paragraphs: [
        q.recorded.p1, n.who, n.why, n.improve, q.recorded.p3,
        `${q.recorded.sayThisIntro}${t.format.quote(t.listening.advice.recordingLine)} ${t.welcome.sayThisNote}`,
      ],
      cta: { href: "/privacy", label: h.moreAboutPrivacy },
    },
    {
      id: "person",
      question: q.person.q,
      paragraphs: [
        <>
          {q.person.p1.before}
          <b>{q.person.p1.bold1}</b>
          {q.person.p1.mid}
          <b>{q.person.p1.bold2}</b>
          {q.person.p1.after}
        </>,
        <>
          {q.person.p2.before}
          <b>{q.person.p2.bold}</b>
          {q.person.p2.after}
        </>,
        q.person.p3,
      ],
      cta: { href: "/?mode=edit", label: h.addMyPerson },
    },
    {
      id: "cost",
      question: q.cost.q,
      paragraphs: [q.cost.p1],
    },
    {
      id: "cant-hear",
      question: q.cantHear.q,
      paragraphs: [q.cantHear.p1, q.cantHear.p2],
    },
    {
      id: "who",
      question: q.whoMade.q,
      paragraphs: [q.whoMade.p1, q.whoMade.p2],
    },
  ];

  const startSample = () => {
    primeDemoAudio();
    rememberSampleStart(window.location.pathname);
  };

  return (
    <div className={styles.root} data-v5-screen="" data-testid="help-screen">
      <h1>{h.label}</h1>
      <div className={styles.questions} data-testid="help-accordion">
        {items.map(item => {
          const open = openId === item.id;
          return <section key={item.id} id={item.id} className={styles.row} data-testid={`help-row-${item.id}`}>
            <button type="button" className={styles.rowButton} aria-expanded={open}
              aria-controls={`help-panel-${item.id}`} data-testid={`help-q-${item.id}`}
              onClick={() => selectHash(item.id, !open)}>
              <span>{item.question}</span><Chevron open={open} />
            </button>
            <div hidden={!open} id={`help-panel-${item.id}`} className={styles.panel} data-testid={`help-a-${item.id}`}>
              {item.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
              {item.cta && <Link href={item.cta.href} className={styles.textLink} data-testid={`help-cta-${item.id}`}
                onClick={item.cta.isSample ? startSample : undefined}>{item.cta.label}</Link>}
            </div>
          </section>;
        })}
      </div>
      <section className={styles.tryIt} ref={tryItRef}>
        <h2>{h.tryIt}</h2>
        <Link className={styles.textLink} href="/demo" data-testid="help-try-sample" onClick={startSample}>{t.myCalls.trySample}</Link>
        <Link className={styles.textLink} href="/?mode=edit" data-testid="help-try-person">{t.myCalls.personAdd}</Link>
        <span ref={endRef} className={styles.end} aria-hidden="true" />
      </section>
      <MoreBelow key={openId} target={endRef} dockRef={tryItRef} v5 />
    </div>
  );
}
