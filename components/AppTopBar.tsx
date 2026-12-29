"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { clearStartIntent } from "@/lib/listening/start-intent";
import { TopBar } from "./v5/TopBar";

export function AppTopBar() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    // A retained start intent is only for the listening destination. A
    // fresh document or an in-app route to anywhere else spends it.
    if (pathname !== "/listening") clearStartIntent();
  }, [pathname]);
  return <TopBar />;
}
