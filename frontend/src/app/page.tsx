"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  FlaskConical,
  GitBranch,
  Lock,
  LogIn,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import type { ViewMode } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { TinyTeaSprig } from "@/components/shell/tea-backdrop";
import { IntroPage } from "@/components/landing/intro-page";
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  NeedsReviewCallout,
} from "@/components/shared/state-views";

export default function OverviewPage() {
  const {
    user,
    services,
    burnTiers,
    incidents,
    dataMode,
    degradedReason,
    setDegradedReason,
  } = useOps();
  const { t } = useI18n();
  const [viewState, setViewState] = useState<ViewMode>("ready");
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

  const effectiveState: ViewMode =
    degradedReason && viewState === "ready" ? "degraded" : viewState;

  const provenanceSet = Array.from(new Set(services.map((s) => s.provenance)));
  const pageProvenance =
    dataMode === "live"
      ? "measured"
      : provenanceSet.length === 1
      ? provenanceSet[0]
      : "fixture data";
  const showProvenanceCol = provenanceSet.length > 1;

  return (
    <div className="space-y-7">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("overview.title")}</h1>
            <ProvenanceBadge kind={pageProvenance} />
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {t("overview.subtitle")}
          </p>
        </div>

        {/* View State Inspector */}
        <div className="ops-viewstate-control h-10 flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] px-3 shrink-0">
          <span className="micro-label whitespace-nowrap">{t("overview.viewState")}</span>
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
            className="border-0 bg-transparent min-h-0 h-9 pr-1 font-mono text-[13.5px] text-[var(--text)] focus:outline-none cursor-pointer"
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
          message={t("overview.errorMsg")}
          detail={t("overview.errorDetail")}
          retryLabel={t("state.retry")}
          onRetry={() => setViewState("ready")}
        />
      )}

      {effectiveState === "empty" && (
        <EmptyState
          title={t("overview.emptyTitle")}
          description={t("overview.emptyDesc")}
          actionLabel={t("overview.emptyAction")}
          onAction={() => setViewState("ready")}
        />
      )}

      {(effectiveState === "ready" ||
        effectiveState === "degraded" ||
        effectiveState === "needs_review") && (
        <>
          {effectiveState === "needs_review" && (
            <NeedsReviewCallout
              heading={t("state.needsReviewHeading")}
              resolveLabel={t("state.supplyOperatorInput")}
              reason="INC-006 (kyc-service) has a 90s scrape gap and sampled-out traces; attribution declined."
              missingItems={[
                "TraceQL spans for 18:08-18:10 BST",
                "Prometheus counter samples during scrape gap",
              ]}
            />
          )}

          {/* Target-Based 4-Step Guided Command Center */}
          <section className="ops-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="card-title">How CHA-BAGAN OPS AI Works</h2>
                <p className="text-[13.5px] text-[var(--text-muted)] mt-0.5">
                  Follow these 4 steps to detect, investigate with Gemini AI, approve safely, and resolve an outage.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!user ? (
                  <Link href="/login" className="ops-btn ops-btn-primary">
                    <LogIn className="h-4 w-4" />
                    Step 1: Sign In
                  </Link>
                ) : (
                  <Link href="/scenarios" className="ops-btn ops-btn-primary">
                    <FlaskConical className="h-4 w-4" />
                    Simulate Incident
                  </Link>
                )}
                {incidents[0] && (
                  <Link href={`/incidents/${incidents[0].id}`} className="ops-btn">
                    Inspect Latest
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Link
                href="/login"
                className={cn(
                  "rounded-[12px] border p-3.5 transition-colors hover:bg-[var(--glass-strong)]",
                  user
                    ? "border-[var(--ok-border)] bg-[var(--ok-bg)]"
                    : "border-[var(--border)] bg-[var(--glass-strong)]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="micro-label">Step 1</span>
                  {user ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--ok)]" />
                  ) : (
                    <LogIn className="h-4 w-4 text-[var(--accent)]" />
                  )}
                </div>
                <div className="mt-1.5 text-[14.5px] font-semibold text-[var(--text)]">
                  {user ? `Signed in (${user.uiRole})` : "Sign In / Sign Up"}
                </div>
                <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                  {user
                    ? "Connected to live PostgreSQL & RBAC."
                    : "Authenticate with a demo SRE or Platform role."}
                </p>
              </Link>

              <Link
                href="/scenarios"
                className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 transition-colors hover:border-[var(--accent-border)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="micro-label">Step 2</span>
                  <FlaskConical className="h-4 w-4 text-[var(--accent)]" />
                </div>
                <div className="mt-1.5 text-[14.5px] font-semibold text-[var(--text)]">
                  Trigger Test Outage
                </div>
                <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                  Run Scenario A–R to ingest mesh metrics, logs &amp; Git diffs.
                </p>
              </Link>

              <Link
                href={incidents[0] ? `/incidents/${incidents[0].id}` : "/scenarios"}
                className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 transition-colors hover:border-[var(--accent-border)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="micro-label">Step 3</span>
                  <Bot className="h-4 w-4 text-[var(--accent)]" />
                </div>
                <div className="mt-1.5 text-[14.5px] font-semibold text-[var(--text)]">
                  Gemini AI Diagnosis
                </div>
                <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                  Bounded agent inspects signals &amp; cites verified evidence IDs.
                </p>
              </Link>

              <Link
                href={incidents[0] ? `/incidents/${incidents[0].id}` : "/scenarios"}
                className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 transition-colors hover:border-[var(--accent-border)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="micro-label">Step 4</span>
                  <ShieldCheck className="h-4 w-4 text-[var(--ok)]" />
                </div>
                <div className="mt-1.5 text-[14.5px] font-semibold text-[var(--text)]">
                  Approve, Verify &amp; Close
                </div>
                <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                  Review 8 safety guards, execute safely, verify recovery &amp; PIR.
                </p>
              </Link>
            </div>
          </section>

          {/* Section 1: Active Alerts & Incidents */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2 className="section-title">{t("overview.activeIncidents")}</h2>
              <span className="text-[13px] text-[var(--text-muted)] tabular-nums">
                {incidents.length} tracked ·{" "}
                {incidents.filter((i) => i.status !== "RESOLVED").length} open
              </span>
            </div>

            {incidents.length === 0 ? (
              <EmptyState
                title="No incidents recorded in PostgreSQL yet"
                description="Run a scenario (like Scenario A: Connection pool collapsed) to create a live incident and inspect Gemini AI's investigation."
                actionLabel="Go to Scenario Runner"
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
                <h2 className="section-title">Kolapata Pay Service Health</h2>
                <p className="mt-0.5 text-[13.5px] text-[var(--text-muted)]">
                  At-a-glance status across customer-facing Edge services and Internal background services.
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
                  ? "Hide Advanced SRE Metrics & Burn Ladder"
                  : "Show Advanced SRE Metrics & Burn Ladder"}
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
                      <span className="text-[var(--text-muted)]">Error Rate</span>
                      <span
                        className={cn(
                          "font-mono font-semibold tabular-nums",
                          isFailing ? "text-[var(--danger)]" : "text-[var(--text)]"
                        )}
                      >
                        {svc.userVisibleErrorRate !== null
                          ? `${svc.userVisibleErrorRate.toFixed(2)}%`
                          : `${svc.rawErrorRate.toFixed(1)}% (internal)`}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between text-[12.5px] text-[var(--text-muted)]">
                      <span>30d Budget Left</span>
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
        </>
      )}
    </div>
  );
}
