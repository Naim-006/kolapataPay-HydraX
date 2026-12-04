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
import { BrandLeafLogo } from "@/components/landing/BrandLeafLogo";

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

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const {
    user,
    killSwitchActive,
    toggleKillSwitch,
    degradedReason,
    incidents,
    switchRole,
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
            <div className="px-[18px] py-[20px] flex items-center gap-3 bg-[var(--accent-bg)]/45 border-b border-[var(--border)]">
              <BrandLeafLogo className="w-8 h-8" />
              <div className="min-w-0">
                <div className="text-[15.5px] font-bold tracking-[0.02em] text-[var(--text)] leading-tight whitespace-nowrap">
                  CHA-BAGAN OPS AI
                </div>
                <div
                  title="Kolapata Pay · Mesh"
                  className="text-[12px] text-[var(--text-muted)] leading-tight whitespace-nowrap truncate mt-0.5"
                >
                  Kolapata Pay · Mesh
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
                    <React.Fragment key={item.href}>
                      <Link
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
                      {item.matchPrefix === "/incidents" && isActive && openIncidents.length > 0 && (
                        <div className="px-3 pb-2.5 pt-1 space-y-1 border-b border-[var(--border)]/60">
                          <div className="px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                            {t("nav.section.openIncidents")}
                          </div>
                          {openIncidents.map((inc) => {
                            const incHref = `/incidents/${inc.id}`;
                            const isCurrentInc = pathname === incHref;
                            return (
                              <Link
                                key={inc.id}
                                href={incHref}
                                title={`${inc.id} · ${inc.service} · ${inc.status}`}
                                className={cn(
                                  "flex items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-[12px] transition-colors",
                                  isCurrentInc
                                    ? "bg-[var(--accent-bg)] text-[var(--text)] font-semibold border border-[var(--accent-border)]"
                                    : "text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--accent-bg)]/40"
                                )}
                              >
                                <span className="truncate font-mono">
                                  {inc.id.slice(0, 8)} · {inc.service}
                                </span>
                                <span
                                  className={cn(
                                    "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono uppercase",
                                    inc.severity === "SEV-1"
                                      ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                                      : "bg-[var(--warn-bg)] text-[var(--warn)]"
                                  )}
                                >
                                  {inc.severity}
                                </span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </React.Fragment>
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
          <div className="p-3.5 border-t border-[var(--border)] bg-[var(--accent-bg)]/35 space-y-2.5 shrink-0">
            {user ? (
              <div className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-bg)] p-2.5 space-y-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--text)] truncate">
                    {user.display_name}
                  </div>
                  <div className="text-[11.5px] font-mono text-[var(--accent)] truncate">
                    {user.uiRole}
                  </div>
                  {user.roles && user.roles.length > 1 && (
                    <select
                      aria-label="Switch active role"
                      value={user.role}
                      onChange={(e) => void switchRole(e.target.value)}
                      className="mt-1.5 w-full h-7 px-2 text-[11.5px] font-mono rounded-[6px] border border-[var(--border)] bg-[var(--glass)] text-[var(--text)]"
                    >
                      {user.roles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="ops-btn w-full justify-center h-8 min-h-0 text-[12px] !bg-[var(--accent-bg)] !border-[var(--accent-border)] hover:!bg-[var(--accent)]/15"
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
                title="Stops all AI actions immediately"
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
