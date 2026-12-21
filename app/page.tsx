import type { Metadata } from "next";
import { FrontPage } from "@/app/welcome/FrontPage";
import { WelcomeScreen } from "@/app/welcome/WelcomeScreen";

// The root address is always the front page: the product overview (what My Call Helper is,
// what it does, why it matters, how it works, privacy), then the way into the app.
// My calls lives at /my-calls. The short one-screen start stays at /welcome.
export const metadata: Metadata = { title: { absolute: "Welcome · My Call Helper" } };

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const params = await searchParams;
  if (params?.mode === "edit") return <WelcomeScreen editMode />;
  return <FrontPage />;
}
