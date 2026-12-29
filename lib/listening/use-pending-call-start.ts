"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clearStartIntent } from "./start-intent";

/** A permission answer belongs to the page and press that requested it. */
export function usePendingCallStart() {
  const attempt = useRef<symbol | null>(null);
  const accepted = useRef<symbol | null>(null);
  const recoveryTimer = useRef<number | undefined>(undefined);
  const [pending, setPending] = useState(false);

  const release = useCallback((press: symbol, clearIntent = true) => {
    if (attempt.current !== press) return false;
    window.clearTimeout(recoveryTimer.current);
    recoveryTimer.current = undefined;
    if (clearIntent && accepted.current === press) clearStartIntent();
    attempt.current = null;
    accepted.current = null;
    setPending(false);
    return true;
  }, []);
  const cancel = useCallback(() => {
    if (attempt.current) release(attempt.current);
    // A timeout may already have released the button while leaving its
    // one-shot intent for a slow arrival. An explicit departure spends it.
    clearStartIntent();
  }, [release]);

  useEffect(() => {
    const onLink = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      // A new direction invalidates the old permission, even if the browser
      // never leaves the page. Another start can still be pressed here.
      cancel();
    };
    const onPageHide = () => {
      // A successful full-document navigation may still need its intent on
      // the next page. A cached return to this entry page spends it below.
      if (attempt.current) release(attempt.current, false);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) clearStartIntent();
    };
    document.addEventListener("click", onLink, true);
    window.addEventListener("popstate", cancel);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearTimeout(recoveryTimer.current);
      attempt.current = null;
      accepted.current = null;
      document.removeEventListener("click", onLink, true);
      window.removeEventListener("popstate", cancel);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [cancel, release]);

  const begin = () => {
    if (attempt.current) return null;
    // A new intentional press supersedes any authorization retained after
    // an earlier timed-out navigation, even if this new probe is denied.
    clearStartIntent();
    const press = Symbol();
    attempt.current = press;
    setPending(true);
    return press;
  };
  const finish = (press: symbol) => release(press);
  const accept = (press: symbol, navigate: () => void) => {
    if (attempt.current !== press || accepted.current === press) return false;
    accepted.current = press;
    // Next can suspend forever after a failed full-navigation fallback,
    // especially in browsers without a navigation error event. Release the
    // press after ten seconds but retain its intent for a slow arrival.
    recoveryTimer.current = window.setTimeout(() => release(press, false), 10_000);
    try {
      navigate();
      return true;
    } catch {
      // A synchronous navigation error is a known failure.
      release(press);
      return false;
    }
  };

  return { begin, finish, accept, cancel, pending };
}
