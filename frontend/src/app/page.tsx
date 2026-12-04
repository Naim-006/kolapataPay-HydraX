"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  RefreshCw,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { TinyTeaSprig } from "@/components/shell/tea-backdrop";
import { IntroPage } from "@/components/landing/intro-page";
import { EmptyState } from "@/components/shared/state-views";

export default function OverviewPage() {
  const {
    user,
    services,
    burnTiers,
    incidents,
    policy,
    killSwitchActive,
    lastSyncedAt,
    refreshLiveIncidents,
  } = useOps();
  const { t } = useI18n();
  const [refreshing, setRefreshing] = useState(false);
  const [expandedService, setExpandedService] = useState<string | null>("gateway-edge");
  const [pathFilter, setPathFilter] = useState<"all" | "edge" | "off_edge">("all");
  const [showDeepSre, setShowDeepSre] = useState(false);

  if (!user) {
    return <IntroPage />;
  }

  const filteredServices = services.filter((s) => {
    if (pathFilter === "edge") return s.onEdgePath;
    if (pathFilter === "off_edge") return !s.onEdgePath;
    return true;
  });

  const provenanceSet = Array.from(new Set(services.map((s) => s.provenance)));
  const pageProvenance = provenanceSet.length === 1 ? provenanceSet[0] : "measured";
  const showProvenanceCol = provenanceSet.length > 1;
  const openCount = incidents.filter((i) => i.status !== "RESOLVED").length;
  const edgeServices = services.filter((s) => s.onEdgePath);
  const healthyEdgeCount = edgeServices.filter((s) => !s.firingTier && (s.sli ?? 1) >= s.objective).length;

  return (
    <div className="space-y-7">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("overview.title")}</h1>
            <ProvenanceBadge kind="measured" />
            <span className="ops-chip ops-chip-ok text-[11.5px] font-mono">
              Live Sync (5s)
            </span>
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {t("overview.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {lastSyncedAt && (
            <span className="text-[12px] font-mono text-[var(--text-muted)]">
              Synced <BSTTime iso={lastSyncedAt} />
            </span>
          )}
          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await refreshLiveIncidents();
              setRefreshing(false);
            }}
            className="ops-btn h-9 px-3.5 text-[13px]"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            Refresh
          </button>
          <Link href="/scenarios" className="ops-btn ops-btn-primary h-9 px-4 text-[13px]">
            <FlaskConical className="h-3.5 w-3.5" />
            Run test
          </Link>
        </div>
      </div>

      {/* Live Operations KPI Bar */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="ops-card p-4 space-y-1">
          <div className="micro-label">Open problems</div>
          <div className="text-[24px] font-bold font-mono text-[var(--text)] tabular-nums">
            {openCount}
          </div>
          <div className="text-[12.5px] text-[var(--text-muted)]">
            {incidents.length} recorded
          </div>
        </div>

        <div className="ops-card p-4 space-y-1">
          <div className="micro-label">Customer-facing services</div>
          <div className="text-[24px] font-bold font-mono text-[var(--accent)] tabular-nums">
            {healthyEdgeCount}/{edgeServices.length}
          </div>
          <div className="text-[12.5px] text-[var(--text-muted)]">
            {healthyEdgeCount === edgeServices.length
              ? "All meeting the 99.9% reliability target"
              : `${healthyEdgeCount} of ${edgeServices.length} meeting the 99.9% reliability target`}
          </div>
        </div>

        <div className="ops-card p-4 space-y-1">
          <div className="micro-label">AI control level</div>
          <div className="text-[24px] font-bold font-mono text-[var(--text)]">
            {killSwitchActive ? "L0" : policy.defaultAutonomy}
          </div>
          <div className="text-[12.5px] text-[var(--text-muted)]">
            {killSwitchActive
              ? "Emergency stop active (watch only)"
              : policy.defaultAutonomy === "L1"
                ? "AI only suggests. Protected by 8 safety checks"
                : "Protected by 8 safety checks"}
          </div>
        </div>

        <div className="ops-card p-4 flex flex-col justify-between gap-2">
          <div>
            <div className="micro-label">On-call engineer</div>
            <div className="text-[15px] font-semibold text-[var(--text)] truncate mt-1">
              {user.display_name}
            </div>
            <div className="text-[12px] font-mono text-[var(--accent)] truncate">
              {user.uiRole}
            </div>
          </div>
          {incidents[0] && (
            <Link
              href={`/incidents/${incidents[0].id}`}
              className="text-[12.5px] font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1"
            >
              Open latest problem <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </section>

          {/* Section 1: Active Alerts & Incidents */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2 className="section-title">{t("overview.activeIncidents")}</h2>
              <span className="text-[13px] text-[var(--text-muted)] tabular-nums">
                {incidents.length} recorded ·{" "}
                {incidents.filter((i) => i.status !== "RESOLVED").length} open
              </span>
            </div>

            {incidents.length === 0 ? (
              <EmptyState
                title="No incidents yet"
                description="Run a test scenario to see how the AI investigates."
                actionLabel="Go to test scenarios"
                onAction={() => {
                  window.location.href = "/scenarios";
                }}
              />
            ) : (
            <div className="ops-table-wrap">
              <table className="ops-table w-full min-w-[780px]">
                <colgroup>
                  <col className="w-[100px]" />
                  <col className="w-[130px]" />
                  <col className="w-[190px]" />
                  <col className="min-w-[260px]" />
                  <col className="w-[190px]" />
                  <col className="w-[110px]" />
                  <col className="w-[150px]" />
                  <col className="w-[90px]" />
                </colgroup>
                <thead>
                  <tr>
                    <th className="px-4 whitespace-nowrap">{t("overview.col.id")}</th>
                    <th className="px-4 whitespace-nowrap">{t("overview.col.severity")}</th>
                    <th className="px-4 whitespace-nowrap">{t("overview.col.status")}</th>
                    <th className="px-4 whitespace-nowrap">{t("overview.col.summary")}</th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title={t("overview.tip.edgeVsInternal")}
                    >
                      {t("overview.col.edgeVsInternal")}
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title={t("overview.tip.autonomy")}
                    >
                      {t("overview.col.autonomy")}
                    </th>
                    <th className="px-4 text-right whitespace-nowrap">
                      {t("overview.col.updated")}
                    </th>
                    <th className="px-4 text-right whitespace-nowrap">
                      {t("overview.col.open")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {incidents.map((inc) => (
                    <tr key={inc.id}>
                      <td className="px-4 font-mono text-[14.5px] font-medium ops-inc-emphasis whitespace-nowrap">
                        <Link
                          href={`/incidents/${inc.id}`}
                          title={inc.id}
                          className="text-[var(--text)] hover:underline"
                        >
                          {inc.id.length > 14 ? `${inc.scenarioCode} · ${inc.id.slice(0, 6)}` : inc.id}
                        </Link>
                      </td>
                      <td className="px-4 whitespace-nowrap">
                        <StatusBadge status={inc.severity} />
                      </td>
                      <td className="px-4 whitespace-nowrap">
                        <StatusBadge status={inc.status} variant="dot" />
                      </td>
                      <td className="px-4 text-[15px] text-[var(--text)]">
                        <span title={inc.title} className="line-clamp-2">
                          {inc.title}
                        </span>
                      </td>
                      <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                        <span
                          className={cn(
                            "ops-inc-emphasis text-[var(--text)]",
                            inc.userVisibleErrorRate !== null &&
                              inc.userVisibleErrorRate > 0.1 &&
                              "ops-edge-failing-pill"
                          )}
                        >
                          {inc.userVisibleErrorRate !== null
                            ? `${inc.userVisibleErrorRate.toFixed(2)}%`
                            : "unavailable"}
                        </span>{" "}
                        <span className="text-[var(--text-muted)]">
                          / {inc.internalErrorRate.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap ops-inc-emphasis text-[var(--text)]">
                        {inc.autonomyLevel}
                      </td>
                      <td className="px-4 text-right whitespace-nowrap">
                        <BSTTime iso={inc.updatedAt} timeOnly />
                      </td>
                      <td className="px-4 text-right whitespace-nowrap">
                        <Link
                          href={`/incidents/${inc.id}`}
                          className="inline-flex items-center gap-1 text-[14px] font-medium text-[var(--accent)] hover:underline"
                        >
                          {t("overview.inspect")}
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </section>

          {/* Clean Service Health Summary Grid */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="section-title">Kolapata Pay service health</h2>
                <p className="mt-0.5 text-[13.5px] text-[var(--text-muted)]">
                  Customer-facing services and background services at a glance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDeepSre((v) => !v)}
                className="ops-btn"
              >
                {showDeepSre ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                {showDeepSre
                  ? "Hide advanced metrics"
                  : "Show advanced metrics"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {services.map((svc) => {
                const isFailing =
                  svc.onEdgePath &&
                  svc.userVisibleErrorRate !== null &&
                  svc.userVisibleErrorRate > 0.1;
                return (
                  <div
                    key={svc.id}
                    className={cn(
                      "ops-card p-4 space-y-2",
                      isFailing && "border-[var(--danger-border)]"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono text-[13px] font-semibold text-[var(--text)] break-words">
                        {svc.name}
                      </span>
                      <StatusBadge
                        status={
                          !svc.onEdgePath
                            ? "internal"
                            : isFailing
                            ? "degraded"
                            : "healthy"
                        }
                      />
                    </div>
                    <div className="flex items-baseline justify-between text-[13px]">
                      <span className="text-[var(--text-muted)]">Error rate</span>
                      <span
                        className={cn(
                          "font-mono font-semibold tabular-nums",
                          isFailing ? "text-[var(--danger)]" : "text-[var(--text)]"
                        )}
                      >
                        {svc.userVisibleErrorRate !== null
                          ? `${svc.userVisibleErrorRate.toFixed(2)}%`
                          : `${svc.rawErrorRate.toFixed(1)}% (background)`}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between text-[12.5px] text-[var(--text-muted)]">
                      <span>Allowed errors left (30 days)</span>
                      <span className="font-mono tabular-nums">
                        {svc.budgetRemainingPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {showDeepSre && (
          <>
          {/* Section 2: Per-Service SLI, Exclusions & Error Budget */}
          <section className="relative space-y-3">
            <TinyTeaSprig
              aria-hidden="true"
              className="tea-light-only pointer-events-none select-none absolute top-14 -left-7 w-6 h-6 text-[#5F8F58] opacity-[0.35]"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="section-title">{t("overview.sliSectionTitle")}</h2>
                <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
                  {t("overview.sliSectionDesc")}
                </p>
              </div>
              <div
                role="group"
                aria-label="Filter services by path"
                className="ops-glass ops-segment-wrap inline-flex items-center rounded-[12px] p-1 gap-1"
              >
                {(["all", "edge", "off_edge"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    data-active={pathFilter === f ? "true" : undefined}
                    onClick={() => setPathFilter(f)}
                    className={cn(
                      "ops-segment-btn rounded-[8px] px-3 py-1.5 text-[13.5px] font-medium whitespace-nowrap border transition-colors",
                      pathFilter === f
                        ? "bg-[var(--accent-bg)] text-[var(--accent)] border-[var(--accent-border)]"
                        : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {f === "all"
                      ? `${t("overview.filter.all")} (8)`
                      : f === "edge"
                        ? `${t("overview.filter.edge")} (5)`
                        : `${t("overview.filter.offEdge")} (3)`}
                  </button>
                ))}
              </div>
            </div>

            <div className="ops-table-wrap">
              <table className="ops-table w-full min-w-[820px]">
                <colgroup>
                  <col className="w-[44px]" />
                  <col className="min-w-[220px]" />
                  <col className="w-[100px]" />
                  <col className="w-[90px]" />
                  <col className="w-[140px]" />
                  <col className="w-[110px]" />
                  <col className="w-[180px]" />
                  <col className="w-[160px]" />
                  {showProvenanceCol && <col className="w-[130px]" />}
                </colgroup>
                <thead>
                  <tr>
                    <th className="px-3 w-[44px]" aria-label="Expand exclusions" />
                    <th className="px-4 whitespace-nowrap">{t("overview.col.service")}</th>
                    <th className="px-4 whitespace-nowrap">{t("overview.col.path")}</th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title={t("overview.tip.slo")}
                    >
                      {t("overview.col.slo")}
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title={t("overview.tip.userVisibleSli")}
                    >
                      {t("overview.col.userVisibleSli")}
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title={t("overview.tip.rawError")}
                    >
                      {t("overview.col.rawError")}
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title={t("overview.tip.budgetLeft")}
                    >
                      {t("overview.col.budgetLeft")}
                    </th>
                    <th
                      className="px-4 text-right whitespace-nowrap"
                      title={t("overview.tip.burn")}
                    >
                      {t("overview.col.burn")}
                    </th>
                    {showProvenanceCol && (
                      <th className="px-4 text-right whitespace-nowrap">
                        {t("overview.col.provenance")}
                      </th>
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
                    const isWarnBudget =
                      !isLowBudget && svc.budgetRemainingPct < 90;

                    return (
                      <React.Fragment key={svc.id}>
                        <tr
                          onClick={() =>
                            hasExclusions &&
                            setExpandedService(isExpanded ? null : svc.id)
                          }
                          className={cn(
                            hasExclusions && "cursor-pointer",
                            isExpanded && "bg-[var(--glass-strong)]"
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
                                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--glass-strong)] hover:text-[var(--text)]"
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
                            <div className="text-[15.5px] font-semibold text-[var(--text)] whitespace-nowrap">
                              {svc.name}
                            </div>
                            <div className="text-[12.5px] text-[var(--text-muted)] whitespace-nowrap">
                              {svc.team}
                            </div>
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            <span
                              className={cn(
                                "ops-chip",
                                svc.onEdgePath
                                  ? "bg-[var(--glass-strong)] text-[var(--text)] border-[var(--border-strong)]"
                                  : "ops-chip-neutral"
                              )}
                            >
                              {svc.onEdgePath
                                ? t("overview.path.edge")
                                : t("overview.path.offEdge")}
                            </span>
                          </td>
                          <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap text-[var(--text)]">
                            {svc.objective.toFixed(2)}%
                          </td>
                          <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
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
                              <span className="text-[var(--text-muted)]">
                                {t("overview.sli.naInternal")}
                              </span>
                            )}
                          </td>
                          <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap text-[var(--text-muted)]">
                            {svc.rawErrorRate.toFixed(2)}%
                          </td>
                          <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                            <div className="inline-flex items-center gap-2.5">
                              <div className="ops-progress w-[56px]">
                                <div
                                  className={cn(
                                    "ops-progress-fill",
                                    isLowBudget
                                      ? "bg-[var(--progress-danger)]"
                                      : isWarnBudget
                                        ? "bg-[var(--progress-warn)]"
                                        : "bg-[var(--progress-ok)]"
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
                          <td className="px-4 text-right text-[14px] tabular-nums whitespace-nowrap">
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
                            <td className="px-4 text-right whitespace-nowrap">
                              {svc.provenance !== pageProvenance ? (
                                <ProvenanceBadge kind={svc.provenance} />
                              ) : (
                                <span className="text-[12.5px] text-[var(--text-muted)]">
                                  {svc.provenance}
                                </span>
                              )}
                            </td>
                          )}
                        </tr>

                        {/* Expanded Exclusions Breakdown */}
                        {isExpanded && hasExclusions && (
                          <tr className="ops-exclusion-row bg-[var(--glass-strong)] hover:!bg-[var(--glass-strong)]">
                            <td
                              colSpan={showProvenanceCol ? 9 : 8}
                              className="p-0 h-auto border-l-[3px] border-l-[var(--accent)]"
                            >
                              <div className="px-6 py-4 space-y-3">
                                <div className="micro-label">
                                  {t("overview.exclusions.heading")} {svc.name} (
                                  {svc.requestsUserVisible.toLocaleString()} user-visible /{" "}
                                  {svc.requestsTotal.toLocaleString()} total)
                                </div>
                                <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
                                  {svc.exclusions.map((ex) => (
                                    <div
                                      key={ex.rule}
                                      className="ops-exclusion-card rounded-[12px] border border-[var(--border)] bg-[var(--glass)] p-4 flex flex-col justify-between"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-mono text-[14px] font-medium text-[var(--text)]">
                                            {ex.rule}
                                          </span>
                                          <span className="text-[13px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                                            -{ex.removedCount.toLocaleString()} reqs
                                          </span>
                                        </div>
                                        <p
                                          title={ex.reason}
                                          className="mt-1.5 text-[13.5px] text-[var(--text-muted)] line-clamp-2"
                                        >
                                          {ex.reason}
                                        </p>
                                      </div>
                                      <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center justify-between text-[13px]">
                                        <span className="text-[var(--text-muted)]">
                                          {t("overview.exclusions.sliWithout")}
                                        </span>
                                        <span
                                          className={cn(
                                            "text-[14.5px] tabular-nums font-semibold text-[var(--text)]",
                                            ex.sliWithoutExclusion < svc.objective
                                              ? "ops-sli-danger"
                                              : "ops-sli-ok"
                                          )}
                                        >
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
              <h2 className="section-title">{t("overview.ladderTitle")}</h2>
              <span className="text-[13.5px] text-[var(--text-muted)]">
                {t("overview.ladderNote")}
              </span>
            </div>

            <div className="ops-table-wrap">
              <table className="ops-table min-w-[740px]">
                <thead>
                  <tr>
                    <th className="px-4 whitespace-nowrap">{t("overview.col.tier")}</th>
                    <th className="px-4 whitespace-nowrap">{t("overview.col.windows")}</th>
                    <th className="px-4 text-right whitespace-nowrap">
                      {t("overview.col.threshold")}
                    </th>
                    <th className="px-4 text-right whitespace-nowrap">
                      {t("overview.col.longBurn")}
                    </th>
                    <th className="px-4 text-right whitespace-nowrap">
                      {t("overview.col.shortBurn")}
                    </th>
                    <th className="px-4 text-right whitespace-nowrap">
                      {t("overview.col.state")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {burnTiers.map((tRow) => (
                    <tr key={tRow.tier}>
                      <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                        {tRow.label}
                      </td>
                      <td className="px-4 font-mono text-[14px] text-[var(--text-muted)] whitespace-nowrap">
                        {tRow.longWindow} &amp;&amp; {tRow.shortWindow}
                      </td>
                      <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                        {tRow.threshold.toFixed(1)}x
                      </td>
                      <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                        {tRow.longBurn.toFixed(1)}x
                      </td>
                      <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                        {tRow.shortBurn.toFixed(1)}x
                      </td>
                      <td className="px-4 text-right whitespace-nowrap">
                        <StatusBadge status={tRow.firing ? "FIRING" : "CLEARED"} />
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
