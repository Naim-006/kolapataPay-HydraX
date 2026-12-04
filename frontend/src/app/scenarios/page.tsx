"use client";

import React, { useState } from "react";
import { Play } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { SCENARIOS_CATALOG } from "@/lib/mock-data";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

const TELEMETRY_LABELS: Record<"fixture" | "live_otel", string> = {
  fixture: "FixtureAdapter (fixtures/corrected + advanced)",
  live_otel: "LiveLocalAdapter (OTel Collector + Prom/Loki/Tempo)",
};

const REASONING_LABELS: Record<"llm" | "rules" | "fault", string> = {
  llm: "LLMAdapter (Bounded Agent + Guardrails)",
  rules: "DeterministicRulesAdapter (Fallback)",
  fault: "FaultAdapter (fixtures/agentic/llm-faults.json)",
};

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
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">Scenario Runner</h1>
            <ProvenanceBadge kind={dataMode === "fixture" ? "fixture data" : "measured"} />
          </div>
          <p className="mt-1 text-[14px] text-[var(--text-muted)]">
            Replay Scenarios A–R, swap Hexagonal adapters by configuration, and recompute
            burn rates on stored telemetry without code changes.
          </p>
        </div>
      </div>

      {/* Adapter & SLO Config Panel (3 cols >= 1100px, 1 col below) */}
      <div className="grid grid-cols-1 min-[1100px]:grid-cols-3 gap-4">
        <div className="ops-card flex flex-col justify-between gap-3">
          <div className="space-y-2.5 min-w-0">
            <div className="micro-label">Telemetry Port Adapter</div>
            <select
              aria-label="Telemetry adapter"
              title={TELEMETRY_LABELS[telemetryAdapter]}
              value={telemetryAdapter}
              onChange={(e) => setTelemetryAdapter(e.target.value as "fixture" | "live_otel")}
              className="w-full h-9 px-3 font-mono text-[12.5px] text-ellipsis overflow-hidden whitespace-nowrap"
            >
              <option value="fixture">{TELEMETRY_LABELS.fixture}</option>
              <option value="live_otel">{TELEMETRY_LABELS.live_otel}</option>
            </select>
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">
            Swaps MetricsQuery, LogQuery, TraceQuery ports via config.
          </p>
        </div>

        <div className="ops-card flex flex-col justify-between gap-3">
          <div className="space-y-2.5 min-w-0">
            <div className="micro-label">Reasoning Port Adapter</div>
            <select
              aria-label="Reasoning adapter"
              title={REASONING_LABELS[reasoningAdapter]}
              value={reasoningAdapter}
              onChange={(e) => setReasoningAdapter(e.target.value as "llm" | "rules" | "fault")}
              className="w-full h-9 px-3 font-mono text-[12.5px] text-ellipsis overflow-hidden whitespace-nowrap"
            >
              <option value="llm">{REASONING_LABELS.llm}</option>
              <option value="rules">{REASONING_LABELS.rules}</option>
              <option value="fault">{REASONING_LABELS.fault}</option>
            </select>
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">
            Use FaultAdapter to exercise Scenario R (malformed JSON / loop budget).
          </p>
        </div>

        <div className="ops-card flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="micro-label">Live SLO Objective Override</span>
              <ProvenanceBadge kind="measured" />
            </div>
            <div
              role="group"
              aria-label="SLO objective target"
              className="inline-flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] p-1 gap-0.5"
            >
              {[99.9, 99.5, 99.0].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSloObjective(val)}
                  className={cn(
                    "rounded-[6px] px-3 py-1 font-mono text-[12.5px] font-medium tabular-nums transition-colors",
                    sloObjective === val
                      ? "bg-[var(--accent-bg)] text-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
                >
                  {val}%
                </button>
              ))}
            </div>
          </div>
          <p className="text-[13px] text-[var(--text-muted)] leading-snug">
            Recomputed 5m burn:{" "}
            <span className="font-mono font-semibold tabular-nums text-[var(--text)]">
              {computedBurn5m.toFixed(1)}x
            </span>{" "}
            (prior 55m assumed clean for 1h window)
          </p>
        </div>
      </div>

      {runLog && (
        <div className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--accent-bg)] px-4 py-2.5 font-mono text-[12.5px] text-[var(--accent)]">
          {runLog}
        </div>
      )}

      {/* Measured vs Assumed Summary */}
      <div className="rounded-[12px] border border-[var(--border)] border-l-[3px] border-l-[var(--accent)] bg-[var(--surface)] px-5 py-3 flex items-center justify-between gap-4">
        <p className="flex-1 min-w-[240px] text-[13px] text-[var(--text-muted)]">
          <span className="text-[var(--text)]">
            Measured vs Assumed (R1 / Part II Errata #5):
          </span>{" "}
          5m fixture window (30,000 reqs) is{" "}
          <strong className="font-semibold text-[var(--text)]">measured</strong>; prior 55m
          baseline (0% error) is{" "}
          <strong className="font-semibold text-[var(--text)]">assumed</strong> when evaluating
          1h long window on 5m fixtures.
        </p>
        <ProvenanceBadge kind="simulated" className="shrink-0" />
      </div>

      {/* Scenarios A-R Table */}
      <div className="ops-table-wrap">
        <table className="ops-table min-w-[820px]">
          <colgroup>
            <col className="w-[56px]" />
            <col className="w-[170px]" />
            <col className="w-[260px]" />
            <col />
            <col className="w-[110px]" />
          </colgroup>
          <thead>
            <tr>
              <th className="px-4 whitespace-nowrap">Case</th>
              <th className="px-4 whitespace-nowrap">Suite</th>
              <th className="px-4 whitespace-nowrap">Scenario</th>
              <th className="px-4 whitespace-nowrap">Expected Behavior</th>
              <th className="px-4 text-right whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody>
            {SCENARIOS_CATALOG.map((sc, idx) => {
              const isNewGroup =
                idx > 0 && sc.group !== SCENARIOS_CATALOG[idx - 1].group;
              return (
                <React.Fragment key={sc.code}>
                  {isNewGroup && (
                    <tr
                      aria-hidden="true"
                      className="bg-[var(--bg)] hover:!bg-[var(--bg)]"
                    >
                      <td
                        colSpan={5}
                        className="!p-0 h-2 !min-h-0 border-y border-[var(--border)]"
                      />
                    </tr>
                  )}
                  <tr
                    className={cn(
                      selectedCode === sc.code && "bg-[var(--accent-bg)]/45"
                    )}
                  >
                    <td className="px-4 font-mono font-semibold text-[var(--text)] whitespace-nowrap">
                      {sc.code}
                    </td>
                    <td className="px-4 text-[13px] text-[var(--text-muted)] whitespace-nowrap">
                      {sc.group}
                    </td>
                    <td className="px-4 font-medium text-[var(--text)]">
                      {sc.title}
                    </td>
                    <td className="px-4 text-[13px] text-[var(--text-muted)]">
                      <span title={sc.focus} className="line-clamp-2">
                        {sc.focus}
                      </span>
                    </td>
                    <td className="px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleRunScenario(sc.code)}
                        className="ops-btn text-[12.5px]"
                      >
                        <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
                        Replay
                      </button>
                    </td>
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
