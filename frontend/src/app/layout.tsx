import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { OpsProvider } from "@/lib/ops-context";
import { AppShell } from "@/components/shell/app-shell";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "CHA-BAGAN OPS AI · Kolapata Pay",
  description:
    "Bounded agentic incident commander for service-mesh SLOs, attribution, and safe remediation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full dark`}
    >
      <body className="min-h-full bg-[var(--bg)] text-[var(--text)]">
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
      </body>
    </html>
  );
}
