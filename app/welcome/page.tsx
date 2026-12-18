import type { Metadata } from "next";
import { Suspense } from "react";
import { WelcomeScreen } from "./WelcomeScreen";

// Slice 25 (issue 104): the page title names the screen.
export const metadata: Metadata = { title: "Welcome" };

// useSearchParams() inside WelcomeScreen needs a Suspense boundary, or the
// production build fails.
export default function WelcomePage() {
  return (
    <Suspense fallback={null}>
      <WelcomeScreen />
    </Suspense>
  );
}
