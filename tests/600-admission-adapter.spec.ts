import { expect, test } from "@playwright/test";
import { SqlAdmissionStore, type AdmissionSqlClient, type SqlStatement } from "../lib/server/deploy-gate/sql-admission-store";
import { AdmissionBusyError, type AdmissionPolicy } from "../lib/server/deploy-gate/admission-store";

const rate={limit:3,windowMs:1000};
const policy:AdmissionPolicy={
  rates:{check:rate,summary:rate,transcription_secret:rate,helper_email:rate,helper_invite:rate,helper_confirm:rate,helper_status:rate},
  hourly:{check:3,check_astra:3,summary:3,summary_astra:3,transcription_secret:3,helper_email:3,helper_invite:3,helper_confirm:3,helper_status:3},
  daily:{nexus:10n,astra:10n,astra_summary:10n,openai:10n,resend:10n},
};
const request={operation:"a".repeat(64),kind:"check" as const,provider:"nexus" as const,units:1n};
function fixture(outcomes: Array<string|boolean|Error|{rollbackCode:string}|null>) {
  let time=0;
  const batches: Array<readonly SqlStatement[]>=[];
  const waits:number[]=[];
  const client:AdmissionSqlClient={batch:async statements=>{
    batches.push(statements);
    const outcome=outcomes.shift();
    if(outcome instanceof Error)throw outcome;
    if(outcome&&typeof outcome==="object")throw outcome;
    if(outcome===null)return [[],[]];
    return [[],[{decision:outcome}]];
  }};
  const store=new SqlAdmissionStore(policy,client,{now:()=>time,random:()=>0.5,wait:async ms=>{waits.push(ms);time+=ms;}});
  return {store,batches,waits};
}
for(const rollbackCode of ["55P03","40P01","40001"]){
  test(`shared admission adapter retries confirmed rollback ${rollbackCode}`,async()=>{
    const {store,batches,waits}=fixture([{rollbackCode},"granted"]);
    expect(await store.reserve(request,{deadline:2000})).toBe("granted");
    expect(batches).toHaveLength(2);
    expect(batches[0][1]).toEqual(batches[1][1]);
    expect(waits).toEqual([50]);
    expect(batches[0][0].values).toEqual(["1950"]);
    expect(batches[1][0].values).toEqual(["1900"]);
  });
}
test("shared admission adapter reports repeated busy without a third attempt",async()=>{
  const {store,batches}=fixture([{rollbackCode:"55P03"},{rollbackCode:"55P03"},"granted"]);
  await expect(store.reserve(request,{deadline:2000})).rejects.toBeInstanceOf(AdmissionBusyError);
  expect(batches).toHaveLength(2);
});
for(const [index,outcome] of [{rollbackCode:"57014"},{rollbackCode:"08006"},new Error("private"),"denied","duplicate","unavailable","unknown",null].entries()){
  test(`shared admission adapter does not retry outcome ${index}`,async()=>{
    const {store,batches}=fixture([outcome,"granted"]);
    const result=await store.reserve(request,{deadline:2000}).catch(()=>"unavailable");
    expect(["denied","duplicate","unavailable"]).toContain(result);
    expect(batches).toHaveLength(1);
  });
}
test("shared admission adapter honors the remaining budget after pause",async()=>{
  const {store,batches}=fixture([{rollbackCode:"55P03"},"granted"]);
  await expect(store.reserve(request,{deadline:349})).rejects.toBeInstanceOf(AdmissionBusyError);
  expect(batches).toHaveLength(1);
  const expired=fixture(["granted"]);
  expect(await expired.store.reserve(request,{deadline:50})).toBe("unavailable");
  expect(expired.batches).toHaveLength(0);
});
test("shared admission adapter background settlement stays bounded and reuses arguments",async()=>{
  const {store,batches,waits}=fixture([{rollbackCode:"55P03"},{rollbackCode:"40001"},true]);
  expect(await store.settle(request.operation,1n,{deadline:3000,background:true})).toBe(true);
  expect(batches).toHaveLength(3);
  expect(batches[0][1]).toEqual(batches[2][1]);
  expect(waits).toEqual([200,200]);
});
