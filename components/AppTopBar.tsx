"use client";

import { useLayoutEffect, useState } from "react";
import { cleanPath } from "@/lib/route-path";
import { usePathname } from "next/navigation";
import { clearStartIntent } from "@/lib/listening/start-intent";
import { TopBar } from "./v5/TopBar";

export function AppTopBar() {
  const pathname = cleanPath(usePathname());
  const [privatePanel, setPrivatePanel] = useState(false);
  useLayoutEffect(() => {
    // A retained start intent is only for the listening destination. A
    // fresh document or an in-app route to anywhere else spends it.
    if (pathname !== "/listening") clearStartIntent();
  }, [pathname]);
  useLayoutEffect(() => {
    const update = () => setPrivatePanel(pathname === "/ops/alarms" && !!document.querySelector("[data-alarm-panel]"));
    update();
    if (pathname !== "/ops/alarms") return;
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);
  return <TopBar privatePanel={privatePanel} />;
}
