import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import "./globals.css";
import { SessionBootstrap } from "@/components/SessionBootstrap";
import { TopBar } from "@/components/TopBar";
import { en } from "@/lib/i18n";
import { LangProvider } from "@/lib/i18n/react";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: "500",
  variable: "--font-newsreader",
  display: "swap",
});

export const metadata: Metadata = {
  title: en.meta.title,
  description: en.meta.description,
};

// Runs before first paint so the stored text size and contrast are in effect
// on the very first frame — no flash of the default look. Kept in step with
// lib/settings.ts (same storage key, same accepted range).
const NO_FLASH_SCRIPT = `(function(){try{var raw=window.localStorage.getItem("mch.settings");var s=raw?JSON.parse(raw):null;var step=s&&typeof s.textStep==="number"&&s.textStep%1===0&&s.textStep>=0&&s.textStep<=4?s.textStep:0;var contrast=s&&s.contrast==="high"?"high":"normal";var el=document.documentElement;el.setAttribute("data-text-step",String(step));el.setAttribute("data-contrast",contrast);}catch(e){document.documentElement.setAttribute("data-text-step","0");document.documentElement.setAttribute("data-contrast","normal");}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${newsreader.variable}`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Newsreader:opsz,wght@6..72,500&display=swap"
          rel="stylesheet"
        />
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