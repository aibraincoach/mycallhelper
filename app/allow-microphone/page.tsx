import type { Metadata } from "next";
import { AllowMicrophoneScreen } from "./AllowMicrophoneScreen";

// Slice 25 (issue 104): the page title names the screen.
export const metadata: Metadata = { title: "One more step" };

export default function AllowMicrophonePage() {
  return <AllowMicrophoneScreen />;
}