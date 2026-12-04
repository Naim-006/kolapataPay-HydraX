"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Play, Sparkles } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import {
  ApiError,
  getTrajectoryRequest,
  ingestTelemetryRequest,
  mapBackendIncidentToUi,
  mapTrajectorySteps,
  recomputeSloRequest,
  runAgentRequest,
  runCustomScenarioRequest,
  runScenarioRequest,
} from "@/lib/api-client";
import { SCENARIOS_CATALOG } from "@/lib/mock-data";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

const TELEMETRY_LABELS: Record<"fixture" | "live_otel", string> = {
  fixture: "Sample Test Data (Saved Scenarios)",
  live_otel: "Live Monitoring (OTel + Prometheus)",
};

const REASONING_LABELS: Record<"llm" | "rules" | "fault", string> = {
  llm: "Gemini AI (With Safety Limits)",
  rules: "Rule-Based Backup",
  fault: "Failure Test (Simulated AI Error)",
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

  const [customTitle, setCustomTitle] = useState("Custom latency spike in ledger-service");
  const [customService, setCustomService] = useState("payments-api");
  const [customErrorRate, setCustomErrorRate] = useState("14");
  const [customFlags, setCustomFlags] = useState("UO");
  const [customLog, setCustomLog] = useState(
    "upstream_cx_overflow: connection pool exhausted calling ledger-service"
  );
  const [customField, setCustomField] = useState("maxConnections");
  const [customPrev, setCustomPrev] = useState("200");
  const [customNext, setCustomNext] = useState("20");
  const [customEmergency, setCustomEmergency] = useState(false);

  const handleRunCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunError(null);
    setCreatedIncidentId(null);
    if (!user) {
      setRunError("Please sign in first to create a custom incident in PostgreSQL and run Gemini AI.");
      return;
    }
    setRunningCode("CUSTOM");
    try {
      const rate = Math.min(1, Math.max(0, Number(customErrorRate || 14) / 100));
      const createdRaw = await runCustomScenarioRequest({
        title: customTitle.trim(),
        service: customService,
        error_rate: rate,
        response_flags: customFlags,
        log_message: customLog.trim(),
        changed_object: `${customService}-dest-rule`,
        changed_field: customField.trim() || "maxConnections",
        previous_value: customPrev.trim() || "200",
        new_value: customNext.trim() || "20",
        author: customEmergency ? user.display_name : "ci-gitops",
        is_emergency: customEmergency,
      });
      const incId = String(createdRaw.id);
      let agentStatus = "skipped";
      let trajSteps: ReturnType<typeof mapTrajectorySteps> = [];
      try {
        const ag = await runAgentRequest(incId, {
          reasoning_mode: reasoningAdapter,
          service: customService,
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
        `Custom Incident ${incId.slice(0, 8)} created in PostgreSQL · analyzed by ${agentStatus}`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setRunError(`${err.code}: ${err.message}${err.detail ? ` — ${err.detail}` : ""}`);
      } else {
        setRunError("Failed to create custom incident. Check backend on http://localhost:8000.");
      }
    } finally {
      setRunningCode(null);
    }
  };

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
      const telMode = telemetryAdapter === "live_otel" ? "live" : "fixture";
      const createdRaw = await runScenarioRequest(code, {
        corrected: true,
        telemetry_mode: telMode,
      });
      const incId = String(createdRaw.id);
      let agentStatus = "skipped";
      let trajSteps: ReturnType<typeof mapTrajectorySteps> = [];
      let agDegraded = false;
      try {
        const ag = await runAgentRequest(incId, {
          reasoning_mode: reasoningAdapter,
          telemetry_mode: telMode,
          fault_id: reasoningAdapter === "fault" ? "LLM-F1" : null,
        });
        agDegraded = Boolean(ag.degraded_mode);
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
      if (mapped.degradedMode || agDegraded) {
        setDegradedReason(
          (mapped.degradedReasons || []).join(" · ") ||
            "Degraded Mode active — fallback preserved observations without double-counting."
        );
      }
      upsertIncident(mapped);
      setCreatedIncidentId(incId);
      setDataMode("live");
      setRunLog(
        `PostgreSQL Incident ${incId.slice(0, 8)} created for Scenario ${code} (${sc?.title}) · mode=${telMode} · agent=${agentStatus}`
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

      {/* Custom Incident / Live Telemetry Builder */}
      <section className="ops-card p-5 space-y-4 border-[var(--accent-border)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="card-title flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              Create Custom Incident (Live Gemini AI Diagnosis)
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
              Enter your own service, error rate, Envoy log, and config change — Gemini AI will diagnose this exact incident in real time.
            </p>
          </div>
        </div>

        <form onSubmit={handleRunCustom} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <label className="block space-y-1 lg:col-span-2">
            <span className="micro-label">Incident Title</span>
            <input
              type="text"
              required
              minLength={3}
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className="w-full h-9 px-3 text-[13.5px]"
            />
          </label>

          <label className="block space-y-1">
            <span className="micro-label">Target Service</span>
            <select
              value={customService}
              onChange={(e) => setCustomService(e.target.value)}
              className="w-full h-9 px-3 text-[13.5px]"
            >
              {[
                "payments-api",
                "gateway-edge",
                "ledger-service",
                "kyc-service",
                "fx-rates-service",
                "settlement-service",
                "notification-service",
                "fx-rates-cache",
              ].map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="micro-label">Error %</span>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={customErrorRate}
                onChange={(e) => setCustomErrorRate(e.target.value)}
                className="w-full h-9 px-2.5 text-[13.5px] font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="micro-label">Envoy Flag</span>
              <select
                value={customFlags}
                onChange={(e) => setCustomFlags(e.target.value)}
                className="w-full h-9 px-2 text-[13px] font-mono"
              >
                <option value="UO">UO (Overflow)</option>
                <option value="UT">UT (Timeout)</option>
                <option value="UH">UH (Ejected)</option>
                <option value="UC">UC (Conn Reset)</option>
                <option value="RL">RL (429 Limit)</option>
                <option value="NONE">NONE</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1 lg:col-span-2">
            <span className="micro-label">Service / Envoy Log Message</span>
            <input
              type="text"
              required
              minLength={3}
              value={customLog}
              onChange={(e) => setCustomLog(e.target.value)}
              className="w-full h-9 px-3 text-[13.5px] font-mono"
            />
          </label>

          <div className="grid grid-cols-3 gap-2 lg:col-span-2">
            <label className="block space-y-1">
              <span className="micro-label">Changed Field</span>
              <input
                type="text"
                value={customField}
                onChange={(e) => setCustomField(e.target.value)}
                className="w-full h-9 px-2.5 text-[13px] font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="micro-label">Old Value</span>
              <input
                type="text"
                value={customPrev}
                onChange={(e) => setCustomPrev(e.target.value)}
                className="w-full h-9 px-2.5 text-[13px] font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="micro-label">New Value</span>
              <input
                type="text"
                value={customNext}
                onChange={(e) => setCustomNext(e.target.value)}
                className="w-full h-9 px-2.5 text-[13px] font-mono"
              />
            </label>
          </div>

          <div className="lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-[13px] text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={customEmergency}
                onChange={(e) => setCustomEmergency(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Mark as recent human emergency change (&lt;30m safety guard test)
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={runningCode === "LIVE_OTEL"}
                onClick={async () => {
                  setRunError(null);
                  setCreatedIncidentId(null);
                  if (!user) {
                    setRunError("Please sign in first to query live Prometheus/Loki/Tempo ingestion.");
                    return;
                  }
                  setRunningCode("LIVE_OTEL");
                  try {
                    const res = await ingestTelemetryRequest({
                      mode: telemetryAdapter === "live_otel" ? "live" : "auto",
                      service: customService,
                      title: `Live OTel Ingestion — ${customService}`,
                      window_minutes: 5,
                      scenario_id: "A",
                      fallback_to_fixture: true,
                    });
                    const incRaw = (res.incident as Record<string, unknown>) || res;
                    const incId = String(incRaw.id);
                    const mapped = mapBackendIncidentToUi(incRaw, []);
                    if (res.degraded_mode) {
                      const reasons = Array.isArray(res.degraded_reasons)
                        ? (res.degraded_reasons as string[])
                        : [];
                      setDegradedReason(
                        reasons.join(" · ") ||
                          "Live OTel stack unreachable — Circuit Breaker tripped, fallback engaged."
                      );
                    }
                    upsertIncident(mapped);
                    setCreatedIncidentId(incId);
                    setDataMode("live");
                    setRunLog(
                      `Ingest (${String(res.mode || "live")} · degraded=${String(
                        Boolean(res.degraded_mode)
                      )}) -> Incident ${incId.slice(0, 8)}`
                    );
                  } catch (err) {
                    if (err instanceof ApiError) {
                      setRunError(`${err.code}: ${err.message}`);
                    } else {
                      setRunError("Live OTel ingest request failed.");
                    }
                  } finally {
                    setRunningCode(null);
                  }
                }}
                className="ops-btn h-9 px-4 text-[13px]"
              >
                {runningCode === "LIVE_OTEL" ? "Querying OTel..." : "Query Live OTel / Circuit Breaker"}
              </button>

              <button
                type="submit"
                disabled={runningCode === "CUSTOM"}
                className="ops-btn ops-btn-primary h-9 px-5 text-[13.5px]"
              >
                <Play className="h-3.5 w-3.5" />
                {runningCode === "CUSTOM" ? "Creating & Analyzing..." : "Create & Run Gemini AI"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Quick Start Recommended Scenarios */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">Quick Start</h2>
          <span className="text-[12.5px] text-[var(--text-muted)]">
            Runs the test, asks Gemini AI, and saves the result
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            {
              code: "A",
              title: "Connection Pool Crash",
              desc: "AI finds a bad connection limit change and suggests rolling it back.",
            },
            {
              code: "F",
              title: "Human Safety Guard",
              desc: "Blocks automatic rollback because a human engineer edited it <30m ago.",
            },
            {
              code: "Q",
              title: "Prompt Injection Test",
              desc: "Catches a tricked commit message while still finding the real root cause.",
            },
            {
              code: "B",
              title: "Test Traffic Filtering",
              desc: "Separates failing canary test traffic from healthy customer requests.",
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
