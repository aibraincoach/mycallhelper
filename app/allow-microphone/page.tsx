import type { Metadata } from "next";
import { AllowMicrophoneScreen } from "./AllowMicrophoneScreen";

export const metadata: Metadata = { title: "Let me hear the call." };

export default async function AllowMicrophonePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  return <AllowMicrophoneScreen notNowHref={from === "front" ? "/" : "/my-calls"} />;
}
