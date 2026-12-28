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
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useT } from "@/lib/i18n/react";
import { WrappingPill } from "@/components/WrappingPill";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";
import { sessionFetch } from "@/lib/session/client";
import type { Messages } from "@/lib/i18n";
import nf from "../../not-found.module.css";
import styles from "./confirm.module.css";

const CONFIRM_ROUTE = "/api/helper-email/confirm";
const CHECK_LINK_ROUTE = "/api/helper-email/check-link";

type AskAction = "agree" | "stop";

type Phase =
  | { name: "loading" }
  | { name: "ask"; ask: AskAction }
  | { name: "sending"; ask: AskAction; action: AskAction }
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
  const link = useRef<Link | null>(null);
  const busy = useRef(false);
  const hasPressed = useRef(false);
  const headlineRef = useRef<HTMLHeadingElement>(null);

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

  // Round 2.9: after a press, focus moves to the new headline, so a screen
  // reader says the result. The ask page keeps focus where it was.
  useEffect(() => {
    if (hasPressed.current && phase.name !== "loading" && phase.name !== "ask" && phase.name !== "sending") {
      headlineRef.current?.focus();
    }
  }, [phase]);

  async function press(action: AskAction) {
    const current = link.current;
    if (!current || busy.current) return;
    // One press only: the buttons disable at once, and the guard below holds
    // while the answer travels.
    busy.current = true;
    hasPressed.current = true;
    setPhase({ name: "sending", ask: current.ask, action });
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
    else setPhase({ name: "failed", ask: current.ask, action });
  }

  function retry() {
    if (phase.name === "failed") void press(phase.action);
  }

  const person = link.current?.person ?? null;
  return (
    <div className={nf.nfPage} data-testid="helper-confirm">
      <section className={`${nf.nfHero} ${styles.hcHero}`}>
        <ConfirmBody
          phase={phase}
          person={person}
          words={t.helperConfirm}
          headlineRef={headlineRef}
          onPress={press}
          onRetry={retry}
        />
      </section>
    </div>
  );
}

function ConfirmBody({
  phase,
  person,
  words,
  headlineRef,
  onPress,
  onRetry,
}: {
  phase: Phase;
  person: string | null;
  words: Messages["helperConfirm"];
  headlineRef: RefObject<HTMLHeadingElement | null>;
  onPress: (action: AskAction) => void;
  onRetry: () => void;
}) {
  const title = (text: string, testId?: string) => (
    <h1 className={nf.nfTitle} tabIndex={-1} ref={headlineRef} data-testid={testId}>
      {text}
    </h1>
  );
  switch (phase.name) {
    case "loading":
      return null;
    case "ask":
    case "sending": {
      const sending = phase.name === "sending";
      if (phase.ask === "stop") {
        return (
          <>
            <h1 className={nf.nfTitle}>{words.stopTitle}</h1>
            <p className={nf.nfLine}>{person ? words.stopLine(person) : words.stopLineNoName}</p>
            <WrappingPill
              className={`${nf.nfButton} ${styles.hcPrimary}`}
              disabled={sending}
              aria-busy={sending}
              testId="helper-confirm-stop"
              onClick={() => onPress("stop")}
              label={words.stopButton}
            />
          </>
        );
      }
      return (
        <>
          <h1 className={nf.nfTitle}>{person ? words.agreeTitle(person) : words.agreeTitleNoName}</h1>
          <p className={nf.nfLine}>{person ? words.agreeLine(person) : words.agreeLineNoName}</p>
          <div className={styles.hcRow}>
            <WrappingPill
              className={`${nf.nfButton} ${styles.hcPrimary}`}
              disabled={sending}
              aria-busy={sending}
              testId="helper-confirm-yes"
              onClick={() => onPress("agree")}
              label={words.yesButton}
            />
            <WrappingPill
              className={styles.hcSecondary}
              disabled={sending}
              testId="helper-confirm-no"
              onClick={() => onPress("stop")}
              label={words.noButton}
            />
          </div>
        </>
      );
    }
    case "failed": {
      // Round 2.9: one button that tries again, not the old buttons beside it.
      const stop = phase.ask === "stop";
      return (
        <>
          {title(stop ? words.stopTitle : person ? words.agreeTitle(person) : words.agreeTitleNoName)}
          <p className={nf.nfLine}>
            {stop ? (person ? words.stopLine(person) : words.stopLineNoName) : person ? words.agreeLine(person) : words.agreeLineNoName}
          </p>
          <p className={styles.hcFailed} role="alert" data-testid="helper-confirm-failed">
            {words.failedLine}
          </p>
          <WrappingPill className={`${nf.nfButton} ${styles.hcPrimary}`} testId="helper-confirm-retry" onClick={onRetry} label={words.tryAgain} />
        </>
      );
    }
    case "doneYes":
      return title(words.afterYes, "helper-confirm-done");
    case "doneNo":
      return title(words.afterNo, "helper-confirm-done");
    case "doneStopped":
      return (
        <>
          {title(words.stoppedTitle, "helper-confirm-done")}
          <p className={nf.nfLine}>{phase.person ? words.stoppedLine(phase.person) : words.stoppedLineNoName}</p>
        </>
      );
    case "expired":
    case "broken":
      return (
        <>
          {title(words.expiredTitle)}
          <p className={nf.nfLine}>{words.expiredLine}</p>
        </>
      );
  }
}
