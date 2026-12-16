"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Public entry for README / Product Hunt: starts the §9 sample through the real path. */
export default function DemoEntryPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/listening?demoSample=1");
  }, [router]);
  return null;
}