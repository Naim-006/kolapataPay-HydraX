import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono, Newsreader, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";
import { OpsProvider } from "@/lib/ops-context";
import { ThemeProvider } from "@/lib/theme-context";
import { I18nProvider } from "@/i18n";
import { AppShell } from "@/components/shell/app-shell";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const notoSansBengali = Noto_Sans_Bengali({
  variable: "--font-noto-bengali",
  subsets: ["bengali"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const newsreader = Newsreader({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "CHA-BAGAN OPS AI · Kolapata Pay",
  description:
    "Bounded agentic incident commander for service-mesh SLOs, attribution, and safe remediation.",
};

const PRE_PAINT_INIT = `(function(){try{var t=localStorage.getItem("theme");var d=t==="light"||t==="dark"?t:(window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");document.documentElement.setAttribute("data-theme",d);var l=localStorage.getItem("lang");if(l==="bn"||l==="en"){document.documentElement.setAttribute("lang",l);}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} ${notoSansBengali.variable} ${jetbrainsMono.variable} ${newsreader.variable} h-full`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRE_PAINT_INIT }} />
      </head>
      <body className="min-h-full">
        <ThemeProvider>
          <I18nProvider>
            <OpsProvider>
              <Suspense
                fallback={
                  <div className="p-6 text-[14px] text-[var(--text-muted)]">
                    Loading console…
                  </div>
                }
              >
                <AppShell>{children}</AppShell>
              </Suspense>
            </OpsProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
