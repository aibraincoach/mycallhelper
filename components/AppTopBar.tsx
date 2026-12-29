"use client";

import { usePathname } from "next/navigation";
import { TopBar as LegacyTopBar } from "./TopBar";
import { TopBar } from "./v5/TopBar";

// The public helper consent page is the remaining legacy route until step 6.
export function AppTopBar() {
  const pathname = usePathname();
  return pathname === "/helper/confirm" ? <LegacyTopBar /> : <TopBar />;
}
