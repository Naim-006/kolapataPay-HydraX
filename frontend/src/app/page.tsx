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

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
              Service Mesh SLO Overview
            </h1>
            <ProvenanceBadge kind="fixture data" />
          </div>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            Edge-path indicator, exclusion accounting, 30-day error budget, and 4-tier
            multi-window burn ladder.
          </p>
        </div>

        {/* View State Inspector (for testing all 5 required states) */}
        <div className="flex items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
          <span className="micro-label">View state</span>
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
            className="bg-transparent font-mono text-[12px] text-[var(--text-primary)] focus:outline-none cursor-pointer"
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
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Active Incidents &amp; Alerts
              </h2>
              <span className="font-mono text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                {incidents.length} tracked ·{" "}
                {incidents.filter((i) => i.status !== "RESOLVED").length} open
              </span>
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    <th className="px-3 py-2 micro-label">ID</th>
                    <th className="px-3 py-2 micro-label">Severity</th>
                    <th className="px-3 py-2 micro-label">Status</th>
                    <th className="px-3 py-2 micro-label">Summary</th>
                    <th className="px-3 py-2 micro-label text-right">Edge vs Internal</th>
                    <th className="px-3 py-2 micro-label text-right">Autonomy</th>
                    <th className="px-3 py-2 micro-label text-right">Updated (BST)</th>
                    <th className="px-3 py-2 micro-label text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                  {incidents.map((inc) => (
                    <tr
                      key={inc.id}
                      className="hover:bg-[var(--bg-canvas)] transition-colors"
                    >
                      <td className="px-3 py-2.5 font-mono text-[12.5px] font-medium">
                        <Link
                          href={`/incidents/${inc.id}`}
                          className="text-[var(--accent)] hover:underline"
                        >
                          {inc.id}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={inc.severity} />
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={inc.status} />
                      </td>
                      <td className="px-3 py-2.5 text-[var(--text-primary)] max-w-md truncate">
                        {inc.title}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                        {inc.userVisibleErrorRate !== null
                          ? `${inc.userVisibleErrorRate.toFixed(2)}%`
                          : "unavailable"}{" "}
                        <span className="text-[var(--text-muted)]">
                          / {inc.internalErrorRate.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[12px]">
                        {inc.autonomyLevel}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <BSTTime iso={inc.updatedAt} timeOnly />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Link
                          href={`/incidents/${inc.id}`}
                          className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[var(--accent)] hover:underline"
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
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Per-Service SLI, Exclusions &amp; 30-Day Error Budget
                </h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Click any edge service row to inspect excluded requests and the SLI
                  without exclusions.
                </p>
              </div>
              <div className="flex items-center rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5 text-[12px]">
                {(["all", "edge", "off_edge"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPathFilter(f)}
                    className={cn(
                      "rounded-[3px] px-2.5 py-1 font-medium transition-colors",
                      pathFilter === f
                        ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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

            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    <th className="px-3 py-2 micro-label w-8"></th>
                    <th className="px-3 py-2 micro-label">Service</th>
                    <th className="px-3 py-2 micro-label">Path</th>
                    <th className="px-3 py-2 micro-label text-right">SLO</th>
                    <th className="px-3 py-2 micro-label text-right">User-Visible SLI</th>
                    <th className="px-3 py-2 micro-label text-right">Raw Error</th>
                    <th className="px-3 py-2 micro-label text-right">30d Budget Left</th>
                    <th className="px-3 py-2 micro-label text-right">Burn (1h / 5m)</th>
                    <th className="px-3 py-2 micro-label text-right">Provenance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                  {filteredServices.map((svc) => {
                    const isExpanded = expandedService === svc.id;
                    const hasExclusions = svc.exclusions.length > 0;
                    const isBurning = svc.firingTier !== null;

                    return (
                      <React.Fragment key={svc.id}>
                        <tr
                          onClick={() =>
                            hasExclusions &&
                            setExpandedService(isExpanded ? null : svc.id)
                          }
                          className={cn(
                            "transition-colors",
                            hasExclusions
                              ? "cursor-pointer hover:bg-[var(--bg-canvas)]"
                              : "bg-[var(--bg-surface)]",
                            isExpanded && "bg-[var(--bg-canvas)]"
                          )}
                        >
                          <td className="px-3 py-2.5 text-[var(--text-muted)]">
                            {hasExclusions ? (
                              isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono text-[12.5px] font-medium text-[var(--text-primary)]">
                              {svc.name}
                            </div>
                            <div className="text-[11.5px] text-[var(--text-muted)]">
                              {svc.team}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={cn(
                                "font-mono text-[11px] rounded-[4px] border px-1.5 py-0.5",
                                svc.onEdgePath
                                  ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                                  : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                              )}
                            >
                              {svc.onEdgePath ? "edge" : "off-edge"}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12.5px] tabular-nums">
                            {svc.objective.toFixed(2)}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12.5px] tabular-nums font-medium">
                            {svc.sli !== null ? (
                              <span
                                className={
                                  svc.sli < svc.objective
                                    ? "text-[var(--status-crit-text)]"
                                    : "text-[var(--status-ok-text)]"
                                }
                              >
                                {svc.sli.toFixed(2)}%
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">N/A (internal)</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                            {svc.rawErrorRate.toFixed(2)}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12.5px] tabular-nums">
                            <div className="inline-flex items-center gap-2">
                              <div className="w-16 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden border border-[var(--border-hairline)]">
                                <div
                                  className={cn(
                                    "h-full",
                                    svc.budgetRemainingPct < 80
                                      ? "bg-[var(--status-crit-text)]"
                                      : "bg-[var(--accent)]"
                                  )}
                                  style={{ width: `${svc.budgetRemainingPct}%` }}
                                />
                              </div>
                              <span>{svc.budgetRemainingPct.toFixed(1)}%</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[12px] tabular-nums">
                            {svc.burnRate1h !== null && svc.burnRate5m !== null ? (
                              <span
                                className={
                                  isBurning
                                    ? "font-semibold text-[var(--status-crit-text)]"
                                    : "text-[var(--text-secondary)]"
                                }
                              >
                                {svc.burnRate1h.toFixed(1)}x / {svc.burnRate5m.toFixed(1)}x
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <ProvenanceBadge kind={svc.provenance} />
                          </td>
                        </tr>

                        {/* Expanded Exclusions Breakdown */}
                        {isExpanded && hasExclusions && (
                          <tr className="bg-[var(--bg-subtle)]">
                            <td colSpan={9} className="px-6 py-3">
                              <div className="text-[11.5px] font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2">
                                Exclusion Accounting for {svc.name} ({svc.requestsUserVisible.toLocaleString()} user-visible / {svc.requestsTotal.toLocaleString()} total)
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                {svc.exclusions.map((ex) => (
                                  <div
                                    key={ex.rule}
                                    className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5"
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-mono text-[12px] font-medium text-[var(--text-primary)]">
                                        {ex.rule}
                                      </span>
                                      <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                                        -{ex.removedCount.toLocaleString()} reqs
                                      </span>
                                    </div>
                                    <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">
                                      {ex.reason}
                                    </p>
                                    <div className="mt-1.5 pt-1.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11.5px]">
                                      <span className="text-[var(--text-muted)]">
                                        SLI without rule:
                                      </span>
                                      <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                                        {ex.sliWithoutExclusion.toFixed(2)}%
                                      </span>
                                    </div>
                                  </div>
                                ))}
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
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                4-Tier Multi-Window Burn Ladder (payments-api)
              </h2>
              <span className="text-[12px] text-[var(--text-secondary)]">
                Requires both long and short windows above threshold to fire
              </span>
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    <th className="px-3 py-2 micro-label">Tier</th>
                    <th className="px-3 py-2 micro-label">Windows (Long / Short)</th>
                    <th className="px-3 py-2 micro-label text-right">Threshold</th>
                    <th className="px-3 py-2 micro-label text-right">Long Burn</th>
                    <th className="px-3 py-2 micro-label text-right">Short Burn</th>
                    <th className="px-3 py-2 micro-label text-right">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                  {BURN_TIERS_FIXTURE.map((t) => (
                    <tr key={t.tier}>
                      <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                        {t.label}
                      </td>
                      <td className="px-3 py-2 font-mono text-[12px] text-[var(--text-secondary)]">
                        {t.longWindow} &amp;&amp; {t.shortWindow}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-[12.5px] tabular-nums">
                        {t.threshold.toFixed(1)}x
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-[12.5px] tabular-nums">
                        {t.longBurn.toFixed(1)}x
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-[12.5px] tabular-nums">
                        {t.shortBurn.toFixed(1)}x
                      </td>
                      <td className="px-3 py-2 text-right">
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
