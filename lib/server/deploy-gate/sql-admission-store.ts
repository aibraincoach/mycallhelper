import {
  AdmissionBusyError, AdmissionUnknownError, type AdmissionCallOptions, type AdmissionPolicy, type AdmissionStore,
  type Decision, type FreeAdmission, type OpaqueKey, type PaidAdmission, validatePolicy,
} from "./admission-store";

export type SqlStatement = { text: string; values: readonly (string | number)[] };
type SqlRow = Record<string, unknown>;
export interface AdmissionSqlClient {
  /** Execute all statements in one transaction, without driver retries.
   * Only report rollbackCode when PostgreSQL positively confirmed rollback. */
  batch(statements: readonly SqlStatement[], options: { deadline: number }): Promise<readonly (readonly SqlRow[])[]>;
}
type Timing = { now: () => number; random: () => number; wait: (ms: number) => Promise<void> };
const defaultTiming: Timing = {
  now: Date.now, random: Math.random, wait: ms => new Promise(resolve => setTimeout(resolve,ms)),
};
const retryable = new Set(["55P03","40P01","40001"]);
const decisions = new Set<unknown>(["granted","denied","duplicate","unavailable"]);
const statement = (text: string, values: SqlStatement["values"]): SqlStatement => ({text,values});

export class SqlAdmissionStore implements AdmissionStore {
  constructor(readonly policy: AdmissionPolicy, private readonly client: AdmissionSqlClient, private readonly timing: Timing = defaultTiming) {
    // Before activation, compare this configured policy with database policy rows.
    validatePolicy(policy);
  }

  private async call<T>(query: SqlStatement, parse: (value: unknown) => T, unavailable: T,
    options: AdmissionCallOptions | undefined, settling = false): Promise<T> {
    const {now,random,wait}=this.timing;
    const deadline=options?.deadline ?? now()+2000;
    const background=settling && options?.background === true;
    const retryLimit=options?.retryLimit ?? (background ? 2 : 1);
    let tries=0;
    for (;;) {
      const remaining=Math.floor(deadline-now()-50);
      if(remaining<=0)return unavailable;
      tries++;
      try {
        const rows=await this.client.batch([
          statement("SELECT set_config('statement_timeout', $1, true)",[String(remaining)]),query,
        ],{deadline});
        if(now()>=deadline)throw new AdmissionUnknownError();
        if(rows.length!==2||rows[1].length!==1)throw new AdmissionUnknownError();
        return parse(rows[1][0].decision);
      } catch(error) {
        const code=(error as {rollbackCode?:unknown}|null)?.rollbackCode;
        if(typeof code!=="string"||!retryable.has(code))throw new AdmissionUnknownError();
        const delay=background ? 100+Math.floor(random()*200) : 20+Math.floor(random()*60);
        if(tries>retryLimit||deadline-now()-delay<300)throw new AdmissionBusyError(tries);
        await wait(delay);
        if(deadline-now()<300)throw new AdmissionBusyError(tries);
      }
    }
  }

  admit(request: FreeAdmission, options?: AdmissionCallOptions): Promise<Decision> {
    return this.call(statement("SELECT mch_admission.admit($1::mch_admission.opaque_key,$2::mch_admission.route,$3::mch_admission.opaque_key,$4::mch_admission.opaque_key) AS decision",
      [request.operation,request.route,request.ip,request.token]),value=>{if(!decisions.has(value))throw new AdmissionUnknownError();return value as Decision;},"unavailable",options);
  }

  reserve(request: PaidAdmission, options?: AdmissionCallOptions): Promise<Decision> {
    return this.call(statement("SELECT mch_admission.reserve($1::mch_admission.opaque_key,$2::mch_admission.route,$3::mch_admission.provider,$4::bigint) AS decision",
      [request.operation,request.kind,request.provider,String(request.units)]),value=>{if(!decisions.has(value))throw new AdmissionUnknownError();return value as Decision;},"unavailable",options);
  }

  settle(operation: OpaqueKey, actual: bigint, options?: AdmissionCallOptions): Promise<boolean> {
    return this.call(statement("SELECT mch_admission.settle($1::mch_admission.opaque_key,$2::bigint) AS decision",
      [operation,String(actual)]),value=>{if(typeof value!=="boolean")throw new AdmissionUnknownError();return value;},false,options,true);
  }
}
