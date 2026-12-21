"use client";

import { Suspense, useEffect, useState } from "react";
import { MyCallsScreen } from "@/app/my-calls/MyCallsScreen";
import { WelcomeScreen } from "@/app/welcome/WelcomeScreen";
import { isFirstVisitDone } from "@/lib/firstVisit";

/**
 * The root address. A first visit shows the front page directly, with the URL
 * staying "/" (no redirect). Once the first visit is done, "/" is My calls.
 */
export function HomeScreen() {
  const [screen, setScreen] = useState<"checking" | "welcome" | "home">("checking");

  useEffect(() => {
    setScreen(isFirstVisitDone() ? "home" : "welcome");
  }, []);

  if (screen === "checking") return null;
  if (screen === "welcome") {
    return (
      <Suspense fallback={null}>
        <WelcomeScreen />
      </Suspense>
    );
  }
  return <MyCallsScreen />;
}
