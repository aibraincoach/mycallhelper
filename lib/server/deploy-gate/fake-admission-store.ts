import { type AdmissionPolicy, type AdmissionStore, type Decision, type FreeAdmission, type PaidAdmission, FREE_ROUTES, validKey, validPaid, validatePolicy } from "./admission-store";

type Receipt = { at: number; paid?: PaidAdmission; settled?: true };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// The fake uses the same bounded receipt lifetime as the migration; tests supply the clock.
const RECEIPT_TTL = 30 * DAY;

export class FakeAdmissionStore implements AdmissionStore {
  private readonly windows = new Map<string, number[]>();
  private readonly hours = new Map<string, number>();
  private readonly days = new Map<string, bigint>();
  private readonly receipts = new Map<string, Receipt>();

  readonly policy: AdmissionPolicy;
  constructor(policy: AdmissionPolicy, private readonly clock = Date.now) {
    validatePolicy(policy);
    const rates = Object.fromEntries(FREE_ROUTES.map(route => [route, Object.freeze({...policy.rates[route]})])) as AdmissionPolicy["rates"];
    this.policy = Object.freeze({ rates: Object.freeze(rates), hourly: Object.freeze({...policy.hourly}), daily: Object.freeze({...policy.daily}) });
  }

  async admit(request: FreeAdmission): Promise<Decision> {
    if (!FREE_ROUTES.includes(request.route)) return "denied";
    const policy = this.policy.rates[request.route];
    if (!policy || !validKey(request.operation) || !validKey(request.ip) || !validKey(request.token)) return "denied";
    const now = this.clock();
    if (this.receipts.has(request.operation)) return "duplicate";
    const keys = [`${request.route}:ip:${request.ip}`, `${request.route}:token:${request.token}`];
    const windows = keys.map(key => (this.windows.get(key) ?? []).filter(at => at > now - policy.windowMs));
    if (windows.some(window => window.length >= policy.limit)) return "denied";
    keys.forEach((key, index) => this.windows.set(key, [...windows[index], now]));
    this.receipts.set(request.operation, { at: now });
    return "granted";
  }

  async reserve(request: PaidAdmission): Promise<Decision> {
    if (!validPaid(request)) return "denied";
    const now = this.clock();
    if (this.receipts.has(request.operation)) return "duplicate";
    const hour = `${request.kind}:${Math.floor(now / HOUR)}`;
    const day = `${request.provider}:${Math.floor(now / DAY)}`;
    const count = this.hours.get(hour) ?? 0;
    const reserved = this.days.get(day) ?? 0n;
    if (count >= this.policy.hourly[request.kind] || request.units > this.policy.daily[request.provider] - reserved) return "denied";
    this.hours.set(hour, count + 1);
    this.days.set(day, reserved + request.units);
    this.receipts.set(request.operation, { at: now, paid: { ...request } });
    return "granted";
  }

  async settle(operation: string, actual: bigint): Promise<boolean> {
    const receipt = this.receipts.get(operation);
    if (!receipt?.paid || receipt.settled || actual < 0n) return false;
    const ceiling = receipt.paid.kind === "transcription_secret" ? receipt.paid.units * 3n : receipt.paid.units;
    if (actual > ceiling) return false;
    const day = `${receipt.paid.provider}:${Math.floor(receipt.at / DAY)}`;
    const reserved = this.days.get(day);
    if (reserved === undefined) return false;
    this.days.set(day, reserved - (receipt.paid.units - actual));
    receipt.settled = true;
    return true;
  }

  prune(): void {
    const now = this.clock();
    const longest = Math.max(...Object.values(this.policy.rates).map(rate => rate.windowMs));
    for (const [key, entries] of this.windows) {
      const remaining = entries.filter(at => at > now - longest);
      if (remaining.length) this.windows.set(key, remaining); else this.windows.delete(key);
    }
    for (const key of this.hours.keys()) if (Number(key.split(":")[1]) < Math.floor((now - 2 * DAY) / HOUR)) this.hours.delete(key);
    for (const key of this.days.keys()) if (Number(key.split(":")[1]) < Math.floor((now - 2 * DAY) / DAY)) this.days.delete(key);
    for (const [key, receipt] of this.receipts) if (receipt.at < now - RECEIPT_TTL) this.receipts.delete(key);
  }
}
