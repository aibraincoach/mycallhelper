import { createHash, timingSafeEqual } from "node:crypto";

const PERMIT_HASH = "ac9265d785c1dcbee4ee3437b052997e399faaf0256e5cb03fe8425d67bfac45";
const EXPIRES_AT = 1798993114337;
let testPermit: { hash: string; expiresAt: number; used: boolean } | undefined;
let used = false;

export function checkPermit(value: unknown, now = Date.now()): boolean {
  const hash = testPermit?.hash ?? PERMIT_HASH;
  const expiresAt = testPermit?.expiresAt ?? EXPIRES_AT;
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/i.test(value) || !/^[0-9a-f]{64}$/i.test(hash) || now >= expiresAt) return false;
  return timingSafeEqual(createHash("sha256").update(value).digest(), Buffer.from(hash,"hex"));
}

export function permitUsed(): boolean { return testPermit?.used ?? used; }
export function usePermit(): void {
  if (testPermit) testPermit.used = true;
  else used = true;
}

export function setPermitForTests(hash: string, expiresAt: number): () => void {
  if (process.env.NODE_ENV === "production") throw new Error("Test only");
  const previous = testPermit;
  testPermit = {hash,expiresAt,used:false};
  return () => { testPermit = previous; };
}
