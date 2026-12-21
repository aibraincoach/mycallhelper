import type { Metadata } from "next";
import { MyCallsScreen } from "./MyCallsScreen";

// Slice 25 (issue 104): the page title names the screen (layout template adds "· My Call Helper").
export const metadata: Metadata = { title: "My calls" };

export default function MyCallsPage() {
  return <MyCallsScreen />;
}
