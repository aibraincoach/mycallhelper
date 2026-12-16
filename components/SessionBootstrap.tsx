"use client";

import { useEffect } from "react";
import { ensureSession } from "@/lib/session/client";

/** Loads the deploy-gate session token as soon as the shell mounts. */
export function SessionBootstrap() {
  useEffect(() => {
    void ensureSession();
  }, []);
  return null;
}