"use client";

/**
 * Issue 328 PR (2): the helper's own answer page. The invite and call emails
 * link here with the token after "#" (`#t=...&a=agree|stop`), so the token
 * never reaches a server log. Opening the link sends nothing: only a press
 * POSTs the token to /api/helper-email/confirm. The names in the link are
 * shown through sanitizePersonFirstName; the server checks the token itself.
 * Works in a browser that never opened the app: nothing stored, the session
 * pass for the POST is minted on the press.
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/react";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";
import { sessionFetch } from "@/lib/session/client";
import type { Messages } from "@/lib/i18n";
import nf from "../../not-found.module.css";
import styles from "./confirm.module.css";

const CONFIRM_ROUTE = "/api/helper-email/confirm";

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

function decodePayload(token: string): { personFirstName?: unknown } | null {
  const part = token.split(".")[0] ?? "";
  if (!part) return null;
  const padded = part.replace(/-/g, "+").replace(/_/g, "/");
  const quarters = padded.length % 4 === 0 ? padded : padded + "=".repeat(4 - (padded.length % 4));
  try {
    const binary = atob(quarters);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as { personFirstName?: unknown };
  } catch {
    return null;
  }
}

function readLink(): Link | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const token = params.get("t") ?? "";
  const ask = params.get("a");
  if (!token || (ask !== "agree" && ask !== "stop")) return null;
  const payload = decodePayload(token);
  if (!payload) return null;
  return { token, ask, person: sanitizePersonFirstName(payload.personFirstName) };
}

export default function HelperConfirmPage() {
  const t = useT();
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const link = useRef<Link | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    link.current = readLink();
    setPhase(link.current ? { name: "ask", ask: link.current.ask } : { name: "broken" });
  }, []);

  async function press(action: AskAction) {
    const current = link.current;
    if (!current || busy.current) return;
    // One press only: the buttons disable at once, and the guard below holds
    // while the answer travels.
    busy.current = true;
    setPhase({ name: "sending", ask: current.ask, action });
    let response: Response | null = null;
    try {
      response = await sessionFetch(CONFIRM_ROUTE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: current.token, action }),
      });
    } catch {
      response = null;
    }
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
      <section className={nf.nfHero}>
        <ConfirmBody phase={phase} person={person} words={t.helperConfirm} onPress={press} onRetry={retry} />
      </section>
    </div>
  );
}

function ConfirmBody({
  phase,
  person,
  words,
  onPress,
  onRetry,
}: {
  phase: Phase;
  person: string | null;
  words: Messages["helperConfirm"];
  onPress: (action: AskAction) => void;
  onRetry: () => void;
}) {
  switch (phase.name) {
    case "loading":
      return null;
    case "ask":
    case "sending":
    case "failed": {
      const sending = phase.name === "sending";
      const failed = phase.name === "failed";
      if (phase.ask === "stop") {
        return (
          <>
            <h1 className={nf.nfTitle}>{words.stopTitle}</h1>
            <p className={nf.nfLine}>{person ? words.stopLine(person) : words.stopLineNoName}</p>
            {failed && <p className={styles.hcFailed} role="alert" data-testid="helper-confirm-failed">{words.failedLine}</p>}
            <button
              type="button"
              className={nf.nfButton}
              disabled={sending}
              aria-busy={sending}
              data-testid="helper-confirm-stop"
              onClick={() => onPress("stop")}
            >
              {words.stopButton}
            </button>
            {failed && (
              <button type="button" className={nf.nfButton} data-testid="helper-confirm-retry" onClick={onRetry}>
                {words.tryAgain}
              </button>
            )}
          </>
        );
      }
      return (
        <>
          <h1 className={nf.nfTitle}>{person ? words.agreeTitle(person) : words.agreeTitleNoName}</h1>
          <p className={nf.nfLine}>{person ? words.agreeLine(person) : words.agreeLineNoName}</p>
          {failed && <p className={styles.hcFailed} role="alert" data-testid="helper-confirm-failed">{words.failedLine}</p>}
          <div className={styles.hcRow}>
            <button
              type="button"
              className={nf.nfButton}
              disabled={sending}
              aria-busy={sending}
              data-testid="helper-confirm-yes"
              onClick={() => onPress("agree")}
            >
              {words.yesButton}
            </button>
            <button
              type="button"
              className={styles.hcSecondary}
              disabled={sending}
              data-testid="helper-confirm-no"
              onClick={() => onPress("stop")}
            >
              {words.noButton}
            </button>
          </div>
          {failed && (
            <button type="button" className={nf.nfButton} data-testid="helper-confirm-retry" onClick={onRetry}>
              {words.tryAgain}
            </button>
          )}
        </>
      );
    }
    case "doneYes":
      return <h1 className={nf.nfTitle} data-testid="helper-confirm-done">{words.afterYes}</h1>;
    case "doneNo":
      return <h1 className={nf.nfTitle} data-testid="helper-confirm-done">{words.afterNo}</h1>;
    case "doneStopped":
      return (
        <>
          <h1 className={nf.nfTitle} data-testid="helper-confirm-done">{words.stoppedTitle}</h1>
          <p className={nf.nfLine}>{phase.person ? words.stoppedLine(phase.person) : words.stoppedLineNoName}</p>
        </>
      );
    case "expired":
    case "broken":
      return (
        <>
          <h1 className={nf.nfTitle}>{words.expiredTitle}</h1>
          <p className={nf.nfLine}>{words.expiredLine}</p>
        </>
      );
  }
}
