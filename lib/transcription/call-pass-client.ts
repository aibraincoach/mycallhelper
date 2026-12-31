const KEY = "mch.admissionCallPass.";
export function rememberCallPass(callId: string, pass: string): void {
  try {
    const now=Date.now();
    for(let i=sessionStorage.length-1;i>=0;i--){
      const key=sessionStorage.key(i);
      if(!key?.startsWith(KEY))continue;
      try { if(!(JSON.parse(sessionStorage.getItem(key) ?? "null")?.until > now))sessionStorage.removeItem(key); }
      catch { sessionStorage.removeItem(key); }
    }
    sessionStorage.setItem(KEY + callId, JSON.stringify({pass, until:now+60*60*1000}));
  } catch {}
}
export function callPassHeaders(callId?: string): Record<string,string> {
  if (!callId) return {};
  try {
    const value=JSON.parse(sessionStorage.getItem(KEY+callId) ?? "null");
    if (value && typeof value.pass === "string" && value.until > Date.now()) return { "x-mch-call-pass":value.pass };
    sessionStorage.removeItem(KEY+callId);
  } catch {}
  return {};
}
