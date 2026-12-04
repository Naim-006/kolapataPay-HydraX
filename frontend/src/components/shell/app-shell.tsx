"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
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
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Navigation Rail */}
      <aside className="w-[232px] shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex flex-col justify-between">
        <div>
          {/* Brand Header */}
          <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--border-hairline)]">
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-[var(--text-primary)] leading-tight">
                CHA-BAGAN OPS AI
              </div>
              <div className="font-mono text-[10.5px] text-[var(--text-muted)] leading-tight">
                kolapata-pay · mesh
              </div>
            </div>
            <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
          </div>

          {/* Primary Nav */}
          <nav className="p-2 space-y-0.5" aria-label="Primary navigation">
            <div className="px-2.5 pt-2 pb-1 micro-label">Console</div>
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
                    "flex items-center justify-between rounded-[4px] px-2.5 py-1.5 text-[13px] transition-colors",
                    isActive
                      ? "bg-[var(--bg-surface)] text-[var(--accent)] font-medium border border-[var(--border-hairline)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] border border-transparent"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {item.label}
                  </span>
                  {item.matchPrefix === "/incidents" && openIncidents.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums rounded px-1.5 py-0.2 bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-hairline)]">
                      {openIncidents.length}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Active Incidents Quick List */}
          <div className="px-2 pt-3">
            <div className="px-2.5 pb-1.5 micro-label">Open Incidents</div>
            <div className="space-y-1">
              {incidents.map((inc) => {
                const active = pathname === `/incidents/${inc.id}`;
                return (
                  <Link
                    key={inc.id}
                    href={`/incidents/${inc.id}`}
                    className={cn(
                      "block rounded-[4px] px-2.5 py-1.5 border text-left transition-colors",
                      active
                        ? "bg-[var(--bg-surface)] border-[var(--accent)]"
                        : "bg-transparent border-transparent hover:bg-[var(--bg-canvas)] hover:border-[var(--border-hairline)]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                        {inc.id}
                      </span>
                      <StatusBadge status={inc.severity} />
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-[var(--text-secondary)]">
                      {inc.service} · {inc.status}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-[var(--border-hairline)] space-y-2">
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="text-[var(--text-secondary)]">Timezone</span>
            <span className="font-mono text-[var(--text-primary)]">BST (UTC+6)</span>
          </div>
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="text-[var(--text-secondary)]">Data source</span>
            <ProvenanceBadge kind={dataMode === "fixture" ? "fixture data" : "measured"} />
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Header */}
        <header className="h-12 shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-[11.5px] text-[var(--text-secondary)]">
              edge-path: gateway-edge → payments-api → {"{ledger, kyc, fx-rates}"}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Degraded Mode Simulator Toggle (for testing & judging) */}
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
                "rounded-[4px] border px-2 py-1 text-[11.5px] font-medium transition-colors",
                degradedReason
                  ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {degradedReason ? "Clear Degraded" : "Sim Degraded"}
            </button>

            {/* Role Switcher */}
            <div className="flex items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1">
              <span className="micro-label">Role</span>
              <select
                aria-label="Operator role"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="bg-transparent text-[12.5px] font-medium text-[var(--text-primary)] focus:outline-none cursor-pointer"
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
                  "inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 text-[12px] font-semibold transition-colors",
                  killSwitchActive
                    ? "border-[var(--status-crit-border)] bg-[var(--status-crit-text)] text-white"
                    : "border-[var(--status-crit-border)] bg-[var(--status-crit-bg)] text-[var(--status-crit-text)] hover:bg-[#f6dddd]"
                )}
              >
                <Power className="h-3.5 w-3.5" />
                {killSwitchActive ? "Kill Switch: L0 ACTIVE (Reset)" : "Kill Switch (L0)"}
              </button>
            ) : (
              <div className="flex items-center gap-1.5 rounded-[4px] border border-[var(--status-crit-border)] bg-[var(--status-crit-bg)] px-2 py-1">
                <span className="text-[11.5px] font-medium text-[var(--status-crit-text)]">
                  Drop all to L0?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    toggleKillSwitch();
                    setConfirmKill(false);
                  }}
                  className="rounded bg-[var(--status-crit-text)] px-2 py-0.5 text-[11px] font-semibold text-white"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmKill(false)}
                  className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Global Kill Switch Banner */}
        {killSwitchActive && (
          <div className="border-b border-[var(--status-crit-border)] bg-[var(--status-crit-bg)] px-5 py-2 flex items-center justify-between text-[12.5px]">
            <div className="flex items-center gap-2 text-[var(--status-crit-text)] font-medium">
              <Power className="h-3.5 w-3.5 shrink-0" />
              <span>
                GLOBAL KILL SWITCH ACTIVE — Every incident dropped to{" "}
                <span className="font-mono font-semibold">L0 (Observe only)</span>. All
                automated and approved write actions are halted.
              </span>
            </div>
            <span className="font-mono text-[11px] text-[var(--status-crit-text)]">
              enforced by policy guardrail
            </span>
          </div>
        )}

        {/* Global Degraded Mode Banner */}
        {degradedReason && (
          <div className="border-b border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-5 py-2 flex items-center justify-between text-[12.5px]">
            <div className="flex items-center gap-2 text-[var(--status-warn-text)] font-medium">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>
                DEGRADED MODE — {degradedReason}. Deterministic rules fallback active; write
                remediations disabled.
              </span>
            </div>
            <span className="font-mono text-[11px] text-[var(--status-warn-text)]">
              read-only safe mode
            </span>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 p-6 max-w-[1360px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
