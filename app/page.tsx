import type { Metadata } from "next";
import { Suspense } from "react";
import { WelcomeScreen } from "@/app/welcome/WelcomeScreen";

// The root address is always the front page. My calls lives at /my-calls.
export const metadata: Metadata = { title: "Welcome" };

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <WelcomeScreen />
    </Suspense>
  );
}
