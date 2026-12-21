import type { Metadata } from "next";
import { MyCallsScreen } from "./MyCallsScreen";

// Slice 25 (issue 104): the page title names the screen.
// The route is outside the layout's title template for the root page's full title.
export const metadata: Metadata = { title: { absolute: "My calls · My Call Helper" } };

export default function MyCallsPage() {
  return <MyCallsScreen />;
}
