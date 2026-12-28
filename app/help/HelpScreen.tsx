"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getHelper } from "@/lib/db";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { useT } from "@/lib/i18n/react";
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

  // Phone: one answer open at a time (or null when toggled shut). Laptop/iPad: active question.
  const [openPhone, setOpenPhone] = useState<HelpId | null>("start");
  const [activeWide, setActiveWide] = useState<HelpId>("start");
  // Issue 328 PR (2), designer round 2 (d): the Resend sentence shows only
  // while the consent switch is on, as the last contact answer said.
  const [consentSwitchOn, setConsentSwitchOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getHelper()
      .then((helper) => {
        if (!cancelled) setConsentSwitchOn(helper?.helperConsentSwitchOn === true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const target = parseHash();
      if (target) {
        setOpenPhone(target);
        setActiveWide(target);
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const selectHash = (id: HelpId, openOnPhone: boolean) => {
    setActiveWide(id);
    setOpenPhone(openOnPhone ? id : null);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${id}`);
    }
  };

  const items: Array<{
    id: HelpId;
    question: string;
    paragraphs: React.ReactNode[];
    cta?: { href: string; label: string; isSample?: boolean };
    image: { src: string; isScreen?: boolean };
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
      image: { src: "/brand/scene.svg" },
    },
    {
      id: "stop",
      question: q.stop.q,
      paragraphs: [q.stop.p1, q.stop.p2, q.stop.p3],
      image: { src: "/brand/onboarding-stop.png", isScreen: true },
    },
    {
      id: "recorded",
      question: q.recorded.q,
      paragraphs: [
        q.recorded.p1, n.who, n.why, n.improve, q.recorded.p3,
        ...(consentSwitchOn ? [q.recorded.p4] : []),
        `${q.recorded.sayThisIntro}${t.format.quote(t.listening.advice.recordingLine)} ${t.welcome.sayThisNote}`,
      ],
      image: { src: "/brand/scene.svg" },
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
      cta: { href: "/welcome?mode=edit", label: h.addMyPerson },
      image: { src: "/brand/scene.svg" },
    },
    {
      id: "cost",
      question: q.cost.q,
      paragraphs: [q.cost.p1],
      image: { src: "/brand/scene.svg" },
    },
    {
      id: "cant-hear",
      question: q.cantHear.q,
      paragraphs: [q.cantHear.p1, q.cantHear.p2],
      image: { src: "/brand/scene.svg" },
    },
    {
      id: "who",
      question: q.whoMade.q,
      paragraphs: [q.whoMade.p1, q.whoMade.p2],
      image: { src: "/brand/scene.svg" },
    },
  ];

  const current = items.find((item) => item.id === activeWide) ?? items[0];

  return (
    <div className={styles.root} data-testid="help-screen">
      {/* Phone (<900px): H1 "Questions" + one white sheet accordion, one answer open at a time. */}
      <div className={styles.phoneOnly}>
        <h1 className={styles.phoneTitle}>{h.title}</h1>
        <div className={styles.sheet} data-testid="help-accordion">
          {items.map((item) => {
            const open = openPhone === item.id;
            return (
              <section key={item.id} id={item.id} className={styles.row} data-testid={`help-row-${item.id}`}>
                <button
                  type="button"
                  className={styles.rowButton}
                  aria-expanded={open}
                  aria-controls={`help-panel-${item.id}`}
                  data-testid={`help-q-${item.id}`}
                  onClick={() => selectHash(item.id, !open)}
                >
                  <span className={styles.rowLabel}>{item.question}</span>
                  <Chevron open={open} />
                </button>
                {open ? (
                  <div id={`help-panel-${item.id}`} className={styles.panel} data-testid={`help-a-${item.id}`}>
                    {item.paragraphs.map((p, idx) => (
                      <p key={idx} className={styles.paragraph}>
                        {p}
                      </p>
                    ))}
                    {item.cta ? (
                      <Link
                        href={item.cta.href}
                        className={styles.pill}
                        data-testid={`help-cta-${item.id}`}
                        onClick={item.cta.isSample ? () => { primeDemoAudio(); rememberSampleStart(window.location.pathname); } : undefined}
                      >
                        {item.cta.label}
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>

      {/* Laptop & iPad (>=900px): 300px question rail left, active answer + picture card right. */}
      <div className={styles.wideOnly}>
        <nav className={styles.rail} aria-label={h.label} data-testid="help-nav">
          <p className={styles.railHeading}>{h.heading}</p>
          <ul role="list" className={styles.railList}>
            {items.map((item) => {
              const active = item.id === current.id;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className={`${styles.railLink} ${active ? styles.railLinkActive : ""}`}
                    aria-current={active ? "true" : undefined}
                    data-testid={`help-nav-${item.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      selectHash(item.id, true);
                    }}
                  >
                    {item.question}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <article className={styles.article} data-testid="help-article" data-active={current.id}>
          <h1 className={styles.articleTitle}>{current.question}</h1>
          <div className={styles.articleBody}>
            {current.paragraphs.map((p, idx) => (
              <p key={idx} className={styles.articleParagraph}>
                {p}
              </p>
            ))}
          </div>
          {current.cta ? (
            <Link
              href={current.cta.href}
              className={styles.pill}
              data-testid={`help-wide-cta-${current.id}`}
              onClick={current.cta.isSample ? () => { primeDemoAudio(); rememberSampleStart(window.location.pathname); } : undefined}
            >
              {current.cta.label}
            </Link>
          ) : null}
          <div className={`${styles.pictureCard} ${current.image.isScreen ? styles.pictureCardScreen : ""}`}>
            <img className={styles.pictureImg} src={current.image.src} alt="" />
          </div>
          <p className={styles.stillStuck}>{h.stillStuck}</p>
        </article>
      </div>
    </div>
  );
}
