"use client";

import { usePathname } from "next/navigation";
import { TopBar as LegacyTopBar } from "./TopBar";
import { TopBar } from "./v5/TopBar";

// The former routes retain their header until their individual V5 step lands.
// The development proof exercises the shared V5 header through the normal layout.
const V5_ROUTES = new Set(["/dev/v5-base", "/listening", "/my-calls", "/call", "/", "/allow-microphone", "/demo"]);

export function AppTopBar() {
  const pathname = usePathname();
  return V5_ROUTES.has(pathname) ? <TopBar /> : <LegacyTopBar />;
}
