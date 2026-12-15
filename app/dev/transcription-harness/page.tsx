import { notFound } from "next/navigation";
import { Harness } from "./Harness";

// Dev-only measurement page for slice 04 (#3). It does not exist in a
// production build: same precedent as the test bridge in lib/db.ts.
export default function TranscriptionHarnessPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Harness />;
}
