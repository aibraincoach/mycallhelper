import type { Metadata } from "next";
import { HelpScreen } from "./HelpScreen";

export const metadata: Metadata = {
  title: "Help",
};

export default function HelpPage() {
  return <HelpScreen />;
}
