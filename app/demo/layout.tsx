import type { Metadata } from "next";
import type { ReactNode } from "react";

// Slice 25 (issue 104): the page title names the screen. The demo page
// is a client component, so its title lives here.
export const metadata: Metadata = { title: "Sample call" };

export default function DemoLayout({ children }: { children: ReactNode }) {
  return children;
}
