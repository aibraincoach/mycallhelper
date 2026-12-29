"use client";

import { useCallback, useEffect, useRef } from "react";

/** A permission answer belongs to the page and press that requested it. */
export function usePendingCallStart() {
  const attempt = useRef<symbol | null>(null);
  const departing = useRef(false);
  const cancel = useCallback(() => {
    attempt.current = null;
    departing.current = true;
  }, []);

  useEffect(() => {
    departing.current = false;
    const onLink = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === location.pathname && url.search === location.search) {
        // The app-name link on the front page may point to the same page.
        // Cancel this press, but permit another one if the user remains here.
        if (url.hash === location.hash) attempt.current = null;
        return;
      }
      cancel();
    };
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) departing.current = false;
    };
    document.addEventListener("click", onLink, true);
    window.addEventListener("popstate", cancel);
    window.addEventListener("pagehide", cancel);
    window.addEventListener("pageshow", onRestore);
    return () => {
      cancel();
      document.removeEventListener("click", onLink, true);
      window.removeEventListener("popstate", cancel);
      window.removeEventListener("pagehide", cancel);
      window.removeEventListener("pageshow", onRestore);
    };
  }, [cancel]);

  const begin = () => {
    if (departing.current || attempt.current) return null;
    const press = Symbol();
    attempt.current = press;
    return press;
  };
  const finish = (press: symbol) => {
    if (attempt.current !== press || departing.current) return false;
    attempt.current = null;
    return true;
  };

  return { begin, finish, cancel };
}
