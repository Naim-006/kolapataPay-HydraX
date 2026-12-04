"use client";

import React, { useState } from "react";
import { Download } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import type { AutonomyLevel } from "@/lib/schemas";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function SettingsPolicyPage() {
  const { policy, setPolicy } = useOps();
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(policy, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cha-bagan-ops-policy.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight">
              Settings &amp; Guardrail Policy
            </h1>
            <ProvenanceBadge kind="implemented" />
          </div>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            Configure autonomy defaults, human-recency window, agent step/tool budgets, and
            SLI exclusion rules.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12.5px] font-medium hover:bg-[var(--bg-subtle)]"
        >
          <Download className="h-3.5 w-3.5" />
          Export Policy JSON
        </button>
      </div>

      {savedMsg && (
        <div className="rounded-[4px] border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-3.5 py-2 text-[12.5px] text-[var(--status-ok-text)]">
          {savedMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Autonomy & Safety Gates */}
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <h2 className="text-[14px] font-semibold border-b border-[var(--border-hairline)] pb-2">
            Autonomy &amp; Safety Chain
          </h2>

          <div className="space-y-1">
            <label className="micro-label block">Default Autonomy Level</label>
            <select
              value={policy.defaultAutonomy}
              onChange={(e) => {
                setPolicy((p) => ({ ...p, defaultAutonomy: e.target.value as AutonomyLevel }));
                setSavedMsg("Updated default autonomy policy.");
              }}
              className="w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px]"
            >
              <option value="L0">L0 — Observe only</option>
              <option value="L1">L1 — Suggest (human confirms all)</option>
              <option value="L2">L2 — Act with named human approval</option>
              <option value="L3">L3 — Act within idempotent guardrails</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="micro-label block">Human-Recency Window (min)</label>
              <input
                type="number"
                value={policy.humanRecencyMinutes}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    humanRecencyMinutes: Number(e.target.value) || 30,
                  }))
                }
                className="mt-1 w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px] tabular-nums"
              />
            </div>
            <div>
              <label className="micro-label block">Emergency Commit Prefix</label>
              <input
                type="text"
                value={policy.emergencyPrefix}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, emergencyPrefix: e.target.value }))
                }
                className="mt-1 w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px]"
              />
            </div>
          </div>
        </div>

        {/* Agent Budgets & Exclusions */}
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <h2 className="text-[14px] font-semibold border-b border-[var(--border-hairline)] pb-2">
            Agent Budgets &amp; SLI Exclusions
          </h2>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="micro-label block">Max Steps</label>
              <input
                type="number"
                value={policy.maxAgentSteps}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, maxAgentSteps: Number(e.target.value) || 12 }))
                }
                className="mt-1 w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px] tabular-nums"
              />
            </div>
            <div>
              <label className="micro-label block">Max Tool Calls</label>
              <input
                type="number"
                value={policy.maxToolCalls}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, maxToolCalls: Number(e.target.value) || 16 }))
                }
                className="mt-1 w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px] tabular-nums"
              />
            </div>
            <div>
              <label className="micro-label block">Actions / Hr</label>
              <input
                type="number"
                value={policy.maxActionsPerHour}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    maxActionsPerHour: Number(e.target.value) || 4,
                  }))
                }
                className="mt-1 w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px] tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="micro-label">Configurable SLI Exclusion Rules</div>
            {(["canary_route", "local_rate_limiter", "retried_attempts"] as const).map(
              (rule) => (
                <label key={rule} className="flex items-center gap-2 text-[12.5px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={policy.exclusions[rule]}
                    onChange={(e) => {
                      setPolicy((p) => ({
                        ...p,
                        exclusions: { ...p.exclusions, [rule]: e.target.checked },
                      }));
                      setSavedMsg(`Updated exclusion rule: ${rule}`);
                    }}
                    className="accent-[var(--accent)]"
                  />
                  <span className="font-mono">{rule}</span>
                </label>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
