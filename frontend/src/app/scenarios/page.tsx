"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import {
  ApiError,
  getTrajectoryRequest,
  mapBackendIncidentToUi,
  mapTrajectorySteps,
  recomputeSloRequest,
  runAgentRequest,
  runScenarioRequest,
} from "@/lib/api-client";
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
  const { user, services, setServices, dataMode, setDataMode, setDegradedReason, upsertIncident } = useOps();
  const { t } = useI18n();
  const [selectedCode, setSelectedCode] = useState("A");
  const [telemetryAdapter, setTelemetryAdapter] = useState<"fixture" | "live_otel">("fixture");
  const [reasoningAdapter, setReasoningAdapter] = useState<"llm" | "rules" | "fault">(
    "llm"
  );
  const [sloObjective, setSloObjective] = useState<number>(99.9);
  const [runningCode, setRunningCode] = useState<string | null>(null);
  const [createdIncidentId, setCreatedIncidentId] = useState<string | null>(null);
  const [runLog, setRunLog] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const paymentsSvc = services.find((s) => s.id === "payments-api");
  const errorAllowance = Math.max(0.0001, (100 - sloObjective) / 100);
  const observedErr = (paymentsSvc?.userVisibleErrorRate ?? 14.2) / 100;
  const computedBurn5m = observedErr / errorAllowance;

  const handleObjectiveChange = async (val: number) => {
    setSloObjective(val);
    setRunError(null);
    if (!user) return;
    try {
      const res = await recomputeSloRequest({
        service: "payments-api",
        objective: val / 100,
      });
      const shortBurn = Number(res.burn_rate_short ?? computedBurn5m);
      const longBurn = Number(res.burn_rate_long ?? shortBurn * (5 / 60));
      setServices((prev) =>
        prev.map((s) =>
          s.id === "payments-api"
            ? {
                ...s,
                objective: val,
                burnRate5m: Number(shortBurn.toFixed(1)),
                burnRate1h: Number(longBurn.toFixed(1)),
              }
            : s
        )
      );
      setRunLog(
        `PostgreSQL SLO recompute: payments-api objective=${val}% -> 5m burn=${shortBurn.toFixed(1)}x (without re-ingesting)`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setRunError(`${err.code}: ${err.message}`);
      }
    }
  };

  const handleRunScenario = async (code: string) => {
    setSelectedCode(code);
    setRunError(null);
    setCreatedIncidentId(null);
    setDataMode(telemetryAdapter === "fixture" ? "fixture" : "live");
    if (reasoningAdapter === "fault") {
      setDegradedReason("Fault adapter active (fixtures/agentic/llm-faults.json) — guardrails & rules fallback engaged");
    } else {
      setDegradedReason(null);
    }

    const sc = SCENARIOS_CATALOG.find((x) => x.code === code);
    if (!user) {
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
      setRunLog(
        `Preview mode Scenario ${code} (${sc?.title}). Sign in at Operator Sign In to persist in PostgreSQL and run Gemini AI.`
      );
      return;
    }

    setRunningCode(code);
    try {
      const createdRaw = await runScenarioRequest(code, { corrected: true });
      const incId = String(createdRaw.id);
      let agentStatus = "skipped";
      let trajSteps: ReturnType<typeof mapTrajectorySteps> = [];
      try {
        const ag = await runAgentRequest(incId, {
          reasoning_mode: reasoningAdapter,
          fault_id: reasoningAdapter === "fault" ? "LLM-F1" : null,
        });
        agentStatus = `${String(ag.status || "DONE")} (${String(ag.adapter_name || reasoningAdapter)})`;
        const tr = await getTrajectoryRequest(incId);
        const rawSteps = Array.isArray(tr.steps)
          ? (tr.steps as Record<string, unknown>[])
          : [];
        trajSteps = mapTrajectorySteps(rawSteps);
      } catch (agErr) {
        if (agErr instanceof ApiError) {
          agentStatus = `agent error ${agErr.code}`;
        }
      }
      const mapped = mapBackendIncidentToUi(createdRaw, trajSteps);
      upsertIncident(mapped);
      setCreatedIncidentId(incId);
      setDataMode("live");
      setRunLog(
        `PostgreSQL Incident ${incId.slice(0, 8)} created for Scenario ${code} (${sc?.title}) · agent=${agentStatus}`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setRunError(`${err.code}: ${err.message}${err.detail ? ` — ${err.detail}` : ""}`);
      } else {
        setRunError("Backend request failed. Check uvicorn on http://localhost:8000.");
      }
    } finally {
      setRunningCode(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("scenarios.title")}</h1>
            <ProvenanceBadge kind={dataMode === "fixture" ? "fixture data" : "measured"} />
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {t("scenarios.subtitle")}
          </p>
        </div>
      </div>

      {/* Quick Start Recommended Scenarios */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">Quick Start — Recommended Scenarios</h2>
          <span className="text-[12.5px] text-[var(--text-muted)]">
            Runs telemetry + Gemini AI + saves incident to PostgreSQL
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            {
              code: "A",
              title: "Connection Pool Crash",
              desc: "Classic outage: Gemini diagnoses DestinationRule change & proposes rollback.",
            },
            {
              code: "F",
              title: "Human Safety Guard",
              desc: "Blocks auto-rollback because a human made an emergency change <30m ago.",
            },
            {
              code: "Q",
              title: "Prompt Injection Test",
              desc: "Detects & isolates malicious commit text while completing real RCA.",
            },
            {
              code: "B",
              title: "Canary Exclusion Math",
              desc: "Separates failing canary requests from healthy stable user traffic.",
            },
          ].map((item) => (
            <div key={item.code} className="ops-card p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[13px] font-semibold text-[var(--accent)]">
                    Scenario {item.code}
                  </span>
                </div>
                <div className="text-[14.5px] font-semibold text-[var(--text)]">
                  {item.title}
                </div>
                <p className="text-[12.5px] text-[var(--text-muted)] leading-snug">
                  {item.desc}
                </p>
              </div>
              <button
                type="button"
                disabled={runningCode === item.code}
                onClick={() => handleRunScenario(item.code)}
                className="ops-btn ops-btn-primary w-full justify-center h-9 text-[13px]"
              >
                <Play className="h-3.5 w-3.5" />
                {runningCode === item.code ? "Running..." : `Run Scenario ${item.code}`}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Adapter & SLO Config Panel (3 cols >= 1100px, 1 col below) */}
      <div className="grid grid-cols-1 min-[1100px]:grid-cols-3 gap-4">
        <div className="ops-card flex flex-col justify-between gap-3">
          <div className="space-y-2.5 min-w-0">
            <div className="micro-label">{t("scenarios.telemetryAdapter")}</div>
            <select
              aria-label="Telemetry adapter"
              title={TELEMETRY_LABELS[telemetryAdapter]}
              value={telemetryAdapter}
              onChange={(e) => setTelemetryAdapter(e.target.value as "fixture" | "live_otel")}
              className="w-full h-10 pl-3 pr-8 font-mono text-[13.5px] text-ellipsis overflow-hidden whitespace-nowrap"
            >
              <option value="fixture">{TELEMETRY_LABELS.fixture}</option>
              <option value="live_otel">{TELEMETRY_LABELS.live_otel}</option>
            </select>
          </div>
          <p className="text-[13px] text-[var(--text-muted)]">
            {t("scenarios.telemetryHelp")}
          </p>
        </div>

        <div className="ops-card flex flex-col justify-between gap-3">
          <div className="space-y-2.5 min-w-0">
            <div className="micro-label">{t("scenarios.reasoningAdapter")}</div>
            <select
              aria-label="Reasoning adapter"
              title={REASONING_LABELS[reasoningAdapter]}
              value={reasoningAdapter}
              onChange={(e) => setReasoningAdapter(e.target.value as "llm" | "rules" | "fault")}
              className="w-full h-10 pl-3 pr-8 font-mono text-[13.5px] text-ellipsis overflow-hidden whitespace-nowrap"
            >
              <option value="llm">{REASONING_LABELS.llm}</option>
              <option value="rules">{REASONING_LABELS.rules}</option>
              <option value="fault">{REASONING_LABELS.fault}</option>
            </select>
          </div>
          <p className="text-[13px] text-[var(--text-muted)]">
            {t("scenarios.reasoningHelp")}
          </p>
        </div>

        <div className="ops-card flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="micro-label">{t("scenarios.sloOverride")}</span>
              <ProvenanceBadge kind="measured" />
            </div>
            <div
              role="group"
              aria-label="SLO objective target"
              className="ops-glass inline-flex items-center rounded-[12px] p-1 gap-1"
            >
              {[99.9, 99.5, 99.0].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleObjectiveChange(val)}
                  className={cn(
                    "rounded-[8px] px-3 py-1.5 text-[13.5px] font-medium tabular-nums border transition-colors",
                    sloObjective === val
                      ? "bg-[var(--accent-bg)] text-[var(--accent)] border-[var(--accent-border)]"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
                >
                  {val}%
                </button>
              ))}
            </div>
          </div>
          <p className="text-[13.5px] text-[var(--text-muted)] leading-snug">
            {t("scenarios.recomputedPrefix")}{" "}
            <span className="font-semibold tabular-nums text-[var(--text)]">
              {computedBurn5m.toFixed(1)}x
            </span>{" "}
            {t("scenarios.recomputedSuffix")}
          </p>
        </div>
      </div>

      {runError && (
        <div role="alert" className="ops-glass rounded-[12px] border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-[13.5px] text-[var(--danger)]">
          {runError}
        </div>
      )}

      {runLog && (
        <div className="ops-glass rounded-[12px] border-[var(--accent-border)] bg-[var(--accent-bg)] px-4 py-3 font-mono text-[13.5px] text-[var(--accent)] flex flex-wrap items-center justify-between gap-3">
          <span>{runLog}</span>
          {createdIncidentId ? (
            <Link href={`/incidents/${createdIncidentId}`} className="ops-btn ops-btn-primary h-8 px-3 text-[12.5px]">
              {t("scenarios.openIncident")}
            </Link>
          ) : !user ? (
            <Link href="/login" className="ops-btn ops-btn-primary h-8 px-3 text-[12.5px]">
              {t("shell.signIn")}
            </Link>
          ) : null}
        </div>
      )}

      {/* Measured vs Assumed Summary */}
      <div className="ops-glass rounded-[16px] border-l-[3px] border-l-[var(--accent)] px-5 py-3.5 flex items-center justify-between gap-4">
        <p className="flex-1 min-w-[240px] text-[14px] text-[var(--text-muted)]">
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
        <table className="ops-table min-w-[880px]">
          <colgroup>
            <col className="w-[64px]" />
            <col className="w-[180px]" />
            <col className="w-[280px]" />
            <col />
            <col className="w-[120px]" />
          </colgroup>
          <thead>
            <tr>
              <th className="px-4 whitespace-nowrap">{t("scenarios.col.case")}</th>
              <th className="px-4 whitespace-nowrap">{t("scenarios.col.suite")}</th>
              <th className="px-4 whitespace-nowrap">{t("scenarios.col.scenario")}</th>
              <th className="px-4 whitespace-nowrap">{t("scenarios.col.expected")}</th>
              <th className="px-4 text-right whitespace-nowrap">
                {t("scenarios.col.action")}
              </th>
            </tr>
          </thead>
          <tbody>
            {SCENARIOS_CATALOG.map((sc, idx) => {
              const isNewGroup =
                idx > 0 && sc.group !== SCENARIOS_CATALOG[idx - 1].group;
              return (
                <React.Fragment key={sc.code}>
                  {isNewGroup && (
                    <tr aria-hidden="true" className="hover:!bg-transparent">
                      <td
                        colSpan={5}
                        className="!p-0 !h-2 border-y border-[var(--border)] bg-[var(--underlayer)]"
                      />
                    </tr>
                  )}
                  <tr
                    className={cn(
                      selectedCode === sc.code && "bg-[var(--accent-bg)]/40"
                    )}
                  >
                    <td className="px-4 font-mono text-[14.5px] font-semibold text-[var(--text)] whitespace-nowrap">
                      {sc.code}
                    </td>
                    <td className="px-4 text-[14px] text-[var(--text-muted)] whitespace-nowrap">
                      {sc.group}
                    </td>
                    <td className="px-4 font-medium text-[var(--text)]">
                      {sc.title}
                    </td>
                    <td className="px-4 text-[14px] text-[var(--text-muted)]">
                      <span title={sc.focus} className="line-clamp-2">
                        {sc.focus}
                      </span>
                    </td>
                    <td className="px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={runningCode === sc.code}
                        onClick={() => handleRunScenario(sc.code)}
                        className="ops-btn h-9 min-h-[36px] px-3 text-[13px]"
                      >
                        <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
                        {runningCode === sc.code ? "Running..." : t("scenarios.replay")}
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
