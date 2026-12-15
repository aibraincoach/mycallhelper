import { Suspense } from "react";
import { WelcomeScreen } from "./WelcomeScreen";

// useSearchParams() inside WelcomeScreen needs a Suspense boundary, or the
// production build fails.
export default function WelcomePage() {
  return (
    <Suspense fallback={null}>
      <WelcomeScreen />
    </Suspense>
  );
}
