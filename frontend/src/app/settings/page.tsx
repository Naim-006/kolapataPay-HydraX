"use client";

import React, { useState } from "react";
import { Download } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import type { AutonomyLevel } from "@/lib/schemas";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

const AUTONOMY_LABELS: Record<AutonomyLevel, string> = {
  L0: "L0 — Observe only",
  L1: "L1 — Suggest (human confirms all)",
  L2: "L2 — Act with named human approval",
  L3: "L3 — Act within idempotent guardrails",
};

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
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">Settings &amp; Guardrail Policy</h1>
            <ProvenanceBadge kind="implemented" />
          </div>
          <p className="mt-1 text-[14px] text-[var(--text-muted)]">
            Configure autonomy defaults, human-recency window, agent step/tool budgets, and
            SLI exclusion rules.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="ops-btn text-[13px]"
        >
          <Download className="h-3.5 w-3.5" />
          Export Policy JSON
        </button>
      </div>

      {savedMsg && (
        <div className="rounded-[8px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-4 py-2.5 text-[13px] text-[var(--ok)]">
          {savedMsg}
        </div>
      )}

      <div className="grid grid-cols-1 min-[1100px]:grid-cols-2 gap-6">
        {/* Autonomy & Safety Gates */}
        <div className="ops-card space-y-6">
          <h2 className="section-title border-b border-[var(--border)] pb-3">
            Autonomy &amp; Safety Chain
          </h2>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="default-autonomy" className="micro-label block">
                Default Autonomy Level
              </label>
              <select
                id="default-autonomy"
                title={AUTONOMY_LABELS[policy.defaultAutonomy]}
                value={policy.defaultAutonomy}
                onChange={(e) => {
                  setPolicy((p) => ({ ...p, defaultAutonomy: e.target.value as AutonomyLevel }));
                  setSavedMsg("Updated default autonomy policy.");
                }}
                className="w-full h-9 pl-3 pr-8 font-mono text-[13px] text-ellipsis overflow-hidden"
              >
                <option value="L0">{AUTONOMY_LABELS.L0}</option>
                <option value="L1">{AUTONOMY_LABELS.L1}</option>
                <option value="L2">{AUTONOMY_LABELS.L2}</option>
                <option value="L3">{AUTONOMY_LABELS.L3}</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div className="space-y-1.5">
                <label htmlFor="human-recency-min" className="micro-label block">
                  Human-Recency Window (min)
                </label>
                <input
                  id="human-recency-min"
                  type="number"
                  value={policy.humanRecencyMinutes}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      humanRecencyMinutes: Number(e.target.value) || 30,
                    }))
                  }
                  className="w-full h-9 px-3 text-right font-mono text-[13.5px] tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="emergency-prefix" className="micro-label block">
                  Emergency Commit Prefix
                </label>
                <input
                  id="emergency-prefix"
                  type="text"
                  value={policy.emergencyPrefix}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, emergencyPrefix: e.target.value }))
                  }
                  className="w-full h-9 px-3 font-mono text-[13.5px]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Agent Budgets & Exclusions */}
        <div className="ops-card space-y-6">
          <h2 className="section-title border-b border-[var(--border)] pb-3">
            Agent Budgets &amp; SLI Exclusions
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="space-y-1.5">
              <label htmlFor="max-steps" className="micro-label block">
                Max Steps
              </label>
              <input
                id="max-steps"
                type="number"
                value={policy.maxAgentSteps}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, maxAgentSteps: Number(e.target.value) || 12 }))
                }
                className="w-full h-9 px-3 text-right font-mono text-[13.5px] tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="max-tool-calls" className="micro-label block">
                Max Tool Calls
              </label>
              <input
                id="max-tool-calls"
                type="number"
                value={policy.maxToolCalls}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, maxToolCalls: Number(e.target.value) || 16 }))
                }
                className="w-full h-9 px-3 text-right font-mono text-[13.5px] tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="actions-per-hr" className="micro-label block">
                Actions / Hr
              </label>
              <input
                id="actions-per-hr"
                type="number"
                value={policy.maxActionsPerHour}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    maxActionsPerHour: Number(e.target.value) || 4,
                  }))
                }
                className="w-full h-9 px-3 text-right font-mono text-[13.5px] tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--border)] pt-6">
            <div className="micro-label mb-1">Configurable SLI Exclusion Rules</div>
            <div>
              {(["canary_route", "local_rate_limiter", "retried_attempts"] as const).map(
                (rule) => (
                  <label
                    key={rule}
                    className="h-[44px] flex items-center gap-3 rounded-[8px] px-2.5 -mx-2.5 cursor-pointer hover:bg-[var(--surface-2)] transition-colors"
                  >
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
                      className="h-4 w-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="font-mono text-[13px] text-[var(--text)]">{rule}</span>
                  </label>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
