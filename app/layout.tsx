import type { Metadata } from "next";
import { headers } from "next/headers";
import { privacyNoticePolicy } from "@/lib/privacy/jurisdiction";
import { PrivacyEntry, PrivacyFooter } from "@/components/PrivacyEntry";
import { NOTICE_ACK, NOTICE_ACK_KEY } from "@/lib/privacy/visit";
import "./globals.css";
import "./v5-legacy.css";
import { SessionBootstrap } from "@/components/SessionBootstrap";
import { AppTopBar } from "@/components/AppTopBar";
import { en } from "@/lib/i18n";
import { LangProvider } from "@/lib/i18n/react";
import { PressAreas } from "@/components/v5/PressAreas";
import { V5_HEADING_FIT_SCRIPT } from "@/lib/v5-heading-fit";

export const metadata: Metadata = {
  // Shared-link previews resolve their absolute URLs (og:image) against the public site.
  metadataBase: new URL("https://mycallhelper.vercel.app"),
  // Slice 25 (issue 104): each screen's title names it ("My calls · My Call Helper").
  title: { default: en.meta.title, template: `%s · ${en.meta.title}` },
  description: en.meta.description,
  openGraph: {
    type: "website",
    siteName: en.meta.title,
    title: en.meta.title,
    description: en.meta.description,
    locale: "en_CA",
  },
  twitter: {
    card: "summary_large_image",
    title: en.meta.title,
    description: en.meta.description,
  },
};

// Runs before first paint so the stored text size and contrast are in effect
// on the very first frame — no flash of the default look. Kept in step with
// lib/settings.ts (same storage key, same accepted range).
// Issue 335: this is the app's only inline script and its only dangerouslySetInnerHTML.
// The Content-Security-Policy (lib/security-headers.ts) allows it through 'unsafe-inline'.
// Do not add its hash to the policy: a hash makes browsers ignore 'unsafe-inline', which
// blocks Next's own inline scripts. Keep the string constant: no variables in it.
const NO_FLASH_SCRIPT = `(function(){try{var raw=window.localStorage.getItem("mch.settings");var s=raw?JSON.parse(raw):null;var step=s&&typeof s.textStep==="number"&&s.textStep%1===0&&s.textStep>=0&&s.textStep<=4?s.textStep:0;var contrast=s&&s.contrast==="high"?"high":"normal";var el=document.documentElement;el.setAttribute("data-text-step",String(step));el.setAttribute("data-contrast",contrast);}catch(e){document.documentElement.setAttribute("data-text-step","0");document.documentElement.setAttribute("data-contrast","normal");}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const policy = privacyNoticePolicy(requestHeaders.get("x-vercel-ip-country"), requestHeaders.get("x-vercel-ip-country-region"));
  const group = policy.kind === "notice" ? policy.group : null;
  const display = group ? { initialLanguage: group === "qc" ? "fr" as const : "en" as const, rememberOnDevice: group !== "eea" } : null;
  // Only Canadian notice groups may read the nonidentifying local acknowledgement.
  const canadianAckScript = group === "bc" || group === "qc"
    ? `(function(){try{if(localStorage.getItem("${NOTICE_ACK_KEY}")==="${NOTICE_ACK}")document.documentElement.setAttribute("data-privacy-acknowledged","");}catch(e){}})();`
    : "";
  return (
    <html lang="en" data-privacy-ephemeral={group === "eea" ? "" : undefined} suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/atkinson-hyperlegible-next-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <style id="v5-heading-fits" />
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT + canadianAckScript + V5_HEADING_FIT_SCRIPT }} />
      </head>
      <body>
        {/* Slice 49 (issue 14): the provider picks the language in the browser (English on the
            server, corrected on hydration, with <html lang>); it renders no markup. */}
        <LangProvider>
          <SessionBootstrap />
          <PrivacyEntry policy={display} header={<AppTopBar />}>
            <PressAreas />
            <main className="page">
              <div className="page-content">{children}<PrivacyFooter /></div>
            </main>
          </PrivacyEntry>
        </LangProvider>
      </body>
    </html>
  );
}