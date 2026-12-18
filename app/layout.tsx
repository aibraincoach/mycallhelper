import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SessionBootstrap } from "@/components/SessionBootstrap";
import { TopBar } from "@/components/TopBar";

// Large-print look: one self-hosted typeface, Atkinson Hyperlegible Next (SIL OFL,
// public/fonts/OFL.txt). Google serves one variable latin file for 400, 700 and 800.
const atkinson = localFont({
  src: [{ path: "../public/fonts/atkinson-hyperlegible-next-latin.woff2", weight: "400 800", style: "normal" }],
  variable: "--font-atkinson",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Arial", "sans-serif"],
});

export const metadata: Metadata = {
  // Slice 25 (issue 104): each screen's title names it ("My calls · My Call Helper").
  title: { default: "My Call Helper", template: "%s · My Call Helper" },
  description: "Notes and scam warnings while you are on a phone call.",
};

// Runs before first paint so the stored text size and contrast are in effect
// on the very first frame — no flash of the default look. Kept in step with
// lib/settings.ts (same storage key, same accepted range).
const NO_FLASH_SCRIPT = `(function(){try{var raw=window.localStorage.getItem("mch.settings");var s=raw?JSON.parse(raw):null;var step=s&&typeof s.textStep==="number"&&s.textStep%1===0&&s.textStep>=0&&s.textStep<=4?s.textStep:0;var contrast=s&&s.contrast==="high"?"high":"normal";var el=document.documentElement;el.setAttribute("data-text-step",String(step));el.setAttribute("data-contrast",contrast);}catch(e){document.documentElement.setAttribute("data-text-step","0");document.documentElement.setAttribute("data-contrast","normal");}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={atkinson.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
      </head>
      <body>
        <SessionBootstrap />
        <TopBar />
        <main className="page">
          <div className="page-content">{children}</div>
        </main>
      </body>
    </html>
  );
}