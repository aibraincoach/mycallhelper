"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** A permission answer belongs to the page and press that requested it. */
export function usePendingCallStart() {
  const attempt = useRef<symbol | null>(null);
  const [pending, setPending] = useState(false);
  const cancel = useCallback(() => {
    if (attempt.current === null) return;
    attempt.current = null;
    setPending(false);
  }, []);

  useEffect(() => {
    const onLink = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      // The press cancels its outstanding permission even if the destination
      // is a helpline, or navigation never commits. A new press on this
      // still-mounted screen can start a fresh attempt.
      cancel();
    };
    document.addEventListener("click", onLink, true);
    window.addEventListener("popstate", cancel);
    window.addEventListener("pagehide", cancel);
    return () => {
      attempt.current = null;
      document.removeEventListener("click", onLink, true);
      window.removeEventListener("popstate", cancel);
      window.removeEventListener("pagehide", cancel);
    };
  }, [cancel]);

  const begin = () => {
    if (attempt.current) return null;
    const press = Symbol();
    attempt.current = press;
    setPending(true);
    return press;
  };
  const finish = (press: symbol) => {
    if (attempt.current !== press) return false;
    attempt.current = null;
    setPending(false);
    return true;
  };

  return { begin, finish, cancel, pending };
}
