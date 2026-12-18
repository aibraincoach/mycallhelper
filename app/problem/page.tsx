import type { Metadata } from "next";
import { Suspense } from "react";
import { ProblemScreen } from "./ProblemScreen";

// Slice 25 (issue 104): the page title names the screen.
export const metadata: Metadata = { title: "When something goes wrong" };

// useSearchParams() needs a Suspense boundary for the production build.
export default function ProblemPage() {
  return (
    <Suspense fallback={null}>
      <ProblemScreen />
    </Suspense>
  );
}
