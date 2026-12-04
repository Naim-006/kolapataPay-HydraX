"use client";

import React, { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Terminal,
  Edit3,
  CopyCheck,
  Lock,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import type { AutonomyLevel, Incident, ViewMode } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  NeedsReviewCallout,
} from "@/components/shared/state-views";

type TabId =
  | "evidence"
  | "attribution"
  | "plan"
  | "verification"
  | "trajectory"
  | "audit";

const TABS: { id: TabId; label: string }[] = [
  { id: "evidence", label: "Evidence" },
  { id: "attribution", label: "Attribution" },
  { id: "plan", label: "Recovery Plan" },
  { id: "verification", label: "Execution & Verification" },
  { id: "trajectory", label: "Agent Trajectory" },
  { id: "audit", label: "Audit Timeline" },
];

export default function IncidentWorkspacePage() {
  const params = useParams<{ id: string }>();
  const { incidents, setIncidents, role, killSwitchActive, degradedReason } = useOps();
  const [activeTab, setActiveTab] = useState<TabId>("attribution");
  const [viewState, setViewState] = useState<ViewMode>("ready");
  const [editingAttr, setEditingAttr] = useState(false);
  const [attrOverrideNote, setAttrOverrideNote] = useState("");
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [editingActionId, setEditingActionId] = useState<string | null>(null);
  const [editedActionTitle, setEditedActionTitle] = useState("");

  const incident = incidents.find((i) => i.id === params.id);

  if (!incident) {
    return (
      <EmptyState
        title={`Incident ${params.id} not found`}
        description="The requested incident identifier does not exist in the current store. Unknown identifiers are never silently substituted."
        actionLabel="Return to Overview"
        onAction={() => {
          window.location.href = "/";
        }}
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

  const handleAutonomyChange = (level: AutonomyLevel) => {
    if (killSwitchActive && level !== "L0") {
      setActionFeedback("Refused: Global Kill Switch is active; autonomy locked to L0.");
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

  const handleApproveAction = (actionId: string) => {
    if (killSwitchActive || degradedReason) {
      setActionFeedback(
        "Execution disabled: Global Kill Switch or Degraded Mode is active."
      );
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

  const handleReplayAction = (actionId: string) => {
    const act = incident.plan.find((a) => a.id === actionId);
    if (!act) return;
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

  const handleRejectAction = (actionId: string) => {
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

  const handleSaveEditAction = (actionId: string) => {
    if (!editedActionTitle.trim()) return;
    updateCurrentIncident((inc) =>
      appendAudit(
        {
          ...inc,
          plan: inc.plan.map((a) =>
            a.id === actionId ? { ...a, title: editedActionTitle.trim() } : a
          ),
        },
        "plan_edited",
        `Operator (${role}) edited action ${actionId} title (stored as correction).`,
        editedActionTitle.trim()
      )
    );
    setEditingActionId(null);
    setActionFeedback(`Edited ${actionId} and stored correction for Learning.`);
  };

  const handleSimulateSymptomRecovered = () => {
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

  const handleCloseIncident = () => {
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

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Header */}
      <div className="border-b border-[var(--border-hairline)] pb-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <Link href="/" className="hover:underline text-[var(--accent)]">
              Overview
            </Link>
            <span>/</span>
            <span className="font-mono font-medium text-[var(--text-primary)]">
              {incident.id}
            </span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              (Scenario {incident.scenarioCode})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5">
              <span className="micro-label">State</span>
              <select
                aria-label="Preview incident state"
                value={viewState}
                onChange={(e) => setViewState(e.target.value as ViewMode)}
                className="bg-transparent font-mono text-[11.5px] focus:outline-none"
              >
                <option value="ready">ready</option>
                <option value="loading">loading</option>
                <option value="error">error</option>
              </select>
            </div>
            <ProvenanceBadge kind={incident.provenance} />
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={incident.severity} />
              <StatusBadge status={incident.status} />
              <span className="font-mono text-[11.5px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5">
                Autonomy: {incident.autonomyLevel}
              </span>
              <h1 className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
                {incident.title}
              </h1>
            </div>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              {incident.severityReason}
            </p>
          </div>

          <div className="text-right font-mono text-[12px] space-y-0.5">
            <div>
              <span className="text-[var(--text-muted)]">Created: </span>
              <BSTTime iso={incident.createdAt} />
            </div>
            <div>
              <span className="text-[var(--text-muted)]">Blast radius: </span>
              <span className="text-[var(--text-primary)]">
                {incident.blastRadiusServices.join(", ")}
              </span>
            </div>
          </div>
        </div>

        {/* Inline Feedback Strip */}
        {actionFeedback && (
          <div className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[12.5px] text-[var(--text-primary)] flex items-center justify-between">
            <span>{actionFeedback}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {viewState === "loading" && <LoadingRows rows={6} />}
      {viewState === "error" && (
        <ErrorBanner
          code="INCIDENT_LOAD_FAILED"
          message="Could not refresh incident workspace from FastAPI backend."
          onRetry={() => setViewState("ready")}
        />
      )}

      {viewState === "ready" && (
        <>
          {incident.status === "NEEDS_REVIEW" && incident.needsReviewReason && (
            <NeedsReviewCallout
              reason={incident.needsReviewReason}
              missingItems={incident.attribution.unknowns}
              onResolveClick={() => setActiveTab("attribution")}
            />
          )}

          {/* Tab Bar */}
          <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)]">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "px-3 py-2 text-[13px] font-medium border-b-2 transition-colors -mb-px",
                  activeTab === tab.id
                    ? "border-[var(--accent)] text-[var(--accent)]"
                    : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: EVIDENCE */}
          {activeTab === "evidence" && (
            <div className="space-y-3">
              {incident.evidence.length === 0 ? (
                <EmptyState
                  title="No evidence items attached"
                  description="Evidence items from Prometheus, Loki, Tempo, and GitOps will appear here once correlated."
                />
              ) : (
                incident.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                          {ev.id}
                        </span>
                        <span className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] uppercase">
                          {ev.signal}
                        </span>
                        <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">
                          {ev.source}
                        </span>
                        <StatusBadge
                          status={
                            ev.joinStatus === "gap"
                              ? "NEEDS_REVIEW"
                              : ev.joinStatus === "orphan_client_span"
                                ? "AWAITING_APPROVAL"
                                : "ALLOW"
                          }
                        />
                      </div>
                      <BSTTime iso={ev.timestamp} />
                    </div>
                    <p className="text-[13px] text-[var(--text-primary)]">{ev.summary}</p>
                    {ev.query && (
                      <div className="font-mono text-[11.5px] text-[var(--accent)] bg-[var(--accent-tint)] rounded-[4px] px-2.5 py-1.5 border border-[var(--border-hairline)] overflow-x-auto">
                        query: {ev.query}
                      </div>
                    )}
                    <pre className="font-mono text-[11.5px] text-[var(--text-secondary)] bg-[var(--bg-subtle)] rounded-[4px] p-2.5 border border-[var(--border-hairline)] overflow-x-auto whitespace-pre-wrap">
                      {ev.rawSnippet}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: ATTRIBUTION */}
          {activeTab === "attribution" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[14px] font-semibold">Root-Cause Attribution</h2>
                    <ProvenanceBadge kind={incident.attribution.provenance} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingAttr(!editingAttr)}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[12px] font-medium hover:bg-[var(--border-hairline)]"
                  >
                    <Edit3 className="h-3 w-3" />
                    {editingAttr ? "Cancel Override" : "Correct Attribution"}
                  </button>
                </div>

                {editingAttr && (
                  <div className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 space-y-2">
                    <div className="micro-label">Operator Correction (recorded for Learning)</div>
                    <input
                      type="text"
                      value={attrOverrideNote}
                      onChange={(e) => setAttrOverrideNote(e.target.value)}
                      placeholder="e.g. Confirm DestinationRule/ledger-service maxConnections 200 -> 20"
                      className="w-full rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12.5px] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!attrOverrideNote.trim()) return;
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
                      className="rounded-[4px] bg-[var(--accent)] px-3 py-1 text-[12px] font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      Save Correction
                    </button>
                  </div>
                )}

                {incident.attribution.status === "declined" ? (
                  <p className="text-[13px] text-[var(--status-warn-text)] font-medium">
                    Attribution declined — evidence insufficient. Use &ldquo;Correct Attribution&rdquo;
                    above to supply an operator-confirmed cause.
                  </p>
                ) : (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-[12.5px]">
                    <div>
                      <dt className="micro-label">Control-Plane Object</dt>
                      <dd className="font-mono font-medium text-[var(--text-primary)] mt-0.5">
                        {incident.attribution.objectKind}/{incident.attribution.objectName}
                      </dd>
                    </div>
                    <div>
                      <dt className="micro-label">Field &amp; Diff</dt>
                      <dd className="font-mono text-[var(--text-primary)] mt-0.5">
                        {incident.attribution.field}:{" "}
                        <span className="text-[var(--status-crit-text)]">
                          {incident.attribution.previousValue} → {incident.attribution.currentValue}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt className="micro-label">Change Event / Commit</dt>
                      <dd className="font-mono text-[var(--text-primary)] mt-0.5">
                        {incident.attribution.changeEventId} · {incident.attribution.commitSha}
                      </dd>
                    </div>
                    <div>
                      <dt className="micro-label">Author &amp; Time (BST)</dt>
                      <dd className="mt-0.5 space-x-2">
                        <span className="font-mono">{incident.attribution.author}</span>
                        <BSTTime iso={incident.attribution.committedAt} timeOnly />
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="micro-label">Commit Message</dt>
                      <dd className="font-mono text-[var(--text-secondary)] mt-0.5">
                        {incident.attribution.commitMessage}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="micro-label">Mechanism &amp; Causal Narrative</dt>
                      <dd className="text-[var(--text-primary)] mt-1 leading-relaxed">
                        {incident.attribution.narrative}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              {/* Ruled-Out Alternatives & Unknowns */}
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
                <div>
                  <h3 className="micro-label mb-2">Ruled-Out Alternatives</h3>
                  {incident.attribution.ruledOut.length === 0 ? (
                    <p className="text-[12px] text-[var(--text-muted)]">None recorded.</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[var(--text-secondary)]">
                      {incident.attribution.ruledOut.map((r, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <XCircle className="h-3.5 w-3.5 text-[var(--text-muted)] mt-0.5 shrink-0" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-[var(--border-hairline)] pt-3">
                  <h3 className="micro-label mb-2">Stated Unknowns</h3>
                  {incident.attribution.unknowns.length === 0 ? (
                    <p className="text-[12px] text-[var(--text-muted)]">No open unknowns.</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[var(--status-warn-text)]">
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
          {activeTab === "plan" && (
            <div className="space-y-4">
              {/* Autonomy Level Bar */}
              <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-semibold">
                    Bounded Autonomy Level (Code-Enforced Policy)
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    L0 Observe · L1 Suggest · L2 Act with approval · L3 Act within guardrails
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {(["L0", "L1", "L2", "L3"] as AutonomyLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      disabled={killSwitchActive && lvl !== "L0"}
                      onClick={() => handleAutonomyChange(lvl)}
                      className={cn(
                        "rounded-[4px] border px-2.5 py-1 font-mono text-[12px] font-medium transition-colors",
                        incident.autonomyLevel === lvl
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]",
                        killSwitchActive && lvl !== "L0" && "opacity-40 cursor-not-allowed"
                      )}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {incident.plan.length === 0 ? (
                <EmptyState
                  title="No recovery actions proposed"
                  description="Recovery ladder actions appear once attribution is confirmed."
                />
              ) : (
                incident.plan.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[12px] font-semibold">
                            {act.id}
                          </span>
                          <span className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px]">
                            ladder: {act.ladderLevel}
                          </span>
                          <span className="rounded-[4px] border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[11px]">
                            {act.idempotencyClass}
                          </span>
                          <StatusBadge status={act.executionState} />
                          <ProvenanceBadge kind={act.provenance} />
                        </div>

                        {editingActionId === act.id ? (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={editedActionTitle}
                              onChange={(e) => setEditedActionTitle(e.target.value)}
                              className="w-80 rounded-[4px] border border-[var(--border-strong)] px-2 py-1 text-[12.5px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditAction(act.id)}
                              className="rounded-[4px] bg-[var(--accent)] px-2.5 py-1 text-[12px] text-white"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                            {act.title}
                          </h3>
                        )}

                        <div className="font-mono text-[11.5px] text-[var(--text-secondary)]">
                          target: {act.target} · key: {act.idempotencyKey} · reversibility:{" "}
                          {act.reversibility}
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingActionId(act.id);
                            setEditedActionTitle(act.title);
                          }}
                          className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[12px] font-medium hover:bg-[var(--border-hairline)]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectAction(act.id)}
                          className="rounded-[4px] border border-[var(--status-crit-border)] bg-[var(--status-crit-bg)] px-2.5 py-1 text-[12px] font-medium text-[var(--status-crit-text)]"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={killSwitchActive || Boolean(degradedReason)}
                          title={
                            killSwitchActive
                              ? "Blocked: Kill Switch active"
                              : degradedReason
                                ? "Blocked: Degraded Mode active"
                                : "Approve and execute idempotent Git PR"
                          }
                          onClick={() => handleApproveAction(act.id)}
                          className={cn(
                            "rounded-[4px] bg-[var(--accent)] px-3 py-1 text-[12px] font-medium text-white hover:bg-[var(--accent-hover)]",
                            (killSwitchActive || Boolean(degradedReason)) &&
                              "opacity-40 cursor-not-allowed"
                          )}
                        >
                          Approve &amp; Execute
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReplayAction(act.id)}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <CopyCheck className="h-3.5 w-3.5" />
                          Test Replay
                        </button>
                      </div>
                    </div>

                    {/* 8-Guard Safety Chain Verdicts */}
                    <div className="border-t border-[var(--border-hairline)] pt-3">
                      <div className="micro-label mb-2">
                        Safety Chain Verdicts ({act.guards.length} guards)
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {act.guards.map((g) => (
                          <div
                            key={g.guard}
                            className={cn(
                              "rounded-[4px] border px-2.5 py-1.5 text-[12px] flex items-start gap-2",
                              g.passed
                                ? "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                                : "border-[var(--status-crit-border)] bg-[var(--status-crit-bg)]"
                            )}
                          >
                            {g.passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-ok-text)] mt-0.5 shrink-0" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-[var(--status-crit-text)] mt-0.5 shrink-0" />
                            )}
                            <div>
                              <span className="font-mono font-medium">{g.guard}</span>
                              <p className="text-[11.5px] text-[var(--text-secondary)]">
                                {g.reason}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: EXECUTION & VERIFICATION */}
          {activeTab === "verification" && (
            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="micro-label">1. Cause Removed (Control Plane / GitOps)</div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <StatusBadge
                      status={incident.verification.causeRemoved ? "executed" : "pending"}
                    />
                    <BSTTime iso={incident.verification.causeRemovedAt} timeOnly />
                  </div>
                </div>

                <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="micro-label">
                    2. Symptom Resolved (R8 Evaluator · {incident.verification.holdElapsedSeconds}s /{" "}
                    {incident.verification.holdPeriodSeconds}s hold)
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <StatusBadge
                      status={incident.verification.symptomResolved ? "RESOLVED" : "VERIFYING"}
                    />
                    <BSTTime iso={incident.verification.symptomResolvedAt} timeOnly />
                  </div>
                </div>
              </div>

              <p className="text-[13px] text-[var(--text-secondary)]">
                {incident.verification.note}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
                <button
                  type="button"
                  onClick={handleSimulateSymptomRecovered}
                  disabled={!incident.verification.causeRemoved || incident.verification.symptomResolved}
                  className={cn(
                    "rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[12.5px] font-medium",
                    (!incident.verification.causeRemoved || incident.verification.symptomResolved) &&
                      "opacity-40 cursor-not-allowed"
                  )}
                >
                  Simulate R8 Hold-Period Recovery
                </button>

                <button
                  type="button"
                  onClick={handleCloseIncident}
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Close Incident (Human Gate)
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: AGENT TRAJECTORY */}
          {activeTab === "trajectory" && (
            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              {incident.trajectory.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No agent trajectory steps recorded"
                    description="Bounded agent tool calls and guardrail decisions will appear here."
                  />
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                      <th className="px-3 py-2 micro-label">Step</th>
                      <th className="px-3 py-2 micro-label">Phase</th>
                      <th className="px-3 py-2 micro-label">Tool &amp; Args</th>
                      <th className="px-3 py-2 micro-label">Result</th>
                      <th className="px-3 py-2 micro-label">Guardrail</th>
                      <th className="px-3 py-2 micro-label text-right">Latency / Tokens</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)] text-[12.5px]">
                    {incident.trajectory.map((t) => (
                      <tr key={t.step}>
                        <td className="px-3 py-2.5 font-mono tabular-nums">#{t.step}</td>
                        <td className="px-3 py-2.5 font-medium">{t.phase}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-[var(--accent)] flex items-center gap-1">
                            <Terminal className="h-3 w-3" />
                            {t.tool}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {t.argumentsSummary}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                          {t.resultSummary}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={t.guardrailDecision} />
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                          {t.durationMs}ms · {t.tokens} tok
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* TAB 6: AUDIT TIMELINE */}
          {activeTab === "audit" && (
            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
              {incident.audit.map((ev) => (
                <div key={ev.id} className="px-4 py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span className="font-mono text-[12px] font-semibold">
                        {ev.eventType}
                      </span>
                      <span className="text-[12px] text-[var(--text-secondary)]">
                        by {ev.actor} ({ev.role})
                      </span>
                      {ev.beforeAfter && (
                        <span className="font-mono text-[11px] rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 border border-[var(--border-hairline)]">
                          {ev.beforeAfter}
                        </span>
                      )}
                    </div>
                    <p className="text-[12.5px] text-[var(--text-primary)] pl-5">{ev.note}</p>
                  </div>
                  <BSTTime iso={ev.timestamp} />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
