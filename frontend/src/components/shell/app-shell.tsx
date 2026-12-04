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
import { RoleSchema, type Role } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";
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
  { href: "/login", labelKey: "nav.auth", icon: LogIn },
];

const EDGE_PATH_TEXT =
  "edge-path: gateway-edge → payments-api → {ledger, kyc, fx-rates}";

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
    role,
    setRole,
    killSwitchActive,
    toggleKillSwitch,
    degradedReason,
    setDegradedReason,
    dataMode,
    incidents,
    signOut,
  } = useOps();

  const [confirmKill, setConfirmKill] = useState(false);
  const [killError, setKillError] = useState<string | null>(null);

  const openIncidents = incidents.filter((i) => i.status !== "RESOLVED");

  return (
    <div className="min-h-screen flex relative">
      <TeaBackdrop />

      {/* Floating Glass Sidebar (248px, 16px margin, 20px radius) */}
      <aside className="ops-sidebar relative z-10 sticky top-4 ml-4 my-4 h-[calc(100vh-32px)] w-[248px] shrink-0 rounded-[20px] ops-glass ops-glass-textured flex flex-col">
        {/* Light theme only: static faint tea sprig in lower-left above Timezone footer */}
        <div
          aria-hidden="true"
          className="tea-light-only pointer-events-none select-none absolute inset-0 overflow-hidden rounded-[inherit] z-0"
        >
          <SoftSidebarSprig
            className="absolute bottom-[120px] -left-2 w-[150px] h-[160px] text-[#5F8F58] opacity-[0.20]"
          />
        </div>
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
              <div className="ops-nav-card rounded-[16px] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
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
                      className="ops-nav-row relative h-[54px] px-4 flex items-center justify-between transition-colors focus-visible:outline-none"
                    >
                      {isActive && (
                        <>
                          <span
                            aria-hidden="true"
                            className="ops-nav-pill pointer-events-none absolute inset-[6px] rounded-[12px]"
                          />
                          <span
                            aria-hidden="true"
                            className="ops-nav-indicator pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 w-[4px] h-[36px] rounded-r-full bg-[var(--accent)]"
                          />
                        </>
                      )}
                      <span className="relative z-10 flex items-center gap-3 min-w-0">
                        <Icon className="h-5 w-5 shrink-0" />
                        <span className="truncate text-[16px] font-medium">{label}</span>
                      </span>
                      {item.matchPrefix === "/incidents" && openIncidents.length > 0 && (
                        <span className="ops-nav-count relative z-10 h-7 min-w-7 px-2 rounded-full inline-flex items-center justify-center text-[14px] font-semibold tabular-nums shrink-0">
                          {openIncidents.length}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </nav>
          </div>

        {/* Sidebar Footer (bottom padding clears floating dev overlays) */}
        <div className="px-4 pt-3.5 pb-14 border-t border-[var(--border)] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between text-[13px] gap-2">
            <span className="text-[var(--text-muted)]">{t("shell.timezone")}</span>
            <span className="text-[var(--text)] tabular-nums whitespace-nowrap">
              BST (UTC+6)
            </span>
          </div>
          <div className="flex items-center justify-between text-[13px] gap-2">
            <span className="text-[var(--text-muted)]">{t("shell.dataSource")}</span>
            <ProvenanceBadge kind={dataMode === "fixture" ? "fixture data" : "measured"} />
          </div>
        </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Floating Glass Top Bar */}
        <div className="px-8 pt-4 max-w-[1440px] w-full mx-auto">
          <header className="ops-topbar ops-glass ops-glass-textured rounded-[16px] min-h-[56px] px-4 py-2 flex flex-wrap min-[880px]:flex-nowrap items-center justify-between gap-3 min-[880px]:gap-4">
            <div className="flex items-center min-w-0 flex-1 basis-full min-[880px]:basis-auto">
              <span
                title={EDGE_PATH_TEXT}
                className="font-mono text-[13px] text-[var(--text-muted)] truncate"
              >
                {EDGE_PATH_TEXT}
              </span>
            </div>

            <div className="flex flex-wrap min-[880px]:flex-nowrap items-center gap-2.5 min-[880px]:gap-3 shrink-0 max-w-full">
              {/* Degraded Mode Simulator Toggle */}
              <button
                type="button"
                onClick={() =>
                  setDegradedReason(
                    degradedReason
                      ? null
                      : "Tempo TraceQL & Reasoning LLM unreachable (timeout > 2s)"
                  )
                }
                title="Toggle simulated telemetry/LLM degraded mode"
                className={cn(
                  "ops-btn ops-btn-degraded",
                  degradedReason &&
                    "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn)]"
                )}
              >
                {degradedReason ? t("shell.clearDegraded") : t("shell.simDegraded")}
              </button>

              {/* Auth Status / Role Switcher */}
              {user ? (
                <div className="ops-role-control h-10 flex items-center gap-2.5 rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3">
                  <span
                    title={`${user.email} (${user.role})`}
                    className="text-[13px] font-medium text-[var(--text)] whitespace-nowrap max-w-[190px] truncate"
                  >
                    {user.display_name} · <span className="text-[var(--accent)]">{user.uiRole}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => signOut()}
                    title={t("shell.signOut")}
                    className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border)] bg-[var(--glass-strong)] px-2 py-1 text-[12px] text-[var(--text-muted)] hover:text-[var(--text)] whitespace-nowrap"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t("shell.signOut")}</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="ops-role-control h-10 flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] px-3">
                    <span className="micro-label whitespace-nowrap">
                      {t("shell.role")}
                    </span>
                    <select
                      aria-label="Operator role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as Role)}
                      className="border-0 bg-transparent min-h-0 h-9 pr-1 text-[14px] font-medium text-[var(--text)] focus:outline-none cursor-pointer"
                    >
                      {RoleSchema.options.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Link href="/login" className="ops-btn ops-btn-primary h-10 whitespace-nowrap">
                    <LogIn className="h-4 w-4 shrink-0" />
                    <span>{t("shell.signIn")}</span>
                  </Link>
                </div>
              )}

              {/* Global Kill Switch */}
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
                    "ops-btn ops-btn-danger ops-kill-btn font-semibold",
                    killSwitchActive && "border-[var(--danger)]"
                  )}
                >
                  <Power className="h-4 w-4 shrink-0" />
                  <span>
                    {killSwitchActive
                      ? t("shell.killSwitchActive")
                      : t("shell.killSwitch")}
                  </span>
                </button>
              ) : (
                <div className="h-10 flex items-center gap-2 rounded-[10px] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3">
                  <span className="text-[13px] font-medium text-[var(--danger)] whitespace-nowrap">
                    {t("shell.dropAllConfirm")}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      setKillError(null);
                      const err = await toggleKillSwitch();
                      if (err) setKillError(err);
                      setConfirmKill(false);
                    }}
                    className="rounded-[8px] border border-[var(--danger)] bg-[var(--danger-bg)] px-2.5 py-1 text-[12.5px] font-semibold text-[var(--danger)] hover:bg-[var(--danger-hover)] whitespace-nowrap"
                  >
                    {t("shell.confirm")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmKill(false)}
                    className="rounded-[8px] border border-[var(--border)] bg-[var(--glass-strong)] px-2.5 py-1 text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text)] whitespace-nowrap"
                  >
                    {t("shell.cancel")}
                  </button>
                </div>
              )}
            </div>
          </header>
        </div>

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
