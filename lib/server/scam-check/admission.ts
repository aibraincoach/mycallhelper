import type { AdmissionContext } from "../deploy-gate/admission-context";
import { ASTRA_CHECK_MAX_OUTPUT_TOKENS, ASTRA_SUMMARY_MAX_OUTPUT_TOKENS, checkSystemText, summarySystemText, type Usage, type CheckLang } from "./service";
import { CHECK_JSON_SCHEMA, SUMMARY_JSON_SCHEMA } from "./contracts";
import type { Level } from "./rules";

/** Prices in millionths of USD per token, input 8 and output 40. Reserve UTF-8 bytes
 * of prompt, input, schema and fixed request overhead as an upper bound on input tokens. */
export function astraReservation(kind:"check"|"summary",text:string,lang?:CheckLang,lastLevel?:Level):bigint {
  const prompt=kind==="check"?checkSystemText(lang):summarySystemText(lang);
  const user=JSON.stringify(kind==="check"?{text,last_level:lastLevel}:{text});
  const schema=JSON.stringify(kind==="check"?CHECK_JSON_SCHEMA:SUMMARY_JSON_SCHEMA);
  return BigInt(Buffer.byteLength(prompt)+Buffer.byteLength(user)+Buffer.byteLength(schema)+1024)*8n + BigInt(kind==="check"?ASTRA_CHECK_MAX_OUTPUT_TOKENS:ASTRA_SUMMARY_MAX_OUTPUT_TOKENS)*40n;
}
export function astraActualUsage(usage:Usage|undefined):bigint|undefined {
  if(!usage || !Number.isSafeInteger(usage.inputTokens) || usage.inputTokens<0 || !Number.isSafeInteger(usage.outputTokens) || usage.outputTokens<0)return undefined;
  return BigInt(usage.inputTokens)*8n+BigInt(usage.outputTokens)*40n;
}
export async function admitNexus(context:AdmissionContext|undefined,kind:"check"|"summary",validPass?:boolean):Promise<boolean> {
  return !context || context.mode==="off" || await context.reserve("nexus",kind,"nexus",1n,validPass) === "granted";
}
export async function admitAstra(context:AdmissionContext|undefined,kind:"check"|"summary",text:string,lang?:CheckLang,lastLevel?:Level,validPass?:boolean):Promise<boolean> {
  if(!context || context.mode==="off")return true;
  let units:bigint;
  try { units=astraReservation(kind,text,lang,lastLevel); } catch { return false; }
  context.resetWaitBudget(validPass ? 500 : 2000);
  const decision=await context.reserve("astra",kind==="check"?"check_astra":"summary_astra",kind==="check"?"astra":"astra_summary",units);
  return decision==="granted" || (decision==="unavailable" && !!validPass);
}
export async function settleAstra(context:AdmissionContext|undefined,usage:Usage|undefined,providerStatus?:number):Promise<void> {
  if(!context || context.mode==="off")return;
  const operation=context.operation("astra"), actual=providerStatus !== undefined && providerStatus >= 400 && providerStatus < 500 ? 0n : astraActualUsage(usage);
  if(operation && actual!==undefined)await context.settle(operation,actual,true);
}
