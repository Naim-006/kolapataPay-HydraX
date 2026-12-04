import type { Metadata } from "next";
import { Suspense } from "react";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { OpsProvider } from "@/lib/ops-context";
import { AppShell } from "@/components/shell/app-shell";

const ibmPlexSans = IBM_Plex_Sans({
  variable: "--font-ibm-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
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
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} h-full`}
    >
      <body className="min-h-full bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <OpsProvider>
          <Suspense fallback={<div className="p-6 text-[13px] text-[var(--text-secondary)]">Loading console…</div>}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </OpsProvider>
      </body>
    </html>
  );
}
