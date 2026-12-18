import type { Metadata } from "next";
import { MyCallsScreen } from "@/app/my-calls/MyCallsScreen";

// Slice 25 (issue 104): the page title names the screen.
// The root page is outside the layout's title template, so its full title is spelled out.
export const metadata: Metadata = { title: { absolute: "My calls · My Call Helper" } };

export default function MyCallsPage() {
  return <MyCallsScreen />;
}