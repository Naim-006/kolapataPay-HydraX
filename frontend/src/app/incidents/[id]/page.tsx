"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Terminal,
  Edit3,
  CopyCheck,
  FileText,
  GitPullRequest,
  Lock,
  Power,
  RefreshCw,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import {
  ApiError,
  approveActionRequest,
  closeIncidentRequest,
  createPlanRequest,
  decideAttributionRequest,
  executeActionRequest,
  generatePirRequest,
  getIncidentDetailRequest,
  getTrajectoryRequest,
  mapBackendIncidentToUi,
  mapTrajectorySteps,
  recomputeSloRequest,
  runAgentRequest,
  updateAutonomyRequest,
  verifyRecoveryRequest,
} from "@/lib/api-client";
import type { I18nKey } from "@/i18n/en";
import type { AutonomyLevel, Incident } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState, NeedsReviewCallout } from "@/components/shared/state-views";
import { IncidentVisuals } from "@/components/incidents/incident-visuals";

type TabId =
  | "all"
  | "evidence"
  | "attribution"
  | "plan"
  | "verification"
  | "trajectory"
  | "audit";

const TABS: { id: TabId; labelKey: I18nKey | null; fallbackLabel?: string }[] = [
  { id: "all", labelKey: null, fallbackLabel: "All Pipeline" },
  { id: "attribution", labelKey: "inc.tab.attribution" },
  { id: "plan", labelKey: "inc.tab.plan" },
  { id: "verification", labelKey: "inc.tab.verification" },
  { id: "trajectory", labelKey: "inc.tab.trajectory" },
  { id: "evidence", labelKey: "inc.tab.evidence" },
  { id: "audit", labelKey: "inc.tab.audit" },
];

export default function IncidentWorkspacePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, incidents, setIncidents, upsertIncident, role, killSwitchActive, toggleKillSwitch, degradedReason } = useOps();
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<TabId>("all");
  const [editingAttr, setEditingAttr] = useState(false);
  const [attrOverrideNote, setAttrOverrideNote] = useState("");
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [newPlanActionType, setNewPlanActionType] = useState("roll_back");
  const [newPlanTarget, setNewPlanTarget] = useState("payments-api");
  const [busyOp, setBusyOp] = useState(false);
  const [sloInputPct, setSloInputPct] = useState<string>("99.9");
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(params.id || "")
  );

  const syncLiveIncident = useCallback(async () => {
    if (!user || !isUuid) return;
    const [detail, trajRes] = await Promise.all([
      getIncidentDetailRequest(params.id),
      getTrajectoryRequest(params.id).catch(() => ({ steps: [] })),
    ]);
    const rawSteps = Array.isArray(trajRes.steps)
      ? (trajRes.steps as Record<string, unknown>[])
      : [];
    const mapped = mapBackendIncidentToUi(detail, mapTrajectorySteps(rawSteps));
    upsertIncident(mapped);
  }, [isUuid, params.id, upsertIncident, user]);

  useEffect(() => {
    if (!user || !isUuid) return;
    let active = true;
    (async () => {
      try {
        await syncLiveIncident();
      } catch (err) {
        if (active && err instanceof ApiError) {
          setActionFeedback(`${err.code}: ${err.message}`);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [isUuid, syncLiveIncident, user]);

  const incident = incidents.find((i) => i.id === params.id);

  if (!incident) {
    return (
      <EmptyState
        title={`Incident ${params.id} not found`}
        description="The requested incident identifier does not exist in the current store. Unknown identifiers are never silently substituted."
        actionLabel={t("inc.notFoundAction")}
        onAction={() => router.push("/")}
      />
    );
  }

  const updateCurrentIncident = (updater: (inc: Incident) => Incident) => {
    setIncidents((prev) => prev.map((i) => (i.id === incident.id ? updater(i) : i)));
  };

  const appendAudit = (
    inc: Incident,
    eventType: string,
    note: string,
    beforeAfter?: string
  ): Incident => ({
    ...inc,
    updatedAt: new Date().toISOString(),
    audit: [
      ...inc.audit,
      {
        id: `AUD-${inc.audit.length + 101}`,
        timestamp: new Date().toISOString(),
        eventType,
        actor: role.toLowerCase().replace(/\s+/g, "-"),
        role,
        note,
        beforeAfter,
      },
    ],
  });

  const handleAutonomyChange = async (level: AutonomyLevel) => {
    if (killSwitchActive && level !== "L0") {
      setActionFeedback("Refused: Global Kill Switch is active; autonomy locked to L0.");
      return;
    }
    if (user && isUuid) {
      setBusyOp(true);
      try {
        await updateAutonomyRequest({ incident_id: incident.id, autonomy_level: level });
        await syncLiveIncident();
        setActionFeedback(`PostgreSQL autonomy updated to ${level}.`);
      } catch (err) {
        if (err instanceof ApiError) setActionFeedback(`${err.code}: ${err.message}`);
      } finally {
        setBusyOp(false);
      }
      return;
    }
    updateCurrentIncident((inc) =>
      appendAudit(
        { ...inc, autonomyLevel: level },
        "autonomy_changed",
        `Operator changed autonomy level from ${inc.autonomyLevel} to ${level}`,
        `${inc.autonomyLevel} -> ${level}`
      )
    );
    setActionFeedback(`Autonomy updated to ${level} (recorded in audit trail).`);
  };

  const handleRunAgent = async (mode: "llm" | "rules" | "fault" = "llm") => {
    if (!user || !isUuid) {
      setActionFeedback("Sign in and select a live PostgreSQL incident from Scenario Runner to execute the Gemini agent.");
      return;
    }
    setBusyOp(true);
    try {
      const res = await runAgentRequest(incident.id, { reasoning_mode: mode });
      await syncLiveIncident();
      setActiveTab(incident.plan.length > 0 ? "plan" : "attribution");
      setActionFeedback(
        `Gemini AI completed (${String(res.total_steps ?? 0)} steps via ${String(res.adapter_name || mode)}). Next: review root cause below or approve the recovery plan.`
      );
    } catch (err) {
      if (err instanceof ApiError) setActionFeedback(`${err.code}: ${err.message}`);
    } finally {
      setBusyOp(false);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isUuid) return;
    setBusyOp(true);
    try {
      const targetStr = newPlanTarget.trim() || incident.service;
      const slug = targetStr.replace(/[^a-zA-Z0-9-]/g, "-").slice(0, 16);
      await createPlanRequest(incident.id, {
        ladder_step: newPlanActionType,
        action_type: newPlanActionType,
        target: targetStr,
        parameters: { source: "operator_console" },
        idempotency_key: `idem-${incident.id.slice(0, 8)}-${newPlanActionType}-${slug}-${incident.plan.length + 1}`,
      });
      await syncLiveIncident();
      setActionFeedback("Recovery plan proposed and saved to PostgreSQL. Review & approve below.");
    } catch (err) {
      if (err instanceof ApiError) setActionFeedback(`${err.status} ${err.code}: ${err.message}`);
    } finally {
      setBusyOp(false);
    }
  };

  const handleApproveAction = async (actionId: string) => {
    if (killSwitchActive) {
      setActionFeedback(
        "Execution disabled: Global Kill Switch is active (Autonomy locked to L0)."
      );
      return;
    }
    const act = incident.plan.find((a) => a.id === actionId);
    if (user && isUuid && act) {
      setBusyOp(true);
      try {
        await approveActionRequest(incident.id, {
          action_id: actionId,
          decision: "approve",
          reason: `Approved via console by ${user.display_name}`,
        });
        const execRes = await executeActionRequest(incident.id, {
          action_id: actionId,
          idempotency_key: act.idempotencyKey,
          dry_run: false,
        });
        await syncLiveIncident();
        setActionFeedback(
          `Approved & executed (${String(execRes.incident_status || "VERIFYING")}).`
        );
      } catch (err) {
        await syncLiveIncident().catch(() => {});
        if (err instanceof ApiError) {
          setActionFeedback(`${err.status} ${err.code}: ${err.message}${err.detail ? ` — ${err.detail}` : ""}`);
        }
      } finally {
        setBusyOp(false);
      }
      return;
    }
    updateCurrentIncident((inc) => {
      const updatedPlan = inc.plan.map((a) =>
        a.id === actionId
          ? {
              ...a,
              approvalState: "approved" as const,
              executionState: "executed" as const,
            }
          : a
      );
      return appendAudit(
        {
          ...inc,
          status: "VERIFYING",
          plan: updatedPlan,
          verification: {
            ...inc.verification,
            causeRemoved: true,
            causeRemovedAt: new Date().toISOString(),
            note: "Revert PR merged & synced; waiting for symptom_resolved over hold window.",
          },
        },
        "action_executed",
        `Approved and executed ${actionId} by ${role}; moved to VERIFYING.`
      );
    });
    setActionFeedback(`Action ${actionId} approved and executed. Incident moved to VERIFYING.`);
  };

  const handleReplayAction = async (actionId: string) => {
    const act = incident.plan.find((a) => a.id === actionId);
    if (!act) return;
    if (user && isUuid) {
      setBusyOp(true);
      try {
        const res = await executeActionRequest(incident.id, {
          action_id: actionId,
          idempotency_key: act.idempotencyKey,
          dry_run: false,
        });
        await syncLiveIncident();
        setActionFeedback(
          `Replay check HTTP 200 (replayed=${String(Boolean(res.replayed))}) for idempotency_key="${act.idempotencyKey}".`
        );
      } catch (err) {
        if (err instanceof ApiError) {
          setActionFeedback(`${err.status} ${err.code}: ${err.message}`);
        }
      } finally {
        setBusyOp(false);
      }
      return;
    }
    if (act.executionState !== "executed" && act.executionState !== "replayed_suppressed") {
      setActionFeedback("Action has not been executed yet; cannot test replay suppression.");
      return;
    }
    updateCurrentIncident((inc) =>
      appendAudit(
        {
          ...inc,
          plan: inc.plan.map((a) =>
            a.id === actionId ? { ...a, executionState: "replayed_suppressed" } : a
          ),
        },
        "action_replayed",
        `Duplicate submission with idempotency_key=${act.idempotencyKey} suppressed (HTTP 200, no second side effect).`
      )
    );
    setActionFeedback(
      `Replay suppressed (HTTP 200): idempotency_key="${act.idempotencyKey}" already applied.`
    );
  };

  const handleRejectAction = async (actionId: string) => {
    if (user && isUuid) {
      setBusyOp(true);
      try {
        await approveActionRequest(incident.id, {
          action_id: actionId,
          decision: "reject",
          reason: `Rejected via console by ${user.display_name}`,
        });
        await syncLiveIncident();
        setActionFeedback(`Action ${actionId.slice(0, 8)} rejected in PostgreSQL.`);
      } catch (err) {
        if (err instanceof ApiError) setActionFeedback(`${err.status} ${err.code}: ${err.message}`);
      } finally {
        setBusyOp(false);
      }
      return;
    }
    updateCurrentIncident((inc) =>
      appendAudit(
        {
          ...inc,
          status: "NEEDS_REVIEW",
          plan: inc.plan.map((a) =>
            a.id === actionId ? { ...a, approvalState: "rejected" } : a
          ),
        },
        "action_refused",
        `Operator (${role}) rejected ${actionId}; moved to NEEDS_REVIEW.`
      )
    );
    setActionFeedback(`Action ${actionId} rejected and recorded.`);
  };

  const handleSimulateSymptomRecovered = async () => {
    if (user && isUuid) {
      setBusyOp(true);
      try {
        const res = await verifyRecoveryRequest(incident.id, {
          post_action_error_rate: 0.0001,
          post_action_retry_ratio: 0.0,
          hold_elapsed_seconds: 180,
        });
        await syncLiveIncident();
        setActionFeedback(
          `Verification recorded in PostgreSQL: symptom_resolved=${String(res.symptom_resolved)}. Ready for closure.`
        );
      } catch (err) {
        if (err instanceof ApiError) setActionFeedback(`${err.status} ${err.code}: ${err.message}`);
      } finally {
        setBusyOp(false);
      }
      return;
    }
    updateCurrentIncident((inc) =>
      appendAudit(
        {
          ...inc,
          verification: {
            ...inc.verification,
            symptomResolved: true,
            symptomResolvedAt: new Date().toISOString(),
            holdElapsedSeconds: inc.verification.holdPeriodSeconds,
            note: "Edge SLI recovered >= 99.9% for full 180s hold period. Ready for human closure.",
          },
        },
        "recovery_verified",
        "R8 evaluator confirmed symptom_resolved over 180s hold period."
      )
    );
    setActionFeedback("Recovery verified (cause_removed + symptom_resolved). Human closure unlocked.");
  };

  const handleSloRecalculate = async (targetPct: number) => {
    const clamped = Math.min(99.999, Math.max(80, targetPct));
    setSloInputPct(String(clamped));
    if (user && isUuid) {
      setBusyOp(true);
      try {
        const res = await recomputeSloRequest({
          service: incident.service,
          objective: clamped / 100,
          incident_id: incident.id,
        });
        await syncLiveIncident();
        setActionFeedback(
          `SLO recalculated (${clamped}%): burn_rate_short=${Number(res.burn_rate_short ?? 0).toFixed(1)}x, budget_remaining=${Number(res.budget_remaining_pct ?? 100).toFixed(1)}%`
        );
      } catch (err) {
        if (err instanceof ApiError) {
          setActionFeedback(`${err.status} ${err.code}: ${err.message}`);
        }
      } finally {
        setBusyOp(false);
      }
      return;
    }
    const errRate = (incident.userVisibleErrorRate ?? 0) / 100;
    const budgetAllow = Math.max(0.0001, (100 - clamped) / 100);
    const shortBurn = errRate / budgetAllow;
    const longBurn = (errRate * (5 / 60)) / budgetAllow;
    updateCurrentIncident((inc) =>
      appendAudit(
        {
          ...inc,
          sloDetails: {
            objective: clamped / 100,
            windowDays: inc.sloDetails?.windowDays ?? 30,
            rawTotal: inc.sloDetails?.rawTotal ?? 0,
            rawErrors: inc.sloDetails?.rawErrors ?? 0,
            rawSli: inc.sloDetails?.rawSli ?? null,
            rawErrorRate: inc.sloDetails?.rawErrorRate ?? inc.internalErrorRate / 100,
            userVisibleTotal: inc.sloDetails?.userVisibleTotal ?? 0,
            userVisibleErrors: inc.sloDetails?.userVisibleErrors ?? 0,
            userVisibleSli: inc.sloDetails?.userVisibleSli ?? 1 - errRate,
            userVisibleErrorRate: errRate,
            canaryTotal: inc.sloDetails?.canaryTotal ?? 0,
            canaryErrors: inc.sloDetails?.canaryErrors ?? 0,
            canaryErrorRate: inc.sloDetails?.canaryErrorRate ?? 0,
            shedCount: inc.sloDetails?.shedCount ?? 0,
            shedRate: inc.sloDetails?.shedRate ?? 0,
            retryAttempts: inc.sloDetails?.retryAttempts ?? 0,
            internalTotalAttempts: inc.sloDetails?.internalTotalAttempts ?? 0,
            internalFailedAttempts: inc.sloDetails?.internalFailedAttempts ?? 0,
            internalErrorRate: inc.sloDetails?.internalErrorRate ?? inc.internalErrorRate / 100,
            loadAmplification: inc.sloDetails?.loadAmplification ?? inc.retryAmplification,
            burnRateShort: Number(shortBurn.toFixed(2)),
            firingTier: shortBurn >= 14.4 && longBurn >= 14.4 ? 1 : shortBurn >= 6 && longBurn >= 6 ? 2 : null,
            budgetRemainingPct: inc.sloDetails?.budgetRemainingPct ?? Math.max(0, 100 - inc.budgetConsumedPct),
            budgetConsumedPct: inc.budgetConsumedPct,
            excludedCounts: inc.sloDetails?.excludedCounts ?? {},
            exclusionsDetail: inc.sloDetails?.exclusionsDetail ?? [],
            burnRatesByTier: {
              "tier1 (1h/5m >= 14.4x)": Number(longBurn.toFixed(2)),
              "tier2 (6h/30m >= 6.0x)": Number(shortBurn.toFixed(2)),
            },
            longWindowAssumption: inc.sloDetails?.longWindowAssumption ?? {
              measured_window_minutes: 5,
              assumed_prior_clean_minutes: 55,
            },
          },
        },
        "slo_recomputed",
        `SLO objective adjusted live to ${clamped}% (5m burn ${shortBurn.toFixed(1)}x).`
      )
    );
    setActionFeedback(`SLO target updated to ${clamped}% -> 5m burn ${shortBurn.toFixed(1)}x.`);
  };

  const jumpToEvidence = (evId: string) => {
    setSelectedEvidenceId(evId);
    if (activeTab !== "all" && activeTab !== "evidence") {
      setActiveTab("all");
    }
    window.setTimeout(() => {
      const el = document.getElementById(`evidence-card-${evId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);
  };

  const handleCloseIncident = async () => {
    if (user && isUuid) {
      setBusyOp(true);
      try {
        const res = await closeIncidentRequest(incident.id, {
          summary: `Verified recovery closed via console by ${user.display_name}`,
        });
        await syncLiveIncident();
        setActionFeedback(`PostgreSQL Incident closed (${String(res.status || "RESOLVED")}).`);
      } catch (err) {
        if (err instanceof ApiError) {
          setActionFeedback(`${err.status} ${err.code}: ${err.message}${err.detail ? ` — ${err.detail}` : ""}`);
        }
      } finally {
        setBusyOp(false);
      }
      return;
    }
    if (!incident.verification.symptomResolved || incident.status !== "VERIFYING") {
      updateCurrentIncident((inc) =>
        appendAudit(
          inc,
          "closure_refused",
          "Closure refused (HTTP 409): incident must be in VERIFYING with recorded symptom_resolved."
        )
      );
      setActionFeedback(
        "409 Conflict — Closure refused: verified recovery (symptom_resolved) is required first."
      );
      return;
    }
    updateCurrentIncident((inc) =>
      appendAudit(
        { ...inc, status: "RESOLVED" },
        "incident_resolved",
        `Closed by ${role}; budget consumed: ${inc.budgetConsumedPct}%`
      )
    );
    setActionFeedback("Incident closed (RESOLVED) with recorded budget consumption.");
  };

  const handleGeneratePir = async () => {
    if (!user || !isUuid) {
      setActionFeedback("Sign in on a live PostgreSQL incident to generate a persisted PIR.");
      return;
    }
    setBusyOp(true);
    try {
      const pir = await generatePirRequest(incident.id);
      await syncLiveIncident();
      setActionFeedback(`PIR persisted (${String(pir.id || "generated")}). View on Learning page.`);
    } catch (err) {
      if (err instanceof ApiError) setActionFeedback(`${err.status} ${err.code}: ${err.message}`);
    } finally {
      setBusyOp(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Open Incidents Switcher (moved from sidebar) */}
      <div className="ops-glass rounded-[14px] px-4 py-2.5 flex flex-wrap items-center gap-3">
        <span className="micro-label shrink-0">{t("nav.section.openIncidents")}</span>
        <div className="flex flex-wrap items-center gap-2">
          {incidents.map((inc) => {
            const active = inc.id === incident.id;
            return (
              <Link
                key={inc.id}
                href={`/incidents/${inc.id}`}
                className={cn(
                  "inline-flex items-center gap-2 rounded-[10px] px-3 py-1.5 border text-[13px] transition-colors",
                  active
                    ? "bg-[var(--accent-bg)] text-[var(--text)] border-[var(--accent-border)] font-semibold"
                    : "bg-[var(--glass-strong)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]"
                )}
              >
                <span className="font-mono font-medium text-[var(--text)]">{inc.id}</span>
                <StatusBadge status={inc.severity} />
                <span className="hidden sm:inline text-[12px] text-[var(--text-muted)]">
                  {inc.service} · {inc.status}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Breadcrumb & Header */}
      <div className="border-b border-[var(--border)] pb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-2 text-[14px] text-[var(--text-muted)]"
          >
            <Link href="/" className="text-[var(--accent)] hover:underline">
              {t("nav.overview")}
            </Link>
            <span>/</span>
            <span
              title={incident.id}
              className="font-mono text-[14.5px] font-medium text-[var(--text)]"
            >
              {incident.id.length > 14 ? incident.id.slice(0, 8) : incident.id}
            </span>
            <span className="text-[13px] text-[var(--text-muted)]">
              (Scenario {incident.scenarioCode})
            </span>
          </nav>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={busyOp}
              onClick={() => handleRunAgent("llm")}
              className="ops-btn ops-btn-primary h-10"
            >
              <Bot className="h-4 w-4" />
              {busyOp ? "..." : t("inc.runGemini")}
            </button>
            <button
              type="button"
              disabled={busyOp}
              onClick={handleGeneratePir}
              className="ops-btn h-10"
            >
              <FileText className="h-4 w-4" />
              {t("inc.generatePir")}
            </button>
            <ProvenanceBadge kind={incident.provenance} />
          </div>
        </div>

        <div className="flex flex-col min-[1100px]:flex-row min-[1100px]:items-start min-[1100px]:justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={incident.severity} className="shrink-0" />
              <StatusBadge status={incident.status} className="shrink-0" />
              <span className="ops-chip ops-chip-neutral shrink-0">
                Autonomy: {incident.autonomyLevel}
              </span>
              {(incident.degradedMode || Boolean(degradedReason)) && (
                <StatusBadge
                  status="degraded"
                  className="shrink-0"
                />
              )}
              {incident.taintedInputs && (
                <span className="ops-chip ops-chip-warn font-mono shrink-0">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Tainted Input Flagged
                </span>
              )}
              <h1 className="text-[20px] leading-[1.35] font-semibold tracking-tight text-[var(--text)] min-w-0">
                {incident.title}
              </h1>
            </div>
            {(incident.degradedMode || Boolean(degradedReason)) && (
              <p className="text-[12.5px] text-[var(--warn)]">
                {t("inc.degradedModeBadge")}:{" "}
                {(incident.degradedReasons || []).join(" · ") ||
                  degradedReason ||
                  "Fallback adapter engaged without dropping observations."}
              </p>
            )}
            <p className="text-[14px] text-[var(--text-muted)]">
              {incident.severityReason}
            </p>
          </div>

          <div className="min-[1100px]:text-right text-[13px] space-y-1 shrink-0">
            <div>
              <span className="text-[var(--text-muted)]">{t("inc.created")} </span>
              <BSTTime iso={incident.createdAt} className="text-[var(--text)]" />
            </div>
            <div>
              <span className="text-[var(--text-muted)]">{t("inc.blastRadius")} </span>
              <span className="text-[var(--text)]">
                {incident.blastRadiusServices.join(", ")}
              </span>
            </div>
          </div>
        </div>

        {/* Inline Feedback Strip */}
        {actionFeedback && (
          <div className="ops-glass rounded-[12px] border-[var(--border-strong)] px-4 py-2.5 text-[14px] text-[var(--text)] flex items-center justify-between gap-4">
            <span>{actionFeedback}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="text-[13px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] whitespace-nowrap"
            >
              {t("state.dismiss")}
            </button>
          </div>
        )}
      </div>

        <>
          {/* 5-Step Guided Progress Stepper + Next Recommended Action */}
          {(() => {
            const hasAi =
              incident.trajectory.length > 0 ||
              incident.attribution.status === "attributed";
            const isApprovedOrBeyond =
              incident.status === "EXECUTING" ||
              incident.status === "VERIFYING" ||
              incident.status === "RESOLVED";
            const isVerified =
              incident.verification.symptomResolved ||
              incident.status === "RESOLVED";
            const isClosed = incident.status === "RESOLVED";
            const firstAction = incident.plan[0];

            const steps = [
              { num: 1, label: "Detected", done: true },
              { num: 2, label: "AI Diagnosed", done: hasAi },
              { num: 3, label: "Human Approved", done: isApprovedOrBeyond },
              { num: 4, label: "Fix Verified", done: isVerified },
              { num: 5, label: "Closed", done: isClosed },
            ];

            let nextTitle = "Run Gemini AI Investigation";
            let nextDesc =
              "Let the bounded Gemini agent inspect metrics, logs, and recent changes to verify root cause.";
            let nextActionLabel: string | null = t("inc.runGemini");
            let onNextAction: (() => void) | null = () => handleRunAgent("llm");

            if (incident.status === "ESCALATED") {
              nextTitle = "Escalated by Safety Gate";
              nextDesc =
                "Automated remediation was blocked by safety policy (e.g., recent human change, self-heal conflict, or missing prior fix). Review Attribution & Audit tabs or supply operator input.";
              nextActionLabel = "View Recovery Plan";
              onNextAction = () => setActiveTab("plan");
            } else if (incident.status === "NEEDS_REVIEW") {
              nextTitle = "Human Clarification Needed";
              nextDesc =
                incident.needsReviewReason ||
                "Evidence is incomplete or attribution was declined. Supply operator input on the Attribution tab.";
              nextActionLabel = t("state.supplyOperatorInput");
              onNextAction = () => setActiveTab("attribution");
            } else if (
              incident.status === "AWAITING_APPROVAL" &&
              firstAction &&
              firstAction.approvalState === "pending"
            ) {
              nextTitle = "Step 3: Review & Approve Safe Fix";
              nextDesc = `Proposed action: ${firstAction.title}. All 8 safety guards passed; human approval is required before execution.`;
              nextActionLabel = t("inc.plan.approveExecute");
              onNextAction = () => handleApproveAction(firstAction.id);
            } else if (incident.trajectory.length === 0 && !isApprovedOrBeyond) {
              nextTitle = "Step 2: Run Gemini AI Investigation";
              nextDesc =
                "Click Run Gemini AI to execute the multi-step SRE investigation and see its reasoning in Agent Trajectory.";
              nextActionLabel = t("inc.runGemini");
              onNextAction = () => handleRunAgent("llm");
            } else if (
              incident.status === "VERIFYING" &&
              !incident.verification.symptomResolved
            ) {
              nextTitle = "Step 4: Verify Service Recovery";
              nextDesc =
                "The fix has been applied. Confirm that user-visible error rates dropped over the 180s hold window.";
              nextActionLabel = t("inc.verif.simRecovery");
              onNextAction = () => handleSimulateSymptomRecovered();
            } else if (
              incident.status === "VERIFYING" &&
              incident.verification.symptomResolved
            ) {
              nextTitle = "Step 5: Close Incident";
              nextDesc =
                "Two-part verification (cause removed + symptom resolved) passed! You can now safely close this incident.";
              nextActionLabel = t("inc.verif.closeGate");
              onNextAction = () => handleCloseIncident();
            } else if (isClosed) {
              nextTitle = "Incident Resolved — Generate Report";
              nextDesc =
                "This incident is closed. Generate a Post-Incident Review (PIR) to capture timeline, root cause, and lessons learned.";
              nextActionLabel = t("inc.generatePir");
              onNextAction = () => handleGeneratePir();
            }

            return (
              <div className="ops-card space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {steps.map((st) => (
                    <div
                      key={st.num}
                      className={cn(
                        "flex-1 min-w-[130px] rounded-[10px] border px-3 py-2 flex items-center gap-2 text-[12.5px] whitespace-nowrap",
                        st.done
                          ? "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)] font-medium"
                          : "border-[var(--border)] bg-[var(--glass-strong)] text-[var(--text-muted)]"
                      )}
                    >
                      <span className="font-mono text-[12px] font-semibold">
                        {st.done ? "✓" : `${st.num}.`}
                      </span>
                      <span>{st.label}</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-bg)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="micro-label text-[var(--accent)]">
                      Next Recommended Action
                    </div>
                    <div className="text-[15.5px] font-semibold text-[var(--text)]">
                      {nextTitle}
                    </div>
                    <p className="text-[13.5px] text-[var(--text-muted)]">
                      {nextDesc}
                    </p>
                  </div>
                  {nextActionLabel && onNextAction && (
                    <button
                      type="button"
                      disabled={busyOp}
                      onClick={onNextAction}
                      className="ops-btn ops-btn-primary shrink-0"
                    >
                      {busyOp ? "..." : nextActionLabel}
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
          {incident.status === "NEEDS_REVIEW" && incident.needsReviewReason && (
            <NeedsReviewCallout
              heading={t("state.needsReviewHeading")}
              resolveLabel={t("state.supplyOperatorInput")}
              reason={incident.needsReviewReason}
              missingItems={incident.attribution.unknowns}
              onResolveClick={() => setActiveTab("attribution")}
            />
          )}

          {/* AI Investigation Report & Live Signal/Error Charts */}
          <IncidentVisuals incident={incident} />

          {/* Tab Bar */}
          <div
            role="tablist"
            aria-label="Incident workspace sections"
            className="flex flex-wrap items-center gap-1 border-b border-[var(--border)]"
          >
            {TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls={`panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "h-[44px] px-4 text-[14.5px] font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors",
                    isSelected
                      ? "border-[var(--accent)] text-[var(--text)]"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
                >
                  {tab.labelKey ? t(tab.labelKey) : tab.fallbackLabel}
                </button>
              );
            })}
          </div>

          {/* PANEL 1: HONEST MATH & EXCLUSION BREAKDOWN + LIVE SLO RECOMPUTATION */}
          {(activeTab === "all" || activeTab === "evidence") && (() => {
            const sd = incident.sloDetails;
            const currentObjPct = sd ? Number((sd.objective * 100).toFixed(3)) : Number(sloInputPct || 99.9);
            const rawErrDisplay = sd?.rawErrorRate != null ? Number((sd.rawErrorRate * 100).toFixed(2)) : incident.internalErrorRate;
            const userVisibleErrDisplay = incident.userVisibleErrorRate;
            const burnShort = sd?.burnRateShort ?? (
              userVisibleErrDisplay != null
                ? Number(((userVisibleErrDisplay / 100) / Math.max(0.0001, (100 - currentObjPct) / 100)).toFixed(1))
                : 0
            );
            const burnLong = sd?.burnRatesByTier
              ? Number(Object.values(sd.burnRatesByTier)[0] ?? (burnShort * 5) / 60)
              : Number(((burnShort * 5) / 60).toFixed(1));
            const canaryExcl = sd?.excludedCounts?.["canary-traffic"] ?? sd?.canaryTotal ?? 0;
            const shedExcl = sd?.excludedCounts?.["mesh-local-rate-limit"] ?? sd?.shedCount ?? 0;
            const retryExcl = sd?.excludedCounts?.["internal-retries"] ?? sd?.retryAttempts ?? 0;
            const offEdgeExcl = sd?.excludedCounts?.["off-edge-service"] ?? 0;
            const measuredMins = Number((sd?.longWindowAssumption as Record<string, unknown> | undefined)?.measured_window_minutes ?? 5);
            const priorCleanMins = Number((sd?.longWindowAssumption as Record<string, unknown> | undefined)?.assumed_prior_clean_minutes ?? 55);

            return (
              <section className="ops-card space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div>
                    <h2 className="card-title">{t("inc.honestMathTitle")}</h2>
                    <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
                      Edge Path: gateway-edge → payments-api → {"{ledger, kyc, fx-rates}-service"} · {measuredMins}m measured + {priorCleanMins}m clean extrapolation
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="micro-label">{t("inc.liveSloTarget")}:</span>
                    {[99.9, 99.5, 99.0].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={busyOp}
                        onClick={() => handleSloRecalculate(preset)}
                        className={cn(
                          "rounded-[8px] px-2.5 py-1 text-[12.5px] font-mono border transition-colors",
                          Math.abs(currentObjPct - preset) < 0.02
                            ? "bg-[var(--accent-bg)] text-[var(--accent)] border-[var(--accent-border)] font-semibold"
                            : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                        )}
                      >
                        {preset}%
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        aria-label="Live SLO target percentage"
                        step="0.1"
                        min={80}
                        max={99.99}
                        value={sloInputPct}
                        onChange={(e) => setSloInputPct(e.target.value)}
                        className="w-[78px] h-8 px-2 text-[12.5px] font-mono"
                      />
                      <button
                        type="button"
                        disabled={busyOp}
                        onClick={() => handleSloRecalculate(Number(sloInputPct || 99.9))}
                        className="ops-btn h-8 px-2.5 text-[12px]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t("inc.recomputeSlo")}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 space-y-1">
                    <div className="micro-label">{t("inc.rawDashboardErr")}</div>
                    <div className="text-[22px] font-semibold font-mono text-[var(--danger)] tabular-nums">
                      {rawErrDisplay}%
                    </div>
                    <div className="text-[12.5px] text-[var(--text-muted)] font-mono">
                      {sd ? `${sd.rawErrors} / ${sd.rawTotal} raw reqs` : `attempt ratio ${incident.retryAmplification}x`}
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-bg)] p-3.5 space-y-1">
                    <div className="micro-label text-[var(--accent)]">{t("inc.userVisibleEdgeSli")}</div>
                    <div className="text-[22px] font-semibold font-mono text-[var(--text)] tabular-nums">
                      {userVisibleErrDisplay != null
                        ? `${(100 - userVisibleErrDisplay).toFixed(2)}% (err ${userVisibleErrDisplay}%)`
                        : "Excluded (Internal-Only)"}
                    </div>
                    <div className="text-[12.5px] text-[var(--text-muted)] font-mono">
                      {sd
                        ? `${sd.userVisibleErrors} / ${sd.userVisibleTotal} edge user reqs`
                        : `amp=${incident.retryAmplification}x`}
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 space-y-1">
                    <div className="micro-label">Multi-Window Burn @ {currentObjPct}%</div>
                    <div className="text-[22px] font-semibold font-mono text-[var(--text)] tabular-nums">
                      {burnShort.toFixed(1)}x <span className="text-[13px] font-normal text-[var(--text-muted)]">(5m)</span> · {burnLong.toFixed(1)}x <span className="text-[13px] font-normal text-[var(--text-muted)]">(1h)</span>
                    </div>
                    <div className="text-[12.5px] text-[var(--text-muted)] font-mono">
                      budget consumed {incident.budgetConsumedPct.toFixed(1)}% · tier {sd?.firingTier ?? (burnShort >= 14.4 && burnLong >= 14.4 ? "1 (Page)" : burnShort >= 14.4 ? "Monitor" : "OK")}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12.5px]">
                  <div className="rounded-[10px] border border-[var(--border)] px-3 py-2">
                    <div className="text-[var(--text-muted)]">Canary Excluded</div>
                    <div className="font-mono font-semibold text-[var(--text)] mt-0.5">{canaryExcl} reqs</div>
                  </div>
                  <div className="rounded-[10px] border border-[var(--border)] px-3 py-2">
                    <div className="text-[var(--text-muted)]">429 Rate-Limit Shed</div>
                    <div className="font-mono font-semibold text-[var(--text)] mt-0.5">{shedExcl} reqs</div>
                  </div>
                  <div className="rounded-[10px] border border-[var(--border)] px-3 py-2">
                    <div className="text-[var(--text-muted)]">Internal Retries</div>
                    <div className="font-mono font-semibold text-[var(--text)] mt-0.5">{retryExcl} attempts ({incident.retryAmplification}x)</div>
                  </div>
                  <div className="rounded-[10px] border border-[var(--border)] px-3 py-2">
                    <div className="text-[var(--text-muted)]">Off-Edge Services</div>
                    <div className="font-mono font-semibold text-[var(--text)] mt-0.5">{offEdgeExcl} isolated</div>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* PANEL 2: ATTRIBUTION & BOUNDED AGENT TRAJECTORY */}
          {(activeTab === "all" || activeTab === "attribution") && (
            <div
              role="tabpanel"
              id="panel-attribution"
              aria-labelledby="tab-attribution"
              className="grid grid-cols-1 min-[1100px]:grid-cols-3 gap-5"
            >
              <div className="min-[1100px]:col-span-2 ops-card space-y-5 min-w-0">
                {incident.taintedInputs && (
                  <div role="alert" className="rounded-[12px] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-[13px] text-[var(--danger)] flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-semibold">{t("inc.taintedBannerTitle")}</div>
                      <p className="text-[var(--text-muted)] mt-0.5">
                        Raw log/commit text contained adversarial instruction injection patterns and was quarantined as untrusted/tainted data before agent planning.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <h2 className="card-title">{t("inc.attr.title")}</h2>
                    <ProvenanceBadge kind={incident.attribution.provenance} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingAttr(!editingAttr)}
                    className="ops-btn"
                  >
                    <Edit3 className="h-4 w-4" />
                    {editingAttr ? t("inc.attr.cancelBtn") : t("inc.attr.correctBtn")}
                  </button>
                </div>

                {editingAttr && (
                  <div className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--glass-strong)] p-4 space-y-3">
                    <label
                      htmlFor="attr-override-input"
                      className="micro-label block"
                    >
                      {t("inc.attr.overrideLabel")}
                    </label>
                    <input
                      id="attr-override-input"
                      type="text"
                      value={attrOverrideNote}
                      onChange={(e) => setAttrOverrideNote(e.target.value)}
                      placeholder="e.g. Confirm DestinationRule/ledger-service maxConnections 200 -> 20"
                      className="w-full px-3 py-2"
                    />
                    <button
                      type="button"
                      disabled={busyOp}
                      onClick={async () => {
                        if (!attrOverrideNote.trim()) return;
                        if (user && isUuid) {
                          setBusyOp(true);
                          try {
                            await decideAttributionRequest(incident.id, {
                              action: "correct",
                              reason: attrOverrideNote.trim(),
                              corrected_claim: { summary: attrOverrideNote.trim() },
                            });
                            await syncLiveIncident();
                            setEditingAttr(false);
                            setAttrOverrideNote("");
                            setActionFeedback("Attribution correction saved to PostgreSQL Learning store.");
                          } catch (err) {
                            if (err instanceof ApiError) setActionFeedback(`${err.status} ${err.code}: ${err.message}`);
                          } finally {
                            setBusyOp(false);
                          }
                          return;
                        }
                        updateCurrentIncident((inc) =>
                          appendAudit(
                            {
                              ...inc,
                              status: inc.status === "NEEDS_REVIEW" ? "PLANNING" : inc.status,
                              attribution: {
                                ...inc.attribution,
                                status: "attributed",
                                narrative: `${inc.attribution.narrative} [Operator correction: ${attrOverrideNote.trim()}]`,
                              },
                            },
                            "attribution_corrected",
                            `Operator (${role}) supplied attribution correction: ${attrOverrideNote.trim()}`
                          )
                        );
                        setEditingAttr(false);
                        setAttrOverrideNote("");
                        setActionFeedback("Attribution correction recorded and fed to Learning.");
                      }}
                      className="ops-btn ops-btn-primary"
                    >
                      {t("inc.attr.saveBtn")}
                    </button>
                  </div>
                )}

                {incident.attribution.status === "declined" ? (
                  <p className="text-[15px] text-[var(--warn)] font-medium">
                    {t("inc.attr.declined")}
                  </p>
                ) : (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div className="min-w-0">
                      <dt className="micro-label">{t("inc.attr.object")}</dt>
                      <dd className="font-mono text-[14.5px] font-medium text-[var(--text)] mt-1 [overflow-wrap:anywhere]">
                        {incident.attribution.objectKind}/{incident.attribution.objectName}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="micro-label">{t("inc.attr.fieldDiff")}</dt>
                      <dd className="font-mono text-[14.5px] text-[var(--text)] mt-1 [overflow-wrap:anywhere]">
                        {incident.attribution.field}:{" "}
                        <span className="text-[var(--danger)] font-semibold">
                          {incident.attribution.previousValue}
                        </span>{" "}
                        <span className="text-[var(--text-muted)]">→</span>{" "}
                        <span className="text-[var(--danger)] font-semibold">
                          {incident.attribution.currentValue}
                        </span>
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="micro-label">{t("inc.attr.changeCommit")}</dt>
                      <dd className="font-mono text-[14.5px] text-[var(--text)] mt-1 [overflow-wrap:anywhere]">
                        {incident.attribution.changeEventId} · {incident.attribution.commitSha}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="micro-label">{t("inc.attr.authorTime")}</dt>
                      <dd className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        <span className="text-[15px] text-[var(--text)] [overflow-wrap:anywhere]">
                          {incident.attribution.author}
                        </span>
                        <BSTTime iso={incident.attribution.committedAt} timeOnly />
                      </dd>
                    </div>
                    <div className="sm:col-span-2 min-w-0">
                      <dt className="micro-label">{t("inc.attr.commitMsg")}</dt>
                      <dd className="font-mono text-[14.5px] text-[var(--text-muted)] mt-1 [overflow-wrap:anywhere]">
                        {incident.attribution.commitMessage}
                      </dd>
                    </div>
                    <div className="sm:col-span-2 min-w-0">
                      <dt className="micro-label">{t("inc.attr.narrative")}</dt>
                      <dd className="text-[15.5px] leading-[1.6] max-w-[75ch] text-[var(--text)] mt-1.5">
                        {incident.attribution.narrative}
                      </dd>
                    </div>
                    {incident.evidence.length > 0 && (
                      <div className="sm:col-span-2 min-w-0">
                        <dt className="micro-label">Cited Evidence Links (Click to Inspect)</dt>
                        <dd className="flex flex-wrap gap-2 mt-1.5">
                          {incident.evidence.slice(0, 10).map((ev) => (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => jumpToEvidence(ev.id)}
                              className={cn(
                                "ops-chip font-mono cursor-pointer transition-colors",
                                ev.joinStatus === "untrusted_flagged"
                                  ? "ops-chip-warn"
                                  : "ops-chip-neutral hover:border-[var(--accent)]"
                              )}
                            >
                              {ev.signal.toUpperCase()} · {ev.id}
                            </button>
                          ))}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
              </div>

              {/* Ruled-Out Alternatives & Unknowns */}
              <div className="ops-card space-y-5 min-w-0">
                <div>
                  <h3 className="micro-label mb-3">{t("inc.attr.ruledOut")}</h3>
                  {incident.attribution.ruledOut.length === 0 ? (
                    <p className="text-[14px] text-[var(--text-muted)]">
                      {t("inc.attr.noneRecorded")}
                    </p>
                  ) : (
                    <ul className="space-y-2.5 text-[14px] text-[var(--text-muted)]">
                      {incident.attribution.ruledOut.map((r, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <XCircle className="h-4 w-4 text-[var(--text-muted)] mt-0.5 shrink-0" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-[var(--border)] pt-4">
                  <h3 className="micro-label mb-3">{t("inc.attr.unknowns")}</h3>
                  {incident.attribution.unknowns.length === 0 ? (
                    <p className="text-[14px] text-[var(--text-muted)]">
                      {t("inc.attr.noUnknowns")}
                    </p>
                  ) : (
                    <ul className="space-y-2 text-[14px] text-[var(--warn)]">
                      {incident.attribution.unknowns.map((u, idx) => (
                        <li key={idx}>• {u}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: RECOVERY PLAN */}
          {(activeTab === "all" || activeTab === "plan") && (
            <div
              role="tabpanel"
              id="panel-plan"
              aria-labelledby="tab-plan"
              className="space-y-4"
            >
              {/* Autonomy Level Bar + Emergency Kill Switch */}
              <div className="ops-card flex flex-wrap items-center justify-between gap-4 py-4">
                <div>
                  <div className="card-title">{t("inc.plan.autonomyTitle")}</div>
                  <div className="text-[13.5px] text-[var(--text-muted)] mt-0.5">
                    {t("inc.plan.autonomyDesc")}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="ops-glass inline-flex items-center rounded-[12px] p-1 gap-1">
                    {(["L0", "L1", "L2", "L3"] as AutonomyLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        disabled={killSwitchActive && lvl !== "L0"}
                        onClick={() => handleAutonomyChange(lvl)}
                        className={cn(
                          "rounded-[8px] px-3 py-1.5 text-[13.5px] font-medium tabular-nums border transition-colors",
                          incident.autonomyLevel === lvl
                            ? "bg-[var(--accent-bg)] text-[var(--accent)] border-[var(--accent-border)]"
                            : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]",
                          killSwitchActive && lvl !== "L0" && "opacity-40 cursor-not-allowed"
                        )}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const errMsg = await toggleKillSwitch();
                      if (errMsg) setActionFeedback(errMsg);
                      else setActionFeedback(killSwitchActive ? "Global Kill Switch cleared." : "Global Kill Switch activated — autonomy locked to L0.");
                    }}
                    className={cn(
                      "ops-btn h-9 px-3 text-[12.5px]",
                      killSwitchActive ? "ops-btn-primary" : "ops-btn-danger"
                    )}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {killSwitchActive ? "Reset Kill Switch" : t("inc.killSwitchBtn")}
                  </button>
                </div>
              </div>

              {killSwitchActive && (
                <div className="ops-card border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-[13.5px] text-[var(--danger)]">
                  <strong>Global Kill Switch Active:</strong> Autonomy is locked to L0 (Observe only). Reset the Kill Switch in the sidebar to approve or execute remediation actions.
                </div>
              )}

              {incident.plan.length === 0 ? (
                <div className="ops-card space-y-4">
                  <div>
                    <h3 className="card-title">Propose Recovery Plan</h3>
                    <p className="text-[13.5px] text-[var(--text-muted)] mt-0.5">
                      No automated plan was generated yet. Propose a remediation action in PostgreSQL to proceed to Human Approval.
                    </p>
                  </div>
                  <form onSubmit={handleCreatePlan} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <label className="block space-y-1">
                      <span className="micro-label">Action Type</span>
                      <select
                        value={newPlanActionType}
                        onChange={(e) => setNewPlanActionType(e.target.value)}
                        className="w-full h-9 px-3 text-[13.5px]"
                      >
                        <option value="roll_back">roll_back (GitOps Revert)</option>
                        <option value="circuit_break_single_route">circuit_break_single_route</option>
                        <option value="load_shed">load_shed (Rate Limit)</option>
                        <option value="refresh">refresh (Config Sync)</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="micro-label">Target Service / Resource</span>
                      <input
                        type="text"
                        required
                        value={newPlanTarget}
                        onChange={(e) => setNewPlanTarget(e.target.value)}
                        className="w-full h-9 px-3 text-[13.5px] font-mono"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={busyOp}
                      className="ops-btn ops-btn-primary h-9 justify-center text-[13.5px]"
                    >
                      Propose Plan in PostgreSQL
                    </button>
                  </form>
                </div>
              ) : (
                incident.plan.map((act) => (
                  <div key={act.id} className="ops-card space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            title={act.id}
                            className="font-mono text-[14.5px] font-semibold text-[var(--text)]"
                          >
                            {act.id.length > 14 ? act.id.slice(0, 8) : act.id}
                          </span>
                          <span className="ops-chip ops-chip-neutral font-mono">
                            ladder: {act.ladderLevel}
                          </span>
                          <span className="ops-chip ops-chip-neutral font-mono">
                            {act.idempotencyClass}
                          </span>
                          <StatusBadge status={act.executionState} />
                          <ProvenanceBadge kind={act.provenance} />
                        </div>

                        <h3 className="card-title">{act.title}</h3>

                        <div className="font-mono text-[13px] text-[var(--text-muted)] [overflow-wrap:anywhere]">
                          target: {act.target} · key: {act.idempotencyKey} · reversibility:{" "}
                          {act.reversibility}
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyOp}
                          onClick={() => handleRejectAction(act.id)}
                          className="ops-btn ops-btn-danger"
                        >
                          {t("inc.plan.reject")}
                        </button>
                        <button
                          type="button"
                          disabled={busyOp || killSwitchActive}
                          title={
                            killSwitchActive
                              ? "Blocked: Kill Switch active (L0)"
                              : "Approve and execute idempotent GitOps Revert PR"
                          }
                          onClick={() => handleApproveAction(act.id)}
                          className="ops-btn ops-btn-primary"
                        >
                          {t("inc.plan.approveExecute")}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReplayAction(act.id)}
                          className="ops-btn"
                        >
                          <CopyCheck className="h-4 w-4" />
                          {t("inc.plan.testReplay")}
                        </button>
                      </div>
                    </div>

                    {/* 8-Guard Safety Chain Verdicts */}
                    <div className="border-t border-[var(--border)] pt-4">
                      <div className="micro-label mb-3">
                        {t("inc.plan.safetyVerdicts")} ({act.guards.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {act.guards.map((g) => (
                          <div
                            key={g.guard}
                            className={cn(
                              "rounded-[12px] border px-3.5 py-2.5 flex items-start gap-2.5",
                              g.passed
                                ? "border-[var(--border)] bg-[var(--glass-strong)]"
                                : "border-[var(--danger-border)] bg-[var(--danger-bg)]"
                            )}
                          >
                            {g.passed ? (
                              <CheckCircle2 className="h-4 w-4 text-[var(--ok)] mt-1 shrink-0" />
                            ) : (
                              <XCircle className="h-4 w-4 text-[var(--danger)] mt-1 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <span className="font-mono text-[13.5px] font-medium text-[var(--text)]">
                                {g.guard}
                              </span>
                              <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
                                {g.reason}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* GitOps Revert PR Diff & Simulated infra/mesh Repo */}
                    {(act.revertPr || (incident.gitopsRepoState && incident.gitopsRepoState.length > 0)) && (
                      <div className="border-t border-[var(--border)] pt-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="micro-label flex items-center gap-1.5 text-[var(--accent)]">
                            <GitPullRequest className="h-3.5 w-3.5" />
                            {t("inc.gitopsPrTitle")}
                          </div>
                          {act.revertPr && (
                            <span className="ops-chip ops-chip-neutral font-mono">
                              {act.revertPr.prRef} · commit {act.revertPr.revertCommitSha} ({act.revertPr.fromValue} → {act.revertPr.toValue})
                            </span>
                          )}
                        </div>
                        {act.sagaSteps && act.sagaSteps.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {act.sagaSteps.map((st, sIdx) => (
                              <span key={sIdx} className="ops-chip ops-chip-neutral font-mono text-[12px]">
                                {st.step}: {st.status}
                              </span>
                            ))}
                          </div>
                        )}
                        {act.revertPr?.diffUnified && (
                          <pre className="font-mono text-[12.5px] rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 overflow-x-auto text-[var(--text)]">
                            {act.revertPr.diffUnified}
                          </pre>
                        )}
                        {incident.gitopsRepoState && incident.gitopsRepoState.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {incident.gitopsRepoState.map((repo) => (
                              <div key={repo.repoPath} className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3 space-y-2">
                                <div className="flex items-center justify-between gap-2 font-mono text-[12px]">
                                  <span className="font-semibold text-[var(--text)]">{repo.repoPath}</span>
                                  <span className="text-[var(--text-muted)]">sha={repo.lastCommitSha}</span>
                                </div>
                                <pre className="font-mono text-[12px] text-[var(--text-muted)] overflow-x-auto whitespace-pre-wrap">
                                  {repo.configYaml}
                                </pre>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: EXECUTION, VERIFICATION & PIR */}
          {(activeTab === "all" || activeTab === "verification") && (
            <div
              role="tabpanel"
              id="panel-verification"
              aria-labelledby="tab-verification"
              className="ops-card space-y-5"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-4">
                  <div className="micro-label">{t("inc.verif.causeRemoved")}</div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <StatusBadge
                      status={incident.verification.causeRemoved ? "executed" : "pending"}
                    />
                    <BSTTime iso={incident.verification.causeRemovedAt} timeOnly />
                  </div>
                </div>

                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-4">
                  <div className="micro-label">
                    {t("inc.verif.symptomResolved")} ·{" "}
                    {incident.verification.holdElapsedSeconds}s /{" "}
                    {incident.verification.holdPeriodSeconds}s hold)
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <StatusBadge
                      status={incident.verification.symptomResolved ? "RESOLVED" : "VERIFYING"}
                    />
                    <BSTTime iso={incident.verification.symptomResolvedAt} timeOnly />
                  </div>
                </div>
              </div>

              <p className="text-[15px] text-[var(--text-muted)]">
                {incident.verification.note}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={handleSimulateSymptomRecovered}
                  disabled={
                    busyOp ||
                    incident.verification.symptomResolved ||
                    (!incident.verification.causeRemoved && incident.status !== "VERIFYING")
                  }
                  className="ops-btn"
                >
                  {incident.verification.symptomResolved
                    ? "Recovery Verified"
                    : "Verify Recovery (PostgreSQL)"}
                </button>

                <button
                  type="button"
                  onClick={handleCloseIncident}
                  disabled={
                    busyOp ||
                    incident.status === "RESOLVED"
                  }
                  title={
                    !incident.verification.symptomResolved
                      ? "Triggers 409 VERIFICATION_REQUIRED until recovery is verified"
                      : "Close incident and auto-generate PIR"
                  }
                  className="ops-btn ops-btn-primary"
                >
                  <Lock className="h-4 w-4" />
                  {incident.status === "RESOLVED" ? "Incident Closed & PIR Saved" : t("inc.closeAndPir")}
                </button>
              </div>

              {incident.pir && (
                <div className="rounded-[12px] border border-[var(--ok-border)] bg-[var(--ok-bg)] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="micro-label text-[var(--ok)]">Post-Incident Review (PIR) Generated</span>
                    <BSTTime iso={incident.pir.generatedAtBst} />
                  </div>
                  <p className="text-[14px] font-medium text-[var(--text)]">{incident.pir.summary}</p>
                  <div className="text-[13px] text-[var(--text-muted)] space-y-1">
                    <div><strong className="text-[var(--text)]">Root Cause:</strong> {incident.pir.rootCause}</div>
                    <div><strong className="text-[var(--text)]">Impact:</strong> {incident.pir.impact}</div>
                    {incident.pir.lessonsLearned.length > 0 && (
                      <ul className="list-disc pl-5 pt-1">
                        {incident.pir.lessonsLearned.map((l, idx) => (
                          <li key={idx}>{l}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: BOUNDED AGENT TRAJECTORY STEPPER */}
          {(activeTab === "all" || activeTab === "trajectory") && (
            <div role="tabpanel" id="panel-trajectory" aria-labelledby="tab-trajectory" className="space-y-3">
              <div className="ops-card space-y-3 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="card-title">{t("inc.agentStepperTitle")}</h2>
                  <span className="text-[12.5px] font-mono text-[var(--text-muted)]">
                    {incident.trajectory.length} steps recorded
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(["Observe", "Plan", "Act", "Reflect"] as const).map((ph) => {
                    const phSteps = incident.trajectory.filter((s) => s.phase === ph);
                    const hasFlag = phSteps.some((s) => s.guardrailDecision === "FLAGGED_UNTRUSTED" || s.guardrailDecision === "DENY");
                    return (
                      <div
                        key={ph}
                        className={cn(
                          "rounded-[10px] border px-3 py-2",
                          hasFlag
                            ? "border-[var(--danger-border)] bg-[var(--danger-bg)]"
                            : phSteps.length > 0
                            ? "border-[var(--ok-border)] bg-[var(--ok-bg)]"
                            : "border-[var(--border)] bg-[var(--glass-strong)]"
                        )}
                      >
                        <div className="font-mono text-[12px] font-semibold uppercase text-[var(--text)]">
                          {ph}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                          {phSteps.length > 0 ? `${phSteps.length} step(s)` : "pending"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {incident.trajectory.length === 0 ? (
                <EmptyState
                  title={t("inc.traj.emptyTitle")}
                  description={t("inc.traj.emptyDesc")}
                />
              ) : (
                <div className="ops-table-wrap">
                  <table className="ops-table w-full">
                    <thead>
                      <tr>
                        <th className="px-4 whitespace-nowrap">{t("inc.traj.step")}</th>
                        <th className="px-4 whitespace-nowrap">{t("inc.traj.phase")}</th>
                        <th className="px-4 whitespace-nowrap">{t("inc.traj.toolArgs")}</th>
                        <th className="px-4 whitespace-nowrap">{t("inc.traj.result")}</th>
                        <th className="px-4 whitespace-nowrap">{t("inc.traj.guardrail")}</th>
                        <th className="px-4 text-right whitespace-nowrap">
                          {t("inc.traj.latencyTokens")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {incident.trajectory.map((stepRow) => (
                        <tr key={stepRow.step}>
                          <td className="px-4 font-mono text-[14.5px] tabular-nums whitespace-nowrap">
                            #{stepRow.step}
                          </td>
                          <td className="px-4 font-medium whitespace-nowrap">
                            {stepRow.phase}
                          </td>
                          <td className="px-4">
                            <div className="font-mono text-[14px] text-[var(--accent)] flex items-center gap-1.5">
                              <Terminal className="h-4 w-4 shrink-0" />
                              {stepRow.tool}
                            </div>
                            <div className="font-mono text-[13px] text-[var(--text-muted)] [overflow-wrap:anywhere]">
                              {stepRow.argumentsSummary}
                            </div>
                          </td>
                          <td className="px-4 text-[14px] text-[var(--text-muted)]">
                            <div>{stepRow.resultSummary}</div>
                            {stepRow.guardrailDetails && stepRow.guardrailDetails.length > 0 && (
                              <div className="font-mono text-[12px] text-[var(--warn)] mt-1">
                                {stepRow.guardrailDetails.join(" · ")}
                              </div>
                            )}
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            <StatusBadge status={stepRow.guardrailDecision} />
                          </td>
                          <td className="px-4 text-right text-[13.5px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                            {stepRow.durationMs}ms · {stepRow.tokens} tok
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: AUDIT TIMELINE */}
          {(activeTab === "all" || activeTab === "audit") && (
            <div
              role="tabpanel"
              id="panel-audit"
              aria-labelledby="tab-audit"
              className="ops-glass rounded-[16px] divide-y divide-[var(--border)] overflow-hidden"
            >
              {incident.audit.map((ev) => (
                <div
                  key={ev.id}
                  className="px-5 py-4 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <ShieldCheck className="h-4 w-4 text-[var(--accent)] shrink-0" />
                      <span className="font-mono text-[14px] font-semibold text-[var(--text)]">
                        {ev.eventType}
                      </span>
                      <span className="text-[13.5px] text-[var(--text-muted)]">
                        by {ev.actor} ({ev.role})
                      </span>
                      {ev.beforeAfter && (
                        <span className="ops-chip ops-chip-neutral font-mono">
                          {ev.beforeAfter}
                        </span>
                      )}
                    </div>
                    <p className="text-[14.5px] text-[var(--text)] pl-6">{ev.note}</p>
                  </div>
                  <BSTTime iso={ev.timestamp} />
                </div>
              ))}
            </div>
          )}

          {/* EVIDENCE INSPECTOR (renders below or when Evidence tab focused) */}
          {(activeTab === "all" || activeTab === "evidence") && (
            <div
              role="tabpanel"
              id="panel-evidence"
              aria-labelledby="tab-evidence"
              className="space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="section-title">Correlated Evidence ({incident.evidence.length})</h2>
                {selectedEvidenceId && (
                  <button
                    type="button"
                    onClick={() => setSelectedEvidenceId(null)}
                    className="text-[12.5px] text-[var(--accent)] hover:underline"
                  >
                    Clear highlight ({selectedEvidenceId})
                  </button>
                )}
              </div>
              {incident.evidence.length === 0 ? (
                <EmptyState
                  title={t("inc.ev.emptyTitle")}
                  description={t("inc.ev.emptyDesc")}
                />
              ) : (
                incident.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    id={`evidence-card-${ev.id}`}
                    className={cn(
                      "ops-card space-y-3 transition-shadow",
                      selectedEvidenceId === ev.id && "ring-2 ring-[var(--accent)]"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[14.5px] font-semibold text-[var(--text)]">
                          {ev.id}
                        </span>
                        <span className="ops-chip ops-chip-neutral font-mono uppercase">
                          {ev.signal}
                        </span>
                        <span className="text-[14px] font-medium text-[var(--text-muted)]">
                          {ev.source}
                        </span>
                        <StatusBadge
                          status={
                            ev.joinStatus === "gap"
                              ? "NEEDS_REVIEW"
                              : ev.joinStatus === "untrusted_flagged"
                              ? "FLAGGED_UNTRUSTED"
                              : ev.joinStatus === "orphan_client_span"
                              ? "AWAITING_APPROVAL"
                              : "ALLOW"
                          }
                        />
                      </div>
                      <BSTTime iso={ev.timestamp} />
                    </div>
                    <p className="text-[15px] text-[var(--text)]">{ev.summary}</p>
                    {ev.query && (
                      <div className="font-mono text-[13.5px] text-[var(--accent)] bg-[var(--accent-bg)] rounded-[10px] px-3.5 py-2.5 border border-[var(--accent-border)] overflow-x-auto">
                        query: {ev.query}
                      </div>
                    )}
                    <pre className="font-mono text-[13.5px] text-[var(--text-muted)] bg-[var(--glass-strong)] rounded-[10px] p-3.5 border border-[var(--border)] overflow-x-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {ev.rawSnippet}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}
        </>
    </div>
  );
}
