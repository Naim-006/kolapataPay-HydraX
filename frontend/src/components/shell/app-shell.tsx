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
  Power,
  Settings,
  ShieldAlert,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { RoleSchema, type Role } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";
import { StatusBadge } from "@/components/shared/status-badge";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutGrid },
  { href: "/scenarios", label: "Scenario Runner", icon: FlaskConical },
  { href: "/incidents/INC-004", label: "Incident Workspace", icon: AlertOctagon, matchPrefix: "/incidents" },
  { href: "/learning", label: "Learning", icon: BookOpen },
  { href: "/health", label: "Platform Health", icon: HeartPulse },
  { href: "/settings", label: "Settings & Policy", icon: Settings },
];

const EDGE_PATH_TEXT =
  "edge-path: gateway-edge → payments-api → {ledger, kyc, fx-rates}";

function TeaLeafMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-6 w-6 shrink-0 text-[var(--accent)]"
    >
      <path
        d="M19.5 4.5C12 4.5 6.5 8.5 5 16.5C13 17.5 19.5 12 19.5 4.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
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
  const {
    role,
    setRole,
    killSwitchActive,
    toggleKillSwitch,
    degradedReason,
    setDegradedReason,
    dataMode,
    incidents,
  } = useOps();

  const [confirmKill, setConfirmKill] = useState(false);

  const openIncidents = incidents.filter((i) => i.status !== "RESOLVED");

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Left Navigation Rail (248px fixed) */}
      <aside className="sticky top-0 h-screen w-[248px] shrink-0 border-r border-[var(--border)] bg-[var(--bg-sidebar)] flex flex-col justify-between overflow-y-auto">
        <div>
          {/* Brand Header */}
          <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[var(--border)]">
            <TeaLeafMark />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold tracking-[0.03em] text-[var(--text)] leading-tight whitespace-nowrap">
                CHA-BAGAN OPS AI
              </div>
              <div
                title="kolapata-pay · mesh"
                className="font-mono text-[11px] text-[var(--text-muted)] leading-tight whitespace-nowrap truncate"
              >
                kolapata-pay · mesh
              </div>
            </div>
          </div>

          {/* Primary Nav */}
          <nav className="p-2.5 space-y-1" aria-label="Primary navigation">
            <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              CONSOLE
            </div>
            {NAV_ITEMS.map((item) => {
              const isActive = item.matchPrefix
                ? pathname.startsWith(item.matchPrefix)
                : pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative h-10 flex items-center justify-between rounded-[8px] px-3 text-[14px] transition-colors",
                    isActive
                      ? "bg-[var(--accent-bg)] text-[var(--accent)] font-medium"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-[2px] bg-[var(--accent)]"
                    />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.matchPrefix === "/incidents" && openIncidents.length > 0 && (
                    <span className="ops-chip ops-chip-neutral font-mono tabular-nums px-1.5 py-0">
                      {openIncidents.length}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Active Incidents Quick List */}
          <div className="px-2.5 pt-3">
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              OPEN INCIDENTS
            </div>
            <div className="space-y-1">
              {incidents.map((inc) => {
                const active = pathname === `/incidents/${inc.id}`;
                return (
                  <Link
                    key={inc.id}
                    href={`/incidents/${inc.id}`}
                    className={cn(
                      "relative block rounded-[8px] px-3 py-2 text-left transition-colors",
                      active
                        ? "bg-[var(--accent-bg)] text-[var(--accent)]"
                        : "hover:bg-[var(--surface-2)]"
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-[2px] bg-[var(--accent)]"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "font-mono text-[12px] font-medium",
                          active ? "text-[var(--accent)]" : "text-[var(--text)]"
                        )}
                      >
                        {inc.id}
                      </span>
                      <StatusBadge status={inc.severity} />
                    </div>
                    <div
                      title={`${inc.service} · ${inc.status}`}
                      className="mt-1 truncate text-[12px] text-[var(--text-muted)]"
                    >
                      {inc.service} · {inc.status}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sidebar Footer (extra bottom padding clears floating dev overlays) */}
        <div className="px-4 pt-3 pb-16 border-t border-[var(--border)] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-[var(--text-muted)]">Timezone</span>
            <span className="font-mono text-[var(--text)]">BST (UTC+6)</span>
          </div>
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-[var(--text-muted)]">Data source</span>
            <ProvenanceBadge kind={dataMode === "fixture" ? "fixture data" : "measured"} />
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Header (56px) */}
        <header className="h-14 shrink-0 border-b border-[var(--border)] bg-[var(--bg)] px-8 flex items-center justify-between gap-4">
          <div className="flex items-center min-w-0 flex-1">
            <span
              title={EDGE_PATH_TEXT}
              className="font-mono text-[12px] text-[var(--text-muted)] truncate"
            >
              {EDGE_PATH_TEXT}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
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
                "ops-btn text-[12px]",
                degradedReason
                  ? "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              {degradedReason ? "Clear Degraded" : "Sim Degraded"}
            </button>

            {/* Role Switcher */}
            <div className="h-9 flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5">
              <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] whitespace-nowrap">
                ROLE
              </span>
              <select
                aria-label="Operator role"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="border-0 bg-transparent min-h-0 h-8 pr-1 text-[13px] font-medium text-[var(--text)] focus:outline-none cursor-pointer"
              >
                {RoleSchema.options.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {/* Global Kill Switch */}
            {!confirmKill ? (
              <button
                type="button"
                onClick={() => {
                  if (killSwitchActive) {
                    toggleKillSwitch();
                  } else {
                    setConfirmKill(true);
                  }
                }}
                className={cn(
                  "ops-btn ops-btn-danger font-semibold text-[12.5px]",
                  killSwitchActive && "border-[var(--danger)]"
                )}
              >
                <Power className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {killSwitchActive ? "Kill Switch: L0 ACTIVE (Reset)" : "Kill Switch (L0)"}
                </span>
              </button>
            ) : (
              <div className="h-9 flex items-center gap-2 rounded-[8px] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5">
                <span className="text-[12px] font-medium text-[var(--danger)] whitespace-nowrap">
                  Drop all to L0?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    toggleKillSwitch();
                    setConfirmKill(false);
                  }}
                  className="rounded-[6px] border border-[var(--danger)] bg-[var(--danger-bg)] px-2 py-0.5 text-[12px] font-semibold text-[var(--danger)] hover:bg-[var(--danger-hover)] whitespace-nowrap"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmKill(false)}
                  className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[12px] text-[var(--text-muted)] hover:text-[var(--text)] whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Global Kill Switch Banner */}
        {killSwitchActive && (
          <div className="border-b border-[var(--danger-border)] bg-[var(--danger-bg)] px-8 py-2.5 flex items-center justify-between gap-4 text-[13px]">
            <div className="flex items-center gap-2 text-[var(--danger)] font-medium">
              <Power className="h-4 w-4 shrink-0" />
              <span>
                GLOBAL KILL SWITCH ACTIVE — Every incident dropped to{" "}
                <span className="font-mono font-semibold">L0 (Observe only)</span>. All
                automated and approved write actions are halted.
              </span>
            </div>
            <span className="font-mono text-[12px] text-[var(--danger)] whitespace-nowrap">
              enforced by policy guardrail
            </span>
          </div>
        )}

        {/* Global Degraded Mode Banner */}
        {degradedReason && (
          <div className="border-b border-[var(--warn-border)] bg-[var(--warn-bg)] px-8 py-2.5 flex items-center justify-between gap-4 text-[13px]">
            <div className="flex items-center gap-2 text-[var(--warn)] font-medium">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                DEGRADED MODE — {degradedReason}. Deterministic rules fallback active; write
                remediations disabled.
              </span>
            </div>
            <span className="font-mono text-[12px] text-[var(--warn)] whitespace-nowrap">
              read-only safe mode
            </span>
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
