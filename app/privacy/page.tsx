import type { Metadata } from "next";
import { PrivacyPage } from "./PrivacyPage";

export const metadata: Metadata = { title: "Privacy" };

export default async function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams;
  return <PrivacyPage requested={notice === "en" || notice === "fr" ? notice : undefined} />;
}
