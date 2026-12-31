import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { clientIp } from "./origin";
import { getSessionSecret } from "./session-token";
import { AdmissionBusyError, opaqueAdmissionKey, type AdmissionCallOptions, type AdmissionStore, type AdmissionProvider, type Decision } from "./admission-store";
import type { BreakerKind, PaidRouteKind } from "./paid-route-guard";

export type AdmissionMode = "off" | "count" | "on";
export const SPEECH_RESERVATION = 1_020_000n; // OpenAI millionths of a dollar, 60 minutes.
export const SPEECH_MINUTE = 17_000n;
const SPEECH_COST_MARGIN = 1.35; // margin until real numbers replace it
export function speechCost(startedAt: number, endedAt: number): bigint {
  return SPEECH_MINUTE * BigInt(Math.min(60, Math.max(1, Math.ceil((endedAt - startedAt) * SPEECH_COST_MARGIN / 60_000))));
}
const WAIT_MS = 2_000;

export function admissionMode(value = process.env.MCH_ADMISSION_MODE): AdmissionMode {
  return value === "count" || value === "on" ? value : "off";
}

/** The real adapter is intentionally absent in PR B. Tests supply an explicit store. */
let testStore: AdmissionStore | undefined;
let testSchedule: ((work: () => Promise<void>) => void) | undefined;
export function setAdmissionStoreForTests(store: AdmissionStore | undefined, schedule?: (work: () => Promise<void>) => void): void {
  testStore = store;
  testSchedule = schedule;
}

async function bounded<T>(operation: () => Promise<T>, unavailable: T, timeoutMs = WAIT_MS, onUnknown?: () => void): Promise<T> {
  if(timeoutMs <= 0)return unavailable;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation(), new Promise<T>(resolve => { timer = setTimeout(() => { onUnknown?.(); resolve(unavailable); }, timeoutMs); })]);
  } catch (error) { if (error instanceof AdmissionBusyError) throw error; onUnknown?.(); return unavailable; }
  finally { if (timer) clearTimeout(timer); }
}

export class AdmissionContext {
  private readonly requestId = randomUUID();
  private readonly secret: string | undefined;
  private readonly queue: Array<() => Promise<unknown>> = [];
  private scheduled = false;
  private deadline: number | undefined;
  private readonly unknownSteps = new Set<string>();
  outcomeUnknown(step: string): boolean {return this.unknownSteps.has(step);}
  resetWaitBudget(timeoutMs = WAIT_MS): void { this.deadline=Date.now()+timeoutMs; }
  constructor(readonly mode: AdmissionMode, private readonly store: AdmissionStore | undefined,
    private readonly route: PaidRouteKind, private readonly ip: string, private readonly token: string,
    private readonly schedule: (work: () => Promise<void>) => void = work => after(work)) {
    if (mode !== "off") {
      try { this.secret = getSessionSecret(); } catch {}
    }
  }

  operation(step: string): string | undefined {
    return this.secret && opaqueAdmissionKey(this.secret, "operation", JSON.stringify([this.route, step, this.requestId]));
  }

  private run<T>(step: string, action: (options: AdmissionCallOptions) => Promise<T>, unavailable: T, allowed: T, background: boolean): Promise<T> {
    if (this.mode === "off") return Promise.resolve(allowed);
    const deferred = background || this.mode === "count";
    if (!deferred && this.deadline === undefined) this.deadline=Date.now()+WAIT_MS;
    const work = async () => {
      const start = Date.now();
      const deadline = deferred ? start + (step === "settle" ? 3000 : WAIT_MS) : this.deadline ?? start;
      const options = {deadline,background:deferred};
      let decision = unavailable;
      this.unknownSteps.delete(step);
      try {
        if (this.store && this.secret) decision = await bounded(() => action(options), unavailable, Math.max(0,deadline-start), () => this.unknownSteps.add(step));
        console.log(JSON.stringify({event:"shared_admission",step,decision,ms:Date.now()-start,mode:this.mode}));
      } catch (error) {
        if (error instanceof AdmissionBusyError) {
          console.log(JSON.stringify({event:"shared_admission",step,decision:"busy",tries:error.tries,ms:Date.now()-start,mode:this.mode}));
          if (step === "settle" && !deferred && error.tries === 2) {
            // The awaited operation gave a definite rollback twice; queue one last attempt.
            void this.run(step, retry => action({...retry,retryLimit:0}), unavailable, allowed, true);
          }
        }
      }
      return decision;
    };
    if (deferred) {
      this.queue.push(work);
      if (!this.scheduled) {
        this.scheduled = true;
        try { this.schedule(async () => {
          for (const task of this.queue) await task();
          this.queue.length = 0;
          this.scheduled = false;
        }); } catch { this.queue.length = 0; this.scheduled = false; }
      }
      return Promise.resolve(allowed);
    }
    return work();
  }

  admit(background = false): Promise<Decision> {
    return this.run("admit", options => this.store!.admit({ route:this.route,operation:this.operation("admit")!,ip:opaqueAdmissionKey(this.secret!,"ip",this.ip),token:opaqueAdmissionKey(this.secret!,"token",this.token) }, options), "unavailable", "granted", background);
  }

  reserve(step: string, kind: BreakerKind, provider: AdmissionProvider, units: bigint, background = false): Promise<Decision> {
    return this.run(step, options => this.store!.reserve({operation:this.operation(step)!,kind,provider,units}, options), "unavailable", "granted", background);
  }

  settle(operation: string, units: bigint, background = false): Promise<boolean> {
    return this.run("settle", options => this.store!.settle(operation,units,options), false, true, background);
  }
}

export function admissionFor(request: Request, route: PaidRouteKind, tokenId: string): AdmissionContext {
  return new AdmissionContext(admissionMode(),testStore,route,clientIp(request),tokenId,testSchedule);
}
