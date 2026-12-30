"use client";

/**
 * Issue 328 PR (2): the helper's own answer page. The invite and call emails
 * link here with the token after "#" (`#t=...&a=agree|stop`), so the token
 * never reaches a server log. Opening checks the signature without recording
 * anything. Only a press POSTs to /api/helper-email/confirm. Names come from
 * the server's checked response.
 * Works in a browser that never opened the app: nothing stored, the session
 * pass for the POST is minted on the press.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/react";
import { Button } from "@/components/v5/Button";
import { Card } from "@/components/v5/Card";
import { MoreBelow } from "@/components/MoreBelow";
import { usePinnedDock } from "@/components/v5/usePinnedDock";
import { NotHearingMark } from "@/components/NotHearingMark";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";
import { sessionFetch } from "@/lib/session/client";
import styles from "./confirm.module.css";

const CONFIRM_ROUTE = "/api/helper-email/confirm";
const CHECK_LINK_ROUTE = "/api/helper-email/check-link";

type AskAction = "agree" | "stop";

type Phase =
  | { name: "loading" }
  | { name: "ask"; ask: AskAction }
  | { name: "sending"; ask: AskAction; action: AskAction; retry: boolean }
  | { name: "doneYes" }
  | { name: "doneNo" }
  | { name: "doneStopped"; person: string | null }
  | { name: "failed"; ask: AskAction; action: AskAction }
  | { name: "expired" }
  | { name: "broken" };

type Link = { token: string; ask: AskAction; person: string | null };

function readLink(): Omit<Link, "person"> | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const token = params.get("t") ?? "";
  const ask = params.get("a");
  if (!token || (ask !== "agree" && ask !== "stop")) return null;
  return { token, ask };
}

// The deadline covers the session mint, fetch and (for the link check) the
// response body. A timeout cannot later turn into a successful press.
async function postWithDeadline(route: string, payload: object, timeoutMs: number, readBody = false) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeoutMs);
  });
  try {
    const request = async () => {
      const response = await sessionFetch(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const body = readBody ? await response.json().catch(() => null) : null;
      return { ok: response.ok, status: response.status, body };
    };
    return await Promise.race([request(), timeout]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default function HelperConfirmPage() {
  const t = useT();
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [showLoading, setShowLoading] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const hasActions = phase.name === "ask" || phase.name === "sending" || phase.name === "failed";
  const retrying = phase.name === "failed" || (phase.name === "sending" && phase.retry);
  const dock = usePinnedDock(hasActions);
  const end = useRef<HTMLDivElement>(null);
  const link = useRef<Link | null>(null);
  const busy = useRef(false);
  const hasPressed = useRef(false);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const failureRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (phase.name !== "loading") return;
    const timer = window.setTimeout(() => setShowLoading(true), 400);
    return () => window.clearTimeout(timer);
  }, [phase.name]);

  useEffect(() => {
    let cancelled = false;
    const raw = readLink();
    if (!raw) {
      setPhase({ name: "broken" });
      return;
    }
    void postWithDeadline(CHECK_LINK_ROUTE, { token: raw.token, action: raw.ask }, 4_000, true).then((checked) => {
      if (cancelled) return;
      if (checked?.body?.error === "bad_link" || checked?.body?.error === "gone") {
        setPhase({ name: "expired" });
        return;
      }
      const person = checked?.ok && checked.body?.ok === true ? sanitizePersonFirstName(checked.body.personFirstName) : null;
      link.current = { ...raw, person };
      setPhase({ name: "ask", ask: raw.ask });
    });
    return () => { cancelled = true; };
  }, []);

  // A failed consent needs to say what happened and bring the problem into
  // view, even on a short screen. A completed answer still focuses its title.
  useLayoutEffect(() => {
    if (!hasPressed.current) return;
    if (phase.name === "failed" && failureRef.current) {
      const message = failureRef.current;
      const card = message.closest<HTMLElement>("[data-v5-card]") ?? message;
      message.focus({ preventScroll: true });
      const headerBottom = document.querySelector("[data-v5-header]")?.getBoundingClientRect().bottom ?? 0;
      const actions = dock.current;
      const bottom = actions && getComputedStyle(actions).position === "fixed"
        ? actions.getBoundingClientRect().top : window.innerHeight;
      const rect = card.getBoundingClientRect();
      if (rect.top < headerBottom || rect.bottom > bottom) card.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
      return;
    }
    if (phase.name === "doneYes" || phase.name === "doneNo" || phase.name === "doneStopped" || phase.name === "expired") headlineRef.current?.focus();
  }, [phase, dock]);

  async function press(action: AskAction) {
    const current = link.current;
    if (!current || busy.current) return;
    // One press only: the buttons disable at once, and the guard below holds
    // while the answer travels.
    busy.current = true;
    hasPressed.current = true;
    setPhase({ name: "sending", ask: current.ask, action, retry: phase.name === "failed" });
    const response = await postWithDeadline(CONFIRM_ROUTE, { token: current.token, action }, 15_000);
    if (response?.ok) {
      busy.current = false;
      if (action === "agree") setPhase({ name: "doneYes" });
      else if (current.ask === "stop") setPhase({ name: "doneStopped", person: current.person });
      else setPhase({ name: "doneNo" });
      return;
    }
    busy.current = false;
    // An expired or forged link no longer works; anything else failed and can
    // be tried again.
    if (response?.status === 410 || response?.status === 403) setPhase({ name: "expired" });
    else {
      setFailureCount(count => count + 1);
      setPhase({ name: "failed", ask: current.ask, action });
    }
  }

  const person = link.current?.person ?? null;
  const words = t.helperConfirm;
  const agreeLine = person ? words.agreeLine(person) : words.agreeLineNoName;
  const stopLine = person ? words.stopLine(person) : words.stopLineNoName;
  const sending = phase.name === "sending";
  const failed = retrying;
  const askingStop = hasActions && "ask" in phase && phase.ask === "stop";
  let heading = "";
  let line = "";
  switch (phase.name) {
    case "loading": break;
    case "ask":
    case "sending":
    case "failed":
      heading = askingStop ? words.stopTitle : person ? words.agreeTitle(person) : words.agreeTitleNoName;
      line = askingStop ? stopLine : agreeLine;
      break;
    case "doneYes":
      heading = words.afterYes;
      line = agreeLine;
      break;
    case "doneNo":
      heading = words.afterNo;
      line = person ? words.noLine(person) : words.noLineNoName;
      break;
    case "doneStopped":
      heading = words.stoppedTitle;
      line = person ? words.stoppedLine(person) : words.stoppedLineNoName;
      break;
    case "expired":
    case "broken":
      heading = words.expiredTitle;
      line = words.expiredLine;
      break;
  }
  const answer = (id: string, kind: "main" | "plain", label: string, action: AskAction) => {
    const saving = sending && phase.action === action;
    return <Button kind={kind} className={styles.answer} data-reserve-label={saving ? label : t.topBar.saving}
      data-testid={`helper-confirm-${id}`} aria-disabled={sending || undefined}
      busyLabel={sending ? <span>{saving ? t.topBar.saving : label}</span> : undefined}
      onClick={() => void press(action)}><span>{label}</span></Button>;
  };
  const actions = hasActions && <div ref={dock} className={styles.actions} data-v5-page-dock="">
    {failed && "action" in phase ? answer("retry", "main", words.tryAgain, phase.action)
      : askingStop ? answer("stop", "main", words.stopButton, "stop")
      : <>{answer("yes", "main", words.yesButton, "agree")}{answer("no", "plain", words.noButton, "stop")}</>}
  </div>;
  const done = phase.name === "doneYes" || phase.name === "doneNo" || phase.name === "doneStopped";
  return (
    <div className={styles.screen} data-testid="helper-confirm" data-v5-screen="" data-has-actions={hasActions || undefined}>
      {phase.name === "loading" ? (showLoading && <p className={styles.loading} role="status">{words.loading}</p>) : <>
        <h1 tabIndex={-1} ref={headlineRef} data-testid={done ? "helper-confirm-done" : undefined}>{heading}</h1>
        <p data-testid="helper-confirm-line">{line}</p>
        {failed && <Card tone="plain" className={styles.problem}>
          <NotHearingMark className={styles.problemMark} />
          <p key={failureCount} role="alert" ref={failureRef} tabIndex={-1} data-testid="helper-confirm-failed">{words.failedLine}</p>
        </Card>}
        {actions}
        <div ref={end} />
        <MoreBelow key={`${heading}:${failed}`} target={end} dockRef={hasActions ? dock : end} />
      </>}
    </div>
  );
}
