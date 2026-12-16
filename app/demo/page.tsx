"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { markDemoSamplePending } from "@/lib/listening/demo-flag";

/** Public entry for README / Product Hunt: starts the §9 sample through the real path. */
export default function DemoEntryPage() {
  const router = useRouter();
  useEffect(() => {
    markDemoSamplePending();
    router.replace("/listening?demoSample=1");
  }, [router]);
  return null;
}