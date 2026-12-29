"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
import { useT } from "@/lib/i18n/react";
import { markStartIntent } from "@/lib/listening/start-intent";
import { Button } from "@/components/v5/Button";
import { Card } from "@/components/v5/Card";
import { usePhoneBigText } from "@/lib/listening/use-phone-big-text";
import { usePinnedDock } from "@/components/v5/usePinnedDock";
import { MoreBelow } from "@/components/MoreBelow";
import styles from "./allow-microphone.module.css";

export function AllowMicrophoneScreen({ notNowHref = "/my-calls" }: { notNowHref?: string }) {
  const t = useT();
  const a = t.allowMicrophone;
  const n = t.privacyNotice;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const blockedRef = useRef<HTMLParagraphElement>(null);
  const activeRef = useRef(true);
  const narrowBig = usePhoneBigText("(max-width: 359.98px)");
  const dock = usePinnedDock(true, narrowBig);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);
  useEffect(() => {
    if (!blocked || !blockedRef.current) return;
    const message = blockedRef.current;
    const card = message.closest<HTMLElement>("[data-v5-card]") ?? message;
    message.focus({ preventScroll: true });
    const headerBottom = document.querySelector("[data-v5-header]")?.getBoundingClientRect().bottom ?? 0;
    const actions = dock.current;
    const bottom = actions && getComputedStyle(actions).position === "fixed"
      ? actions.getBoundingClientRect().top : window.innerHeight;
    const rect = card.getBoundingClientRect();
    // A tall focused message can otherwise scroll its first line under the sticky header.
    if (rect.top < headerBottom || rect.bottom > bottom) {
      card.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
    }
  }, [blocked, dock]);

  const onContinue = async () => {
    setBusy(true);
    setBlocked(false);
    try {
      const source = await openMicrophone();
      source.stop();
      if (!activeRef.current) return;
      markStartIntent();
      router.push("/listening");
    } catch (error) {
      if (!activeRef.current) return;
      const kind = error instanceof AudioSourceError ? error.kind : "b";
      if (kind === "a") {
        setBusy(false);
        setBlocked(true);
        return;
      }
      router.push(`/problem?kind=${kind}`);
    }
  };

  const actions = (
    <div className={styles.actions} ref={dock} data-v5-page-dock="">
      <Button kind="main" busyLabel={busy ? (blocked ? t.problems.tryingAgain : a.continue) : undefined} data-testid="allow-continue" onClick={() => void onContinue()}>{blocked ? t.problems.tryAgain : a.continue}</Button>
      <Button kind="plain" onClick={() => { activeRef.current = false; router.push(notNowHref); }}>{t.welcome.notNow}</Button>
    </div>
  );

  return (
    <div className={styles.screen} data-v5-screen="" data-testid="allow-microphone-screen">
      {!narrowBig && <p className={styles.small}>{a.step}</p>}
      <h1>{a.v5.title}</h1>
      {narrowBig && actions}
      <p>{a.v5.lead}<strong>{a.lead.bold}</strong>{a.lead.after}</p>
      {narrowBig && <p className={styles.small}>{a.step}</p>}
      {blocked && <Card tone="plain" className={styles.blockedCard}><p ref={blockedRef} tabIndex={-1} role="alert" data-testid="allow-blocked">{a.blocked}</p></Card>}
      {!narrowBig && actions}
      <div ref={end} className={styles.notice} data-testid="allow-notice">
        <p className={styles.small} data-testid="allow-quiet-note">{n.sent}</p>
        <p className={styles.small} data-testid="allow-notice-why">{n.why}</p>
        <Link className={styles.small} href="/help">{a.v5.how}</Link>
      </div>
      <MoreBelow key={String(blocked)} target={end} dockRef={dock} v5 />
    </div>
  );
}
