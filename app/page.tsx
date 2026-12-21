import type { Metadata } from "next";
import { WelcomeScreen } from "@/app/welcome/WelcomeScreen";

// The root address is always the front page. My calls lives at /my-calls.
export const metadata: Metadata = { title: { absolute: "Welcome · My Call Helper" } };

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const params = await searchParams;
  return <WelcomeScreen editMode={params?.mode === "edit"} />;
}
