import type { Metadata } from "next";
import { WelcomeScreen } from "./WelcomeScreen";

// Slice 25 (issue 104): the page title names the screen.
export const metadata: Metadata = { title: "Welcome" };

export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const params = await searchParams;
  return <WelcomeScreen editMode={params?.mode === "edit"} />;
}
