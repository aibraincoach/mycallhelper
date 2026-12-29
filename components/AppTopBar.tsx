"use client";

import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { TopBar as LegacyTopBar } from "./TopBar";
import { TopBar } from "./v5/TopBar";

// The former routes retain their header until their individual V5 step lands.
// The development proof exercises the shared V5 header through the normal layout.
const V5_ROUTES = new Set(["/dev/v5-base", "/listening", "/my-calls", "/call", "/allow-microphone", "/demo"]);

// The front and the temporarily unmigrated helper form share the root route.
function RootTopBar() {
  const params = useSearchParams();
  return params.get("mode") === "edit" ? <LegacyTopBar /> : <TopBar />;
}

export function AppTopBar() {
  const pathname = usePathname();
  if (pathname === "/") return <Suspense fallback={<TopBar />}><RootTopBar /></Suspense>;
  return V5_ROUTES.has(pathname) ? <TopBar /> : <LegacyTopBar />;
}
