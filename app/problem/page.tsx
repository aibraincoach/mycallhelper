import { Suspense } from "react";
import { ProblemScreen } from "./ProblemScreen";

// useSearchParams() needs a Suspense boundary for the production build.
export default function ProblemPage() {
  return (
    <Suspense fallback={null}>
      <ProblemScreen />
    </Suspense>
  );
}
