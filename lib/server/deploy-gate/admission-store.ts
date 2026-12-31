import { createHmac } from "node:crypto";
import type { BreakerKind, PaidRouteKind } from "./paid-route-guard";

if (typeof window !== "undefined") throw new Error("Admission store is server-only.");

export const PROVIDERS = ["nexus", "astra", "astra_summary", "openai", "resend"] as const;
export type AdmissionProvider = typeof PROVIDERS[number];
export type OpaqueKey = string;

/** Purpose-separated stable digest; callers normalize IP/token before hashing. */
export function opaqueAdmissionKey(secret: string, purpose: "ip" | "token" | "operation", identity: string): OpaqueKey {
  if (!secret || !identity) throw new Error("Missing admission key material");
  return createHmac("sha256", secret).update(JSON.stringify(["mch-admission-v1", purpose, identity])).digest("hex");
}

export type RatePolicy = { limit: number; windowMs: number };
export type AdmissionPolicy = {
  rates: Record<PaidRouteKind, RatePolicy>;
  hourly: Record<BreakerKind, number>;
  daily: Record<AdmissionProvider, bigint>;
};

export type FreeAdmission = {
  operation: OpaqueKey;
  route: PaidRouteKind;
  ip: OpaqueKey;
  token: OpaqueKey;
};

export type PaidAdmission = {
  operation: OpaqueKey;
  kind: BreakerKind;
  provider: AdmissionProvider;
  /** Conservative upper cost, calculated by trusted server code in integer units. */
  units: bigint;
};
export type Decision = "granted" | "denied" | "duplicate" | "unavailable";

export type AdmissionCallOptions = { deadline: number; background?: boolean; retryLimit?: number };
export class AdmissionBusyError extends Error {
  constructor(readonly tries: number) { super("Admission busy"); this.name = "AdmissionBusyError"; }
}

export class AdmissionUnknownError extends Error {
  constructor() { super("Admission outcome unknown"); this.name = "AdmissionUnknownError"; }
}

export interface AdmissionStore {
  /** The policy actually enforced by this store, from private configuration. */
  readonly policy: AdmissionPolicy;
  /** Each call is one transaction. Admission, reservation and fallback attempts use distinct operation IDs. */
  admit(request: FreeAdmission, options?: AdmissionCallOptions): Promise<Decision>;
  reserve(request: PaidAdmission, options?: AdmissionCallOptions): Promise<Decision>;
  /** Only confirmed provider usage may reduce a reservation. Unknown usage stays reserved. */
  settle(operation: OpaqueKey, actual: bigint, options?: AdmissionCallOptions): Promise<boolean>;
}

const routeProviders: Record<BreakerKind, readonly AdmissionProvider[]> = {
  check: ["nexus"], check_astra: ["astra"], summary: ["nexus"], summary_astra: ["astra_summary"],
  transcription_secret: ["openai"], helper_email: ["resend"], helper_invite: ["resend"],
  helper_confirm: ["resend"], helper_status: ["resend"],
};

export const FREE_ROUTES: readonly PaidRouteKind[] = ["transcription_secret", "check", "summary", "helper_email", "helper_invite", "helper_confirm", "helper_status"];

export function validKey(key: unknown): key is OpaqueKey {
  return typeof key === "string" && /^[a-f0-9]{64}$/.test(key);
}

export function validPaid(request: PaidAdmission): boolean {
  return validKey(request.operation) && Object.hasOwn(routeProviders, request.kind) && routeProviders[request.kind].includes(request.provider)
    && typeof request.units === "bigint" && request.units >= 0n && request.units <= 9223372036854775807n;
}

export function validatePolicy(policy: AdmissionPolicy): void {
  for (const kind of Object.keys(routeProviders) as BreakerKind[]) {
    if (!Number.isSafeInteger(policy.hourly[kind]) || policy.hourly[kind] <= 0) throw new Error("Missing hourly policy");
    if (kind === "check_astra" || kind === "summary_astra") continue;
    const rate = policy.rates[kind];
    if (!rate || !Number.isSafeInteger(rate.limit) || rate.limit <= 0 ||
      !Number.isSafeInteger(rate.windowMs) || rate.windowMs <= 0) throw new Error("Missing rate policy");
  }
  for (const provider of PROVIDERS) {
    const limit = policy.daily[provider];
    if (typeof limit !== "bigint" || limit <= 0n || limit > 9223372036854775807n) throw new Error("Missing daily policy");
  }
}

/** A disabled store never changes existing local admission. Activation requires complete private policy. */
export function selectAdmissionStore(enabled: boolean, policy: AdmissionPolicy | undefined, store: AdmissionStore | undefined): AdmissionStore | undefined {
  if (!enabled) return undefined;
  if (!policy || !store) throw new Error("Shared admission requires a store and private policy");
  validatePolicy(policy);
  validatePolicy(store.policy);
  // Activation compares the requested policy with the actual store configuration.
  for (const kind of Object.keys(routeProviders) as BreakerKind[]) {
    if (policy.hourly[kind] !== store.policy.hourly[kind]) throw new Error("Admission policy mismatch");
  }
  for (const route of FREE_ROUTES) {
    if (policy.rates[route].limit !== store.policy.rates[route].limit ||
      policy.rates[route].windowMs !== store.policy.rates[route].windowMs) throw new Error("Admission policy mismatch");
  }
  for (const provider of PROVIDERS) {
    if (policy.daily[provider] !== store.policy.daily[provider]) throw new Error("Admission policy mismatch");
  }
  return store;
}

/** Shared-store decision only; existing local safeguards still apply. STOP never consults the store. */
export async function reserveNonUrgent(store: AdmissionStore | undefined, request: PaidAdmission, trigger: "stop" | "ordinary", timeoutMs: number): Promise<Decision> {
  if (trigger === "stop") return request.kind === "helper_email" && request.provider === "resend" ? "granted" : "denied";
  if (!store) return "granted";
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) return "unavailable";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      store.reserve(request, {deadline:Date.now()+timeoutMs}),
      new Promise<Decision>(resolve => { timer = setTimeout(() => resolve("unavailable"), timeoutMs); }),
    ]);
  } catch { return "unavailable"; }
  finally { if (timer) clearTimeout(timer); }
}
