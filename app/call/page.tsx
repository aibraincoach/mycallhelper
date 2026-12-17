import type { Metadata } from "next";
import { Suspense } from "react";
import { CallScreen } from "./CallScreen";

// Slice 25 (issue 104): the page title names the screen.
export const metadata: Metadata = { title: "Call summary" };

export default function CallPage() {
  return (
    <Suspense fallback={null}>
      <CallScreen />
    </Suspense>
  );
}
