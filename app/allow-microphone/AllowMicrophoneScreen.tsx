"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
import { useT } from "@/lib/i18n/react";
import { usePendingCallStart } from "@/lib/listening/use-pending-call-start";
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
  const [denials, setDenials] = useState(0);
  const blocked = denials > 0;
  const blockedRef = useRef<HTMLParagraphElement>(null);
  const pendingStart = usePendingCallStart();
  const busy = pendingStart.pending;
  const narrowBig = usePhoneBigText("(max-width: 359.98px)");
  const dock = usePinnedDock(true, narrowBig);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!blocked || !blockedRef.current) return;
    const message = blockedRef.current;
    message.focus({ preventScroll: true });
    const headerBottom = document.querySelector("[data-v5-header]")?.getBoundingClientRect().bottom ?? 0;
    const actions = dock.current;
    const bottom = actions && getComputedStyle(actions).position === "fixed"
      ? actions.getBoundingClientRect().top : window.innerHeight;
    const rect = message.getBoundingClientRect();
    // A tall focused message can otherwise scroll its first line under the sticky header.
    if (rect.top < headerBottom || rect.bottom > bottom) {
      const card=message.closest('[data-v5-card]')?.getBoundingClientRect() ?? rect;
      const fits = card.height <= bottom - headerBottom + 1;
      const delta = fits
        ? Math.min(Math.ceil(card.bottom-bottom),Math.floor(card.top-headerBottom))
        : Math.floor(rect.top-headerBottom);
      window.scrollBy({top:delta,behavior:"instant"});
    }
  }, [blocked, denials, dock]);

  const onContinue = async () => {
    const press = pendingStart.begin();
    if (!press) return;
    try {
      const source = await openMicrophone();
      source.stop();
      pendingStart.accept(press, () => {
        markStartIntent();
        router.push("/listening");
      });
    } catch (error) {
      const kind = error instanceof AudioSourceError ? error.kind : "b";
      if (kind === "a") {
        if (pendingStart.finish(press)) setDenials(count => count + 1);
        return;
      }
      pendingStart.accept(press, () => router.push(`/problem?kind=${kind}`));
    }
  };

  const actions = (
    <div className={styles.actions} ref={dock} data-v5-page-dock="">
      <Button kind="main" className={blocked ? styles.retryButton : undefined}
        data-retry-alt={blocked ? (busy ? t.problems.tryAgain : t.problems.tryingAgain) : undefined}
        busyLabel={busy ? (blocked ? <span className={styles.retryLabel}>{t.problems.tryingAgain}</span> : a.continue) : undefined}
        data-testid="allow-continue" onClick={() => void onContinue()}>
        {blocked ? <span className={styles.retryLabel}>{t.problems.tryAgain}</span> : a.continue}
      </Button>
      <Button kind="plain" onClick={() => { pendingStart.cancel(); router.push(notNowHref); }}>{t.welcome.notNow}</Button>
    </div>
  );

  const blockedCard = blocked && <Card tone="plain" className={styles.blockedCard}>
    <p key={denials} ref={blockedRef} tabIndex={-1} role="alert" data-testid="allow-blocked">{a.blocked}</p>
  </Card>;

  return (
    <div className={styles.screen} data-v5-screen="" data-testid="allow-microphone-screen">
      {!narrowBig && <p className={styles.small}>{a.step}</p>}
      <h1>{a.v5.title}</h1>
      {narrowBig && blocked && blockedCard}
      {narrowBig && actions}
      <p>{a.v5.lead}<strong>{a.lead.bold}</strong>{a.lead.after}</p>
      {narrowBig && <p className={styles.small}>{a.step}</p>}
      {!narrowBig && blocked && blockedCard}
      {!narrowBig && actions}
      <div ref={end} className={styles.notice} data-testid="allow-notice">
        <p className={styles.small} data-testid="allow-quiet-note">{n.sent}</p>
        <p className={styles.small} data-testid="allow-notice-why">{n.why}</p>
        <Link className={styles.small} href="/help">{a.v5.how}</Link>
      </div>
      <MoreBelow key={String(denials)} target={end} dockRef={dock} keepOnProgrammaticScroll={blocked} />
    </div>
  );
}
