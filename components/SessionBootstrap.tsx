"use client";

import { useEffect } from "react";
import { ensureSession } from "@/lib/session/client";

/** Loads the deploy-gate session token as soon as the shell mounts. */
export function SessionBootstrap() {
  useEffect(() => {
    // The first paid route retries the mint; a failed prefetch must not be an uncaught rejection.
    void ensureSession().catch(() => {});
  }, []);
  return null;
}