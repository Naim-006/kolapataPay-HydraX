"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ArrowUpRight } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { BURN_TIERS_FIXTURE } from "@/lib/mock-data";
import type { ViewMode } from "@/lib/schemas";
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

export default function OverviewPage() {
  const { services, incidents, degradedReason, setDegradedReason } = useOps();
  const [viewState, setViewState] = useState<ViewMode>("ready");
  const [expandedService, setExpandedService] = useState<string | null>("gateway-edge");
  const [pathFilter, setPathFilter] = useState<"all" | "edge" | "off_edge">("all");

  const filteredServices = services.filter((s) => {
    if (pathFilter === "edge") return s.onEdgePath;
    if (pathFilter === "off_edge") return !s.onEdgePath;
    return true;
  });

  const effectiveState: ViewMode =
    degradedReason && viewState === "ready" ? "degraded" : viewState;

  const provenanceSet = Array.from(new Set(services.map((s) => s.provenance)));
  const pageProvenance = provenanceSet.length === 1 ? provenanceSet[0] : "fixture data";
  const showProvenanceCol = provenanceSet.length > 1;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">Service Mesh SLO Overview</h1>
            <ProvenanceBadge kind={pageProvenance} />
          </div>
          <p className="mt-1 text-[14px] text-[var(--text-muted)]">
            Edge-path indicator, exclusion accounting, 30-day error budget, and 4-tier
            multi-window burn ladder.
          </p>
        </div>

        {/* View State Inspector */}
        <div className="h-9 flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 shrink-0">
          <span className="micro-label whitespace-nowrap">View state</span>
          <select
            aria-label="Preview view state"
            value={viewState}
            onChange={(e) => {
              const next = e.target.value as ViewMode;
              setViewState(next);
              if (next === "degraded" && !degradedReason) {
                setDegradedReason("Prometheus Mimir timeout (> 3s); showing cached snapshot");
              } else if (next !== "degraded" && degradedReason) {
                setDegradedReason(null);
              }
            }}
            className="border-0 bg-transparent min-h-0 h-8 pr-1 font-mono text-[12.5px] text-[var(--text)] focus:outline-none cursor-pointer"
          >
            <option value="ready">ready</option>
            <option value="loading">loading</option>
            <option value="empty">empty</option>
            <option value="error">error</option>
            <option value="degraded">degraded</option>
            <option value="needs_review">needs_review</option>
          </select>
        </div>
      </div>

      {/* State Handlers */}
      {effectiveState === "loading" && <LoadingRows rows={6} />}

      {effectiveState === "error" && (
        <ErrorBanner
          code="PROMETHEUS_QUERY_FAILED"
          message="Failed to evaluate 5m/1h burn windows from telemetry store."
          detail="Upstream /api/v1/slo returned HTTP 503. Existing audit records remain readable."
          onRetry={() => setViewState("ready")}
        />
      )}

      {effectiveState === "empty" && (
        <EmptyState
          title="No telemetry ingested for this window"
          description="Select a scenario fixture in Scenario Runner or connect a local OpenTelemetry Collector to populate service SLIs."
          actionLabel="Restore fixture data"
          onAction={() => setViewState("ready")}
        />
      )}

      {(effectiveState === "ready" ||
        effectiveState === "degraded" ||
        effectiveState === "needs_review") && (
        <>
          {effectiveState === "needs_review" && (
            <NeedsReviewCallout
              reason="INC-006 (kyc-service) has a 90s scrape gap and sampled-out traces; attribution declined."
              missingItems={[
                "TraceQL spans for 18:08-18:10 BST",
                "Prometheus counter samples during scrape gap",
              ]}
            />
          )}

          {/* Section 1: Active Alerts & Incidents */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2 className="section-title">Active Incidents &amp; Alerts</h2>
              <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                {incidents.length} tracked ·{" "}
                {incidents.filter((i) => i.status !== "RESOLVED").length} open
              </span>
            </div>

            <div className="ops-table-wrap">
              <table className="ops-table min-w-[1070px]">
                <colgroup>
                  <col className="w-[90px]" />
                  <col className="w-[128px]" />
                  <col className="w-[170px]" />
                  <col className="min-w-[240px]" />
                  <col className="w-[170px]" />
                  <col className="w-[90px]" />
                  <col className="w-[130px]" />
                  <col className="w-[80px]" />
                </colgroup>
                <thead>
                  <tr>
                    <th className="px-3 whitespace-nowrap">ID</th>
                    <th className="px-3 whitespace-nowrap">Severity</th>
                    <th className="px-3 whitespace-nowrap">Status</th>
                    <th className="px-3 whitespace-nowrap">Summary</th>
                    <th
                      className="px-3 text-right whitespace-nowrap"
                      title="Failure rate seen by users at the edge vs inside the mesh"
                    >
                      Edge vs Internal
                    </th>
                    <th
                      className="px-3 text-right whitespace-nowrap"
                      title="How much the agent may do alone: L0 none ... L3 most"
                    >
                      Autonomy
                    </th>
                    <th className="px-3 text-right whitespace-nowrap">Updated (BST)</th>
                    <th className="px-3 text-right whitespace-nowrap">Open</th>
                  </tr>
                </thead>
                <tbody>
                  {incidents.map((inc) => (
                    <tr key={inc.id}>
                      <td className="px-3 font-mono text-[13px] font-medium whitespace-nowrap">
                        <Link
                          href={`/incidents/${inc.id}`}
                          className="text-[var(--accent)] hover:underline"
                        >
                          {inc.id}
                        </Link>
                      </td>
                      <td className="px-3 whitespace-nowrap">
                        <StatusBadge status={inc.severity} />
                      </td>
                      <td className="px-3 whitespace-nowrap">
                        <StatusBadge status={inc.status} />
                      </td>
                      <td className="px-3 text-[13.5px] text-[var(--text)]">
                        <span title={inc.title} className="line-clamp-2">
                          {inc.title}
                        </span>
                      </td>
                      <td className="px-3 text-right font-mono text-[13px] tabular-nums whitespace-nowrap">
                        <span className="text-[var(--text)]">
                          {inc.userVisibleErrorRate !== null
                            ? `${inc.userVisibleErrorRate.toFixed(2)}%`
                            : "unavailable"}
                        </span>{" "}
                        <span className="text-[var(--text-muted)]">
                          / {inc.internalErrorRate.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-3 text-right font-mono text-[13px] tabular-nums whitespace-nowrap text-[var(--text)]">
                        {inc.autonomyLevel}
                      </td>
                      <td className="px-3 text-right whitespace-nowrap">
                        <BSTTime iso={inc.updatedAt} timeOnly />
                      </td>
                      <td className="px-3 text-right whitespace-nowrap">
                        <Link
                          href={`/incidents/${inc.id}`}
                          className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[var(--accent)] hover:underline"
                        >
                          Inspect
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 2: Per-Service SLI, Exclusions & Error Budget */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="section-title">
                  Per-Service SLI, Exclusions &amp; 30-Day Error Budget
                </h2>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Click any edge service row to inspect excluded requests and the SLI
                  without exclusions.
                </p>
              </div>
              <div
                role="group"
                aria-label="Filter services by path"
                className="flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] p-1 gap-0.5"
              >
                {(["all", "edge", "off_edge"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPathFilter(f)}
                    className={cn(
                      "rounded-[6px] px-3 py-1 text-[12.5px] font-medium whitespace-nowrap transition-colors",
                      pathFilter === f
                        ? "bg-[var(--accent-bg)] text-[var(--accent)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {f === "all"
                      ? "All (8)"
                      : f === "edge"
                        ? "Edge Path (5)"
                        : "Off-Edge (3)"}
                  </button>
                ))}
              </div>
            </div>

            <div className="ops-table-wrap">
              <table className="ops-table min-w-[920px]">
                <colgroup>
                  <col className="w-[44px]" />
                  <col className="min-w-[200px]" />
                  <col className="w-[95px]" />
                  <col className="w-[85px]" />
                  <col className="w-[135px]" />
                  <col className="w-[105px]" />
                  <col className="w-[170px]" />
                  <col className="w-[150px]" />
                  {showProvenanceCol && <col className="w-[115px]" />}
                </colgroup>
                <thead>
                  <tr>
                    <th className="px-3 w-[44px]" aria-label="Expand exclusions" />
                    <th className="px-4 whitespace-nowrap">Service</th>
                    <th className="px-4 whitespace-nowrap">Path</th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title="Target reliability for this service"
                    >
                      SLO
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title="Reliability users actually experienced, after exclusions"
                    >
                      User-Visible SLI
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title="Error rate before any exclusions"
                    >
                      Raw Error
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title="How much allowed error is left over the last 30 days"
                    >
                      30d Budget Left
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title="How fast the error budget is being used. 1x = on pace, higher = faster"
                    >
                      Burn (1h / 5m)
                    </th>
                    {showProvenanceCol && (
                      <th className="px-4 text-right whitespace-nowrap">Provenance</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filteredServices.map((svc) => {
                    const isExpanded = expandedService === svc.id;
                    const hasExclusions = svc.exclusions.length > 0;
                    const isBurning = svc.firingTier !== null;
                    const isSliBreached = svc.sli !== null && svc.sli < svc.objective;
                    const isLowBudget = svc.budgetRemainingPct < 80;

                    return (
                      <React.Fragment key={svc.id}>
                        <tr
                          onClick={() =>
                            hasExclusions &&
                            setExpandedService(isExpanded ? null : svc.id)
                          }
                          className={cn(
                            hasExclusions && "cursor-pointer",
                            isExpanded && "bg-[var(--surface-2)]"
                          )}
                        >
                          <td className="px-3 text-center">
                            {hasExclusions ? (
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-label={`Toggle exclusion breakdown for ${svc.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedService(isExpanded ? null : svc.id);
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--border)] hover:text-[var(--text)]"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </button>
                            ) : null}
                          </td>
                          <td className="px-4">
                            <div className="font-mono text-[14px] font-medium text-[var(--text)] whitespace-nowrap">
                              {svc.name}
                            </div>
                            <div className="text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                              {svc.team}
                            </div>
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            <span
                              className={cn(
                                "ops-chip font-mono",
                                svc.onEdgePath
                                  ? "bg-[var(--surface-2)] text-[var(--text)] border-[var(--border-strong)]"
                                  : "ops-chip-neutral"
                              )}
                            >
                              {svc.onEdgePath ? "edge" : "off-edge"}
                            </span>
                          </td>
                          <td className="px-4 text-right font-mono text-[13.5px] tabular-nums whitespace-nowrap text-[var(--text)]">
                            {svc.objective.toFixed(2)}%
                          </td>
                          <td className="px-4 text-right font-mono text-[13.5px] tabular-nums whitespace-nowrap">
                            {svc.sli !== null ? (
                              <span
                                className={cn(
                                  isSliBreached
                                    ? "font-semibold text-[var(--danger)]"
                                    : "text-[var(--text)]"
                                )}
                              >
                                {svc.sli.toFixed(2)}%
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">N/A (internal)</span>
                            )}
                          </td>
                          <td className="px-4 text-right font-mono text-[13.5px] tabular-nums whitespace-nowrap text-[var(--text-muted)]">
                            {svc.rawErrorRate.toFixed(2)}%
                          </td>
                          <td className="px-4 text-right font-mono text-[13.5px] tabular-nums whitespace-nowrap">
                            <div className="inline-flex items-center gap-2.5">
                              <div className="ops-progress w-[56px]">
                                <div
                                  className={cn(
                                    "ops-progress-fill",
                                    isLowBudget ? "bg-[var(--danger)]" : "bg-[var(--ok)]"
                                  )}
                                  style={{ width: `${svc.budgetRemainingPct}%` }}
                                />
                              </div>
                              <span
                                className={cn(
                                  isLowBudget
                                    ? "font-semibold text-[var(--danger)]"
                                    : "text-[var(--text)]"
                                )}
                              >
                                {svc.budgetRemainingPct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                          <td className="px-4 text-right font-mono text-[13px] tabular-nums whitespace-nowrap">
                            {svc.burnRate1h !== null && svc.burnRate5m !== null ? (
                              <span
                                className={cn(
                                  isBurning
                                    ? "font-semibold text-[var(--danger)]"
                                    : "text-[var(--text-muted)]"
                                )}
                              >
                                {svc.burnRate1h.toFixed(1)}x / {svc.burnRate5m.toFixed(1)}x
                              </span>
                            ) : (
                              <span className="text-[var(--text-faint)]">—</span>
                            )}
                          </td>
                          {showProvenanceCol && (
                            <td className="px-4 text-right font-mono text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                              {svc.provenance}
                            </td>
                          )}
                        </tr>

                        {/* Expanded Exclusions Breakdown */}
                        {isExpanded && hasExclusions && (
                          <tr className="bg-[var(--surface-2)] hover:!bg-[var(--surface-2)]">
                            <td
                              colSpan={showProvenanceCol ? 9 : 8}
                              className="p-0 border-l-[3px] border-l-[var(--accent)]"
                            >
                              <div className="px-6 py-4 space-y-3">
                                <div className="micro-label">
                                  Exclusion Accounting for {svc.name} (
                                  {svc.requestsUserVisible.toLocaleString()} user-visible /{" "}
                                  {svc.requestsTotal.toLocaleString()} total)
                                </div>
                                <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
                                  {svc.exclusions.map((ex) => (
                                    <div
                                      key={ex.rule}
                                      className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-between"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-mono text-[13px] font-medium text-[var(--text)]">
                                            {ex.rule}
                                          </span>
                                          <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                                            -{ex.removedCount.toLocaleString()} reqs
                                          </span>
                                        </div>
                                        <p
                                          title={ex.reason}
                                          className="mt-1.5 text-[12.5px] text-[var(--text-muted)] line-clamp-2"
                                        >
                                          {ex.reason}
                                        </p>
                                      </div>
                                      <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center justify-between text-[12px]">
                                        <span className="text-[var(--text-muted)]">
                                          SLI without rule:
                                        </span>
                                        <span className="font-mono text-[13px] tabular-nums font-medium text-[var(--text)]">
                                          {ex.sliWithoutExclusion.toFixed(2)}%
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3: 4-Tier Multi-Window Burn Rate Ladder */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-title">
                4-Tier Multi-Window Burn Ladder (payments-api)
              </h2>
              <span className="text-[12.5px] text-[var(--text-muted)]">
                Requires both long and short windows above threshold to fire
              </span>
            </div>

            <div className="ops-table-wrap">
              <table className="ops-table min-w-[700px]">
                <thead>
                  <tr>
                    <th className="px-4 whitespace-nowrap">Tier</th>
                    <th className="px-4 whitespace-nowrap">Windows (Long / Short)</th>
                    <th className="px-4 text-right whitespace-nowrap">Threshold</th>
                    <th className="px-4 text-right whitespace-nowrap">Long Burn</th>
                    <th className="px-4 text-right whitespace-nowrap">Short Burn</th>
                    <th className="px-4 text-right whitespace-nowrap">State</th>
                  </tr>
                </thead>
                <tbody>
                  {BURN_TIERS_FIXTURE.map((t) => (
                    <tr key={t.tier}>
                      <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                        {t.label}
                      </td>
                      <td className="px-4 font-mono text-[13px] text-[var(--text-muted)] whitespace-nowrap">
                        {t.longWindow} &amp;&amp; {t.shortWindow}
                      </td>
                      <td className="px-4 text-right font-mono text-[13.5px] tabular-nums whitespace-nowrap">
                        {t.threshold.toFixed(1)}x
                      </td>
                      <td className="px-4 text-right font-mono text-[13.5px] tabular-nums whitespace-nowrap">
                        {t.longBurn.toFixed(1)}x
                      </td>
                      <td className="px-4 text-right font-mono text-[13.5px] tabular-nums whitespace-nowrap">
                        {t.shortBurn.toFixed(1)}x
                      </td>
                      <td className="px-4 text-right whitespace-nowrap">
                        <StatusBadge status={t.firing ? "FIRING" : "CLEARED"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
