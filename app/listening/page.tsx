import type { Metadata } from "next";
import { Suspense } from "react";
import { ListeningScreen } from "./ListeningScreen";

// Slice 25 (issue 104): the page title names the screen.
export const metadata: Metadata = { title: "Listening to your call" };

export default function ListeningPage() {
  return (
    <Suspense fallback={null}>
      <ListeningScreen />
    </Suspense>
  );
}
