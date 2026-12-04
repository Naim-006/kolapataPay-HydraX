"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertOctagon,
  BookOpen,
  FlaskConical,
  HeartPulse,
  LayoutGrid,
  LogIn,
  LogOut,
  Power,
  Settings,
  ShieldAlert,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import type { I18nKey } from "@/i18n/en";
import { cn } from "@/lib/utils";
import { TeaBackdrop, SoftSidebarSprig } from "@/components/shell/tea-backdrop";

const NAV_ITEMS: {
  href: string;
  labelKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: string;
}[] = [
  { href: "/", labelKey: "nav.overview", icon: LayoutGrid },
  { href: "/scenarios", labelKey: "nav.scenarios", icon: FlaskConical },
  {
    href: "/incidents/INC-004",
    labelKey: "nav.incidents",
    icon: AlertOctagon,
    matchPrefix: "/incidents",
  },
  { href: "/learning", labelKey: "nav.learning", icon: BookOpen },
  { href: "/health", labelKey: "nav.health", icon: HeartPulse },
  { href: "/settings", labelKey: "nav.settings", icon: Settings },
];

function TeaLeafMark({ className }: { className?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0 text-[var(--accent)]", className)}
    >
      <path
        d="M19.5 4.5C12 4.5 6.5 8.5 5 16.5C13 17.5 19.5 12 19.5 4.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        fill="var(--accent-bg)"
      />
      <path
        d="M5 19C8.5 14.5 12.5 10.5 18.5 5.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const {
    user,
    killSwitchActive,
    toggleKillSwitch,
    degradedReason,
    incidents,
    signOut,
  } = useOps();

  const [confirmKill, setConfirmKill] = useState(false);
  const [killError, setKillError] = useState<string | null>(null);

  const isStandalonePage = pathname === "/login" || (pathname === "/" && !user);

  if (isStandalonePage) {
    return (
      <div className="min-h-screen relative flex flex-col">
        <TeaBackdrop />
        <div className="relative z-10 flex-1 flex flex-col">{children}</div>
      </div>
    );
  }

  const openIncidents = incidents.filter((i) => i.status !== "RESOLVED");

  return (
    <div className="min-h-screen flex relative">
      <TeaBackdrop />

      {/* Floating Glass Sidebar (272px, 16px margin, 24px radius) */}
      <aside className="ops-sidebar relative z-10 sticky top-4 ml-4 my-4 h-[calc(100vh-32px)] w-[272px] shrink-0 rounded-[24px] ops-glass ops-glass-textured flex flex-col">
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-[inherit] flex flex-col justify-between">
          <div>
            {/* Brand Header */}
            <div className="px-[18px] py-[20px] flex items-center gap-3 bg-[var(--glass-strong)] border-b border-[var(--border)]">
              <div className="h-10 w-10 rounded-[12px] bg-[var(--accent)] flex items-center justify-center shrink-0">
                <TeaLeafMark className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-[16px] font-bold tracking-[0.01em] text-[var(--text)] leading-tight whitespace-nowrap">
                  CHA-BAGAN OPS AI
                </div>
                <div
                  title="kolapata-pay · mesh"
                  className="font-mono text-[13px] text-[var(--text-muted)] leading-tight whitespace-nowrap truncate mt-0.5"
                >
                  kolapata-pay · mesh
                </div>
              </div>
            </div>

            {/* Primary Nav */}
            <nav className="p-3.5" aria-label="Primary navigation">
              <div className="px-1.5 pb-2.5 text-[14px] font-semibold uppercase tracking-[0.08em] text-[var(--text)] opacity-75">
                {t("nav.section.console")}
              </div>
              <div className="ops-nav-card">
                {NAV_ITEMS.map((item) => {
                  const targetHref =
                    item.matchPrefix === "/incidents" && incidents[0]?.id
                      ? `/incidents/${incidents[0].id}`
                      : item.href;
                  const isActive = item.matchPrefix
                    ? pathname.startsWith(item.matchPrefix)
                    : pathname === item.href;
                  const Icon = item.icon;
                  const label = t(item.labelKey);
                  return (
                    <Link
                      key={item.href}
                      href={targetHref}
                      title={label}
                      data-active={isActive ? "true" : undefined}
                      className="ops-nav-row relative min-h-[54px] h-auto px-4 py-2 flex items-center gap-2.5 transition-colors"
                    >
                      {isActive && (
                        <>
                          <span
                            aria-hidden="true"
                            className="ops-nav-pill pointer-events-none absolute inset-[6px] rounded-[12px]"
                          />
                          <span
                            aria-hidden="true"
                            className="ops-nav-indicator pointer-events-none absolute -left-3.5 top-1/2 -translate-y-1/2 w-[4px] h-[36px] rounded-r-full bg-[var(--accent)]"
                          />
                        </>
                      )}
                      <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                        <Icon className="h-5 w-5 shrink-0" />
                        <span className="text-[15.5px] font-medium leading-snug whitespace-nowrap">{label}</span>
                      </span>
                      {item.matchPrefix === "/incidents" && openIncidents.length > 0 && (
                        <span className="ops-nav-count relative z-10 ml-auto h-[26px] min-w-[26px] px-1.5 rounded-full inline-flex items-center justify-center text-[14px] font-semibold tabular-nums shrink-0">
                          {openIncidents.length}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </nav>

            {/* Vertically centered tea sprig in free space above footer (hidden on <700px height) */}
            <div
              aria-hidden="true"
              className="tea-light-only ops-sidebar-sprig pointer-events-none select-none flex-1 min-h-[40px] flex items-center justify-start overflow-hidden"
            >
              <SoftSidebarSprig className="-ml-2 w-[130px] h-[140px] text-[#5F8F58] opacity-[0.18]" />
            </div>
          </div>

          {/* Sidebar Bottom: Account & Emergency Kill Switch */}
          <div className="p-3.5 border-t border-[var(--border)] bg-[var(--glass-strong)] space-y-2.5 shrink-0">
            {user ? (
              <div className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-bg)] p-2.5 space-y-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--text)] truncate">
                    {user.display_name}
                  </div>
                  <div className="text-[11.5px] font-mono text-[var(--accent)] truncate">
                    {user.uiRole}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="ops-btn w-full justify-center h-8 min-h-0 text-[12px]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t("shell.signOut")}</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="ops-btn ops-btn-primary w-full justify-center h-9 text-[13px]"
              >
                <LogIn className="h-4 w-4 shrink-0" />
                <span>{t("shell.signIn")}</span>
              </Link>
            )}

            {!confirmKill ? (
              <button
                type="button"
                onClick={async () => {
                  setKillError(null);
                  if (killSwitchActive) {
                    const err = await toggleKillSwitch();
                    if (err) setKillError(err);
                  } else {
                    setConfirmKill(true);
                  }
                }}
                className={cn(
                  "ops-btn ops-btn-danger ops-kill-btn w-full justify-center h-9 text-[12.5px] font-semibold",
                  killSwitchActive && "border-[var(--danger)]"
                )}
              >
                <Power className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {killSwitchActive
                    ? t("shell.killSwitchActive")
                    : t("shell.killSwitch")}
                </span>
              </button>
            ) : (
              <div className="rounded-[10px] border border-[var(--danger-border)] bg-[var(--danger-bg)] p-2 space-y-1.5">
                <div className="text-[12px] font-medium text-[var(--danger)] text-center">
                  {t("shell.dropAllConfirm")}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      setKillError(null);
                      const err = await toggleKillSwitch();
                      if (err) setKillError(err);
                      setConfirmKill(false);
                    }}
                    className="flex-1 rounded-[7px] border border-[var(--danger)] bg-[var(--danger-bg)] py-1 text-[12px] font-semibold text-[var(--danger)]"
                  >
                    {t("shell.confirm")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmKill(false)}
                    className="flex-1 rounded-[7px] border border-[var(--border)] bg-[var(--glass-strong)] py-1 text-[12px] text-[var(--text-muted)]"
                  >
                    {t("shell.cancel")}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[11.5px] text-[var(--text-muted)] px-1">
              <span>{t("shell.timezone")}</span>
              <span className="font-mono">BST (UTC+6)</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {killError && (
          <div className="px-8 pt-3 max-w-[1440px] w-full mx-auto">
            <div className="ops-glass rounded-[12px] border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2.5 flex items-center justify-between gap-3 text-[13.5px] text-[var(--danger)]">
              <span>{killError}</span>
              <button type="button" onClick={() => setKillError(null)} className="text-[12.5px] underline">
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Global Kill Switch Banner */}
        {killSwitchActive && (
          <div className="px-8 pt-3 max-w-[1440px] w-full mx-auto">
            <div className="ops-glass rounded-[12px] border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
              <div className="flex items-center gap-2 text-[var(--danger)] font-medium">
                <Power className="h-4 w-4 shrink-0" />
                <span>{t("shell.killBanner")}</span>
              </div>
              <span className="font-mono text-[12.5px] text-[var(--danger)] whitespace-nowrap">
                {t("shell.killBannerMeta")}
              </span>
            </div>
          </div>
        )}

        {/* Global Degraded Mode Banner */}
        {degradedReason && (
          <div className="px-8 pt-3 max-w-[1440px] w-full mx-auto">
            <div className="ops-glass rounded-[12px] border-[var(--warn-border)] bg-[var(--warn-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
              <div className="flex items-center gap-2 text-[var(--warn)] font-medium">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  {t("shell.degradedBannerPrefix")} — {degradedReason}.{" "}
                  {t("shell.degradedBannerSuffix")}
                </span>
              </div>
              <span className="font-mono text-[12.5px] text-[var(--warn)] whitespace-nowrap">
                {t("shell.degradedBannerMeta")}
              </span>
            </div>
          </div>
        )}

        {/* Main Workspace Content (24px 32px padding, max-width 1440px) */}
        <main className="flex-1 px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
