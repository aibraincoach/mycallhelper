import type { Metadata } from "next";
import { PrivacyPage } from "./PrivacyPage";

export const metadata: Metadata = { title: "Privacy" };

export default async function Page({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams;
  return <PrivacyPage requested={lang === "en" || lang === "fr" ? lang : undefined} />;
}
