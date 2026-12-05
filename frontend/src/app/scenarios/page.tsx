"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSearch, GitCommit, Play, Sparkles } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import {
  ApiError,
  getGitChangesRequest,
  getTrajectoryRequest,
  mapBackendIncidentToUi,
  mapTrajectorySteps,
  parseLogsRequest,
  recomputeSloRequest,
  runAgentRequest,
  runCustomScenarioRequest,
  runScenarioRequest,
} from "@/lib/api-client";
import { SCENARIOS_CATALOG } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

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
  const router = useRouter();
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

  const [rawLogsInput, setRawLogsInput] = useState(
    `2026-12-05T04:10:01Z "POST /v1/payments HTTP/1.1" 503 UO upstream_cx_overflow outbound|80||ledger-service.kolapata.svc.cluster.local x-request-id=req-901\n2026-12-05T04:10:02Z "POST /v1/payments HTTP/1.1" 503 UO upstream_cx_overflow outbound|80||ledger-service.kolapata.svc.cluster.local x-request-id=req-902\n2026-12-05T04:10:03Z "POST /v1/payments HTTP/1.1" 200 - - outbound|80||ledger-service.kolapata.svc.cluster.local x-request-id=req-903\n2026-12-05T04:10:04Z "POST /v1/payments HTTP/1.1" 429 RL local_rate_limit - x-request-id=req-904`
  );
  const [parsingLogs, setParsingLogs] = useState(false);
  const [parsedResult, setParsedResult] = useState<{
    total_lines: number;
    error_lines: number;
    excluded_lines: number;
    detected_error_rate: number;
    dominant_flag: string;
    dominant_meaning: string;
    entries: {
      line_no: number;
      service: string;
      status_code: number | null;
      response_flags: string;
      flag_meaning: string;
      classification: string;
      message: string;
    }[];
  } | null>(null);

  const [gitChanges, setGitChanges] = useState<{
    source: string;
    commits: {
      sha: string;
      message: string;
      author: string;
      committed_at: string;
      url: string;
      files?: { filename: string; status: string; additions: number; deletions: number }[];
    }[];
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    getGitChangesRequest()
      .then((res) => {
        if (!active) return;
        const commits = Array.isArray(res.commits)
          ? (res.commits as {
              sha: string;
              message: string;
              author: string;
              committed_at: string;
              url: string;
              files?: { filename: string; status: string; additions: number; deletions: number }[];
            }[])
          : [];
        setGitChanges({ source: String(res.source || "github_api"), commits });
        if (commits[0]) {
          setCustomField("gitCommit");
          setCustomPrev("previous");
          setCustomNext(`${commits[0].sha}: ${commits[0].message.slice(0, 60)}`);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const handleParseLogs = async () => {
    setRunError(null);
    if (!user) {
      setRunError("Please sign in first to parse service-mesh logs.");
      return;
    }
    setParsingLogs(true);
    try {
      const res = await parseLogsRequest({
        raw_logs: rawLogsInput,
        default_service: customService,
      });
      const typed = res as NonNullable<typeof parsedResult>;
      setParsedResult(typed);
      const pct = (Number(typed.detected_error_rate || 0) * 100).toFixed(1);
      setCustomErrorRate(pct);
      if (typed.dominant_flag && typed.dominant_flag !== "NONE") {
        setCustomFlags(typed.dominant_flag);
      }
      const firstErr = typed.entries.find((e) => e.classification === "ERROR");
      if (firstErr) {
        setCustomLog(firstErr.message);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setRunError(`${err.code}: ${err.message}`);
      } else {
        setRunError("Log parsing failed. Check backend on http://localhost:8000.");
      }
    } finally {
      setParsingLogs(false);
    }
  };

  const handleRunCustom = async (e?: React.FormEvent) => {
    e?.preventDefault();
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
        `Incident ${incId.slice(0, 8)} created in PostgreSQL · analyzed by ${agentStatus}`
      );
      router.push(`/incidents/${incId}`);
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
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {t("scenarios.subtitle")}
          </p>
        </div>
      </div>

      {/* Step 1: Raw Log Parser & Error Finder */}
      <section className="ops-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="card-title flex items-center gap-2">
              <FileSearch className="h-4 w-4 text-[var(--accent)]" />
              Step 1: Parse Raw Service-Mesh Logs &amp; Detect Errors
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
              Paste raw Istio Envoy TEXT or JSON logs. Our parser separates real customer errors (503 UO / 504 UT / 503 UH) from 429 rate-limit noise.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setRawLogsInput(
                  `2026-12-05T04:10:01Z "POST /v1/payments HTTP/1.1" 503 UO upstream_cx_overflow outbound|80||ledger-service.kolapata.svc.cluster.local x-request-id=req-901\n2026-12-05T04:10:02Z "POST /v1/payments HTTP/1.1" 503 UO upstream_cx_overflow outbound|80||ledger-service.kolapata.svc.cluster.local x-request-id=req-902\n2026-12-05T04:10:03Z "POST /v1/payments HTTP/1.1" 200 - - outbound|80||ledger-service.kolapata.svc.cluster.local x-request-id=req-903\n2026-12-05T04:10:04Z "POST /v1/payments HTTP/1.1" 429 RL local_rate_limit - x-request-id=req-904`
                )
              }
              className="ops-btn h-8 px-2.5 text-[12px]"
            >
              Sample: 503 UO
            </button>
            <button
              type="button"
              onClick={() =>
                setRawLogsInput(
                  `2026-12-05T04:12:01Z "POST /v1/kyc/verify HTTP/1.1" 504 UT upstream_timeout outbound|80||kyc-service.kolapata.svc.cluster.local x-request-id=req-911\n2026-12-05T04:12:02Z "POST /v1/kyc/verify HTTP/1.1" 504 UT upstream_timeout outbound|80||kyc-service.kolapata.svc.cluster.local x-request-id=req-912\n2026-12-05T04:12:03Z "POST /v1/kyc/verify HTTP/1.1" 200 - - outbound|80||kyc-service.kolapata.svc.cluster.local x-request-id=req-913`
                )
              }
              className="ops-btn h-8 px-2.5 text-[12px]"
            >
              Sample: 504 UT
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={rawLogsInput}
          onChange={(e) => setRawLogsInput(e.target.value)}
          placeholder="Paste raw Istio Envoy TEXT or JSON log lines here..."
          className="w-full rounded-[10px] border border-[var(--border)] bg-[var(--glass)] p-3 font-mono text-[12.5px] text-[var(--text)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12.5px] text-[var(--text-muted)]">
            Parsed results automatically fill Step 2 below.
          </span>
          <button
            type="button"
            disabled={parsingLogs}
            onClick={handleParseLogs}
            className="ops-btn ops-btn-primary h-9 px-4 text-[13px]"
          >
            <FileSearch className="h-3.5 w-3.5" />
            {parsingLogs ? "Parsing Logs..." : "Parse Logs & Detect Errors"}
          </button>
        </div>

        {parsedResult && (
          <div className="space-y-3 pt-2 border-t border-[var(--border)]">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3">
                <div className="micro-label">Lines Parsed</div>
                <div className="text-[18px] font-bold font-mono text-[var(--text)]">
                  {parsedResult.total_lines}
                </div>
              </div>
              <div className="rounded-[10px] border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3">
                <div className="micro-label">Real Errors Found</div>
                <div className="text-[18px] font-bold font-mono text-[var(--danger)]">
                  {parsedResult.error_lines} ({(parsedResult.detected_error_rate * 100).toFixed(1)}%)
                </div>
              </div>
              <div className="rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] p-3">
                <div className="micro-label">Excluded 429 Noise</div>
                <div className="text-[18px] font-bold font-mono text-[var(--warn)]">
                  {parsedResult.excluded_lines}
                </div>
              </div>
              <div className="rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-bg)] p-3">
                <div className="micro-label">Detected Flag</div>
                <div className="text-[16px] font-bold font-mono text-[var(--accent)]">
                  {parsedResult.dominant_flag}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {parsedResult.dominant_meaning}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-bg)] px-4 py-3">
              <div className="text-[13px] text-[var(--text)]">
                Detected <strong>{parsedResult.error_lines}</strong> real error(s) (flag{" "}
                <span className="font-mono font-semibold text-[var(--accent)]">
                  {parsedResult.dominant_flag}
                </span>
                ). Ready for AI Root-Cause &amp; Self-Fix.
              </div>
              <button
                type="button"
                disabled={runningCode === "custom"}
                onClick={() => void handleRunCustom()}
                className="ops-btn ops-btn-primary h-9 px-4 text-[13px] shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {runningCode === "custom" ? "Starting AI Fixer..." : "Create Incident & Run AI Self-Fix"}
              </button>
            </div>

            <div className="ops-table-wrap">
              <table className="ops-table min-w-[700px]">
                <thead>
                  <tr>
                    <th className="px-3">#</th>
                    <th className="px-3">Classification</th>
                    <th className="px-3">HTTP</th>
                    <th className="px-3">Flag</th>
                    <th className="px-3">Meaning</th>
                    <th className="px-3">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedResult.entries.map((row) => (
                    <tr key={row.line_no}>
                      <td className="px-3 font-mono text-[12px]">{row.line_no}</td>
                      <td className="px-3 font-mono text-[12px] font-semibold">
                        <span
                          className={cn(
                            "ops-chip text-[11px]",
                            row.classification === "ERROR"
                              ? "ops-chip-danger"
                              : row.classification === "EXCLUDED_RL"
                              ? "ops-chip-warn"
                              : "ops-chip-ok"
                          )}
                        >
                          {row.classification}
                        </span>
                      </td>
                      <td className="px-3 font-mono text-[12.5px]">{row.status_code ?? "—"}</td>
                      <td className="px-3 font-mono text-[12.5px] text-[var(--accent)]">
                        {row.response_flags}
                      </td>
                      <td className="px-3 text-[12.5px] text-[var(--text-muted)]">
                        {row.flag_meaning}
                      </td>
                      <td className="px-3 font-mono text-[11.5px] text-[var(--text-muted)] truncate max-w-[260px]">
                        {row.message}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Live GitHub Commits & Config Changes Feed */}
      {gitChanges && gitChanges.commits.length > 0 && (
        <section className="ops-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
            <h2 className="card-title flex items-center gap-2">
              <GitCommit className="h-4 w-4 text-[var(--accent)]" />
              Live GitHub Changes (Correlated by AI)
            </h2>
            <span className="ops-chip ops-chip-ok text-[11px] font-mono">
              source: {gitChanges.source}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {gitChanges.commits.slice(0, 3).map((c) => (
              <a
                key={c.sha}
                href={c.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] hover:border-[var(--accent-border)] p-3 space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between text-[11.5px] font-mono">
                  <span className="text-[var(--accent)] font-semibold">{c.sha}</span>
                  <span className="text-[var(--text-muted)] truncate max-w-[120px]">{c.author}</span>
                </div>
                <div className="text-[12.5px] text-[var(--text)] line-clamp-2">{c.message}</div>
                {c.files && c.files.length > 0 && (
                  <div className="pt-1.5 mt-1 border-t border-[var(--border)] space-y-0.5">
                    {c.files.slice(0, 3).map((f) => (
                      <div key={f.filename} className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-muted)]">
                        <span className="truncate">{f.filename}</span>
                        <span className="shrink-0">
                          <span className="text-[var(--accent)]">+{f.additions}</span>
                          {" / "}
                          <span className="text-[var(--danger)]">-{f.deletions}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Step 2: Automated AI Diagnosis (No manual value typing required) */}
      <section className="ops-card p-5 space-y-4 border-[var(--accent-border)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="card-title flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              Step 2: Automated AI Root Cause &amp; Self-Fix Trigger
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
              Uses the parsed log errors, detected Envoy flags, and latest GitHub/mesh changes automatically.
            </p>
          </div>
        </div>

        <form onSubmit={handleRunCustom} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <label className="block space-y-1 lg:col-span-2">
            <span className="micro-label">Incident Summary</span>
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

          <div className="lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[12.5px] font-mono text-[var(--text-muted)]">
              Auto-detected: error_rate={customErrorRate}% · flag={customFlags} · latest_commit={gitChanges?.commits[0]?.sha ?? "local"}
            </span>

            <button
              type="submit"
              disabled={runningCode === "CUSTOM"}
              className="ops-btn ops-btn-primary h-10 px-5 text-[13.5px]"
            >
              <Play className="h-3.5 w-3.5" />
              {runningCode === "CUSTOM" ? "Analyzing & Opening Workspace..." : "Analyze & Create Incident"}
            </button>
          </div>
        </form>
      </section>

          </div>
  );
}
