import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SessionBootstrap } from "@/components/SessionBootstrap";
import { TopBar } from "@/components/TopBar";
import { en } from "@/lib/i18n";
import { LangProvider } from "@/lib/i18n/react";

// Large-print look: one self-hosted typeface, Atkinson Hyperlegible Next (SIL OFL,
// public/fonts/OFL.txt). Google serves one variable latin file for 400, 700 and 800.
const atkinson = localFont({
  src: [{ path: "../public/fonts/atkinson-hyperlegible-next-latin.woff2", weight: "400 800", style: "normal" }],
  variable: "--font-atkinson",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Arial", "sans-serif"],
});

// Issue 233 (Arshan pass A, R4): the shared-link preview. The card image is
// app/opengraph-image.png (ink card with the app mark); Next adds it to both
// og:image and twitter:image at the site root.
// Warm boards (issue 234/236): Literata for titles (SIL OFL, public/fonts/OFL-Literata.txt).
// Atkinson Hyperlegible Next stays the face for everything read during a call.
const literata = localFont({
  src: [{ path: "../public/fonts/literata-variable.ttf", weight: "400 700", style: "normal" }],
  variable: "--font-literata",
  display: "swap",
  fallback: ["Georgia", "serif"],
});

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${atkinson.variable} ${literata.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
      </head>
      <body>
        {/* Slice 49 (issue 14): the provider picks the language in the browser (English on the
            server, corrected on hydration, with <html lang>); it renders no markup. */}
        <LangProvider>
          <SessionBootstrap />
          <TopBar />
          <main className="page">
            <div className="page-content">{children}</div>
          </main>
        </LangProvider>
      </body>
    </html>
  );
}