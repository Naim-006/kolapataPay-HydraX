"use client";

import React, { useState } from "react";
import { Play } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { SCENARIOS_CATALOG } from "@/lib/mock-data";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function ScenarioRunnerPage() {
  const { services, setServices, dataMode, setDataMode, setDegradedReason } = useOps();
  const [selectedCode, setSelectedCode] = useState("A");
  const [telemetryAdapter, setTelemetryAdapter] = useState<"fixture" | "live_otel">("fixture");
  const [reasoningAdapter, setReasoningAdapter] = useState<"llm" | "rules" | "fault">(
    "llm"
  );
  const [sloObjective, setSloObjective] = useState<number>(99.9);
  const [runLog, setRunLog] = useState<string | null>(null);

  const paymentsSvc = services.find((s) => s.id === "payments-api");
  const errorAllowance = Math.max(0.0001, (100 - sloObjective) / 100);
  const observedErr = (paymentsSvc?.userVisibleErrorRate ?? 14.2) / 100;
  const computedBurn5m = observedErr / errorAllowance;

  const handleRunScenario = (code: string) => {
    setSelectedCode(code);
    setDataMode(telemetryAdapter === "fixture" ? "fixture" : "live");
    if (reasoningAdapter === "fault") {
      setDegradedReason("Fault adapter active (fixtures/agentic/llm-faults.json) — guardrails & rules fallback engaged");
    } else {
      setDegradedReason(null);
    }

    setServices((prev) =>
      prev.map((s) =>
        s.id === "payments-api"
          ? {
              ...s,
              objective: sloObjective,
              burnRate5m: Number(computedBurn5m.toFixed(1)),
              burnRate1h: Number((computedBurn5m * (5 / 60)).toFixed(1)),
            }
          : s
      )
    );

    const sc = SCENARIOS_CATALOG.find((x) => x.code === code);
    setRunLog(
      `Executed Scenario ${code} (${sc?.title}) · telemetry=${telemetryAdapter} · reasoning=${reasoningAdapter} · SLO=${sloObjective}% -> 5m burn=${computedBurn5m.toFixed(1)}x`
    );
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight">Scenario Runner</h1>
            <ProvenanceBadge kind={dataMode === "fixture" ? "fixture data" : "measured"} />
          </div>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            Replay Scenarios A–R, swap Hexagonal adapters by configuration, and recompute
            burn rates on stored telemetry without code changes.
          </p>
        </div>
      </div>

      {/* Adapter & SLO Config Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
          <div className="micro-label">Telemetry Port Adapter</div>
          <select
            aria-label="Telemetry adapter"
            value={telemetryAdapter}
            onChange={(e) => setTelemetryAdapter(e.target.value as "fixture" | "live_otel")}
            className="w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px]"
          >
            <option value="fixture">FixtureAdapter (fixtures/corrected + advanced)</option>
            <option value="live_otel">LiveLocalAdapter (OTel Collector + Prom/Loki/Tempo)</option>
          </select>
          <p className="text-[11.5px] text-[var(--text-secondary)]">
            Swaps MetricsQuery, LogQuery, TraceQuery ports via config.
          </p>
        </div>

        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
          <div className="micro-label">Reasoning Port Adapter</div>
          <select
            aria-label="Reasoning adapter"
            value={reasoningAdapter}
            onChange={(e) => setReasoningAdapter(e.target.value as "llm" | "rules" | "fault")}
            className="w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12.5px]"
          >
            <option value="llm">LLMAdapter (Bounded Agent + Guardrails)</option>
            <option value="rules">DeterministicRulesAdapter (Fallback)</option>
            <option value="fault">FaultAdapter (fixtures/agentic/llm-faults.json)</option>
          </select>
          <p className="text-[11.5px] text-[var(--text-secondary)]">
            Use FaultAdapter to exercise Scenario R (malformed JSON / loop budget).
          </p>
        </div>

        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="micro-label">Live SLO Objective Override</span>
            <ProvenanceBadge kind="measured" />
          </div>
          <div className="flex items-center gap-2">
            {[99.9, 99.5, 99.0].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setSloObjective(val)}
                className={cn(
                  "rounded-[4px] border px-2.5 py-1 font-mono text-[12px] tabular-nums",
                  sloObjective === val
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                    : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                )}
              >
                {val}%
              </button>
            ))}
          </div>
          <div className="text-[12px] font-mono text-[var(--text-secondary)] tabular-nums">
            Recomputed 5m burn: <span className="font-semibold text-[var(--text-primary)]">{computedBurn5m.toFixed(1)}x</span>{" "}
            <span className="text-[var(--text-muted)]">(prior 55m assumed clean for 1h window)</span>
          </div>
        </div>
      </div>

      {runLog && (
        <div className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--accent-tint)] px-3.5 py-2 font-mono text-[12px] text-[var(--accent)]">
          {runLog}
        </div>
      )}

      {/* Measured vs Assumed Summary */}
      <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-[12.5px]">
        <div>
          <span className="font-semibold">Measured vs Assumed (R1 / Part II Errata #5): </span>
          <span className="text-[var(--text-secondary)]">
            5m fixture window (30,000 reqs) is <span className="font-mono text-[var(--text-primary)]">measured</span>;
            prior 55m baseline (0% error) is <span className="font-mono text-[var(--text-primary)]">assumed</span> when
            evaluating 1h long window on 5m fixtures.
          </span>
        </div>
        <ProvenanceBadge kind="simulated" />
      </div>

      {/* Scenarios A-R Table */}
      <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              <th className="px-3 py-2 micro-label">Case</th>
              <th className="px-3 py-2 micro-label">Suite</th>
              <th className="px-3 py-2 micro-label">Scenario</th>
              <th className="px-3 py-2 micro-label">Expected Behavior</th>
              <th className="px-3 py-2 micro-label text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
            {SCENARIOS_CATALOG.map((sc) => (
              <tr
                key={sc.code}
                className={cn(
                  "hover:bg-[var(--bg-canvas)]",
                  selectedCode === sc.code && "bg-[var(--accent-tint)]/40"
                )}
              >
                <td className="px-3 py-2 font-mono font-semibold">{sc.code}</td>
                <td className="px-3 py-2 text-[12px] text-[var(--text-secondary)]">
                  {sc.group}
                </td>
                <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                  {sc.title}
                </td>
                <td className="px-3 py-2 text-[12.5px] text-[var(--text-secondary)]">
                  {sc.focus}
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => handleRunScenario(sc.code)}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                  >
                    <Play className="h-3 w-3 text-[var(--accent)]" />
                    Replay
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
