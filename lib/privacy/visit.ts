// The server sets only the memory-only policy, never a country or region.
export const NOTICE_ACK_KEY = "mch.privacyNotice";
export const NOTICE_VERSION = "1";
export const NOTICE_ACK = `${NOTICE_VERSION}:yes`;

export function privacyMemoryOnly(): boolean {
  return typeof document !== "undefined" && document.documentElement.hasAttribute("data-privacy-ephemeral");
}

export function privacyNoticeShowing(): boolean {
  return typeof document !== "undefined" && document.documentElement.hasAttribute("data-privacy-panel");
}

let wakeTipShown = false;
export function claimWakeTip(): boolean {
  if (privacyMemoryOnly()) {
    if (wakeTipShown) return false;
    wakeTipShown = true;
    return true;
  }
  try {
    if (localStorage.getItem("mch.wakeLockTipShown")) return false;
    localStorage.setItem("mch.wakeLockTipShown", "1");
    return true;
  } catch { return false; }
}
