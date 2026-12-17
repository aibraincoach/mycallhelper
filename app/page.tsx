import type { Metadata } from "next";
import { MyCallsScreen } from "@/app/my-calls/MyCallsScreen";

// Slice 25 (issue 104): the page title names the screen.
export const metadata: Metadata = { title: "My calls" };

export default function MyCallsPage() {
  return <MyCallsScreen />;
}