"use client";

import React, { useEffect, useState } from "react";
import { LEARNING_METRICS_FIXTURE } from "@/lib/mock-data";
import { useI18n } from "@/i18n";
import { useOps } from "@/lib/ops-context";
import { getCalibrationRequest, listCorrectionsRequest, listPirsRequest } from "@/lib/api-client";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function LearningPage() {
  const { user } = useOps();
  const [liveCal, setLiveCal] = useState<Record<string, unknown> | null>(null);
  const [liveCorrections, setLiveCorrections] = useState<typeof LEARNING_METRICS_FIXTURE.corrections | null>(null);
  const [livePirs, setLivePirs] = useState<typeof LEARNING_METRICS_FIXTURE.pirs | null>(null);
  const m = LEARNING_METRICS_FIXTURE;
  const { t } = useI18n();

  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      try {
        const [cal, corr, pirsRes] = await Promise.all([
          getCalibrationRequest(),
          listCorrectionsRequest(),
          listPirsRequest().catch(() => ({ pirs: [] })),
        ]);
        if (!active) return;
        setLiveCal(cal);
        if (Array.isArray(corr.corrections)) {
          setLiveCorrections(
            (corr.corrections as Record<string, unknown>[]).map((c) => ({
              id: String(c.id).slice(0, 8),
              incidentId: String(c.incident_id).slice(0, 8),
              operator: `${String(c.operator_name || "")} (${String(c.operator_role || "")})`,
              timestamp: String(c.created_at_bst || ""),
              original: JSON.stringify(c.original_claim || {}),
              corrected: JSON.stringify(c.corrected_claim || c.reason || {}),
              reusedIn: `reused ${String(c.reused_count ?? 0)} time(s)`,
            }))
          );
        }
        if (Array.isArray(pirsRes.pirs)) {
          setLivePirs(
            (pirsRes.pirs as Record<string, unknown>[]).map((p) => ({
              id: String(p.incident_key || String(p.incident_id || "").slice(0, 8)),
              incidentId: String(p.incident_id || ""),
              title: `${String(p.title || "")} (${String(p.service || "")})`,
              closedAt: String(p.generated_at_bst || ""),
              budgetConsumedPct: Number(p.budget_consumed_pct ?? 0),
              summary: String(p.summary || ""),
            }))
          );
        }
      } catch {
        // Fallback to fixture
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const precisionPct =
    liveCal?.attribution_precision != null
      ? Number((Number(liveCal.attribution_precision) * 100).toFixed(1))
      : m.attributionPrecisionPct;
  const abstentionPct =
    liveCal?.correct_abstention_rate != null
      ? Number((Number(liveCal.correct_abstention_rate) * 100).toFixed(1))
      : m.correctAbstentionRatePct;
  const evidencePct =
    liveCal?.evidence_path_validity != null
      ? Number((Number(liveCal.evidence_path_validity) * 100).toFixed(1))
      : m.evidencePathValidityPct;
  const totalEvaluated =
    liveCal?.total_attributions != null
      ? Number(liveCal.total_attributions)
      : m.totalEvaluatedIncidents;
  const correctionsList = liveCorrections ?? m.corrections;
  const pirsList = livePirs ?? m.pirs;

  return (
    <div className="space-y-7">
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("learning.title")}</h1>
            <ProvenanceBadge kind={liveCal ? "measured" : m.provenance} />
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {t("learning.subtitle")}
          </p>
        </div>
      </div>

      {/* Compact Calibration Table */}
      <div className="ops-table-wrap">
        <table className="ops-table min-w-[780px]">
          <thead>
            <tr>
              <th className="px-4 whitespace-nowrap">{t("learning.col.metric")}</th>
              <th className="px-4 text-right whitespace-nowrap">
                {t("learning.col.value")}
              </th>
              <th className="px-4 text-right whitespace-nowrap">
                {t("learning.col.sample")}
              </th>
              <th className="px-4 whitespace-nowrap">{t("learning.col.definition")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                {t("learning.metric.precision")}
              </td>
              <td className="px-4 text-right font-semibold tabular-nums whitespace-nowrap text-[var(--text)]">
                {precisionPct}%
              </td>
              <td className="px-4 text-right text-[14px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                {totalEvaluated} attributions
              </td>
              <td className="px-4 text-[14px] text-[var(--text-muted)]">
                <span
                  title={t("learning.metric.precisionDef")}
                  className="line-clamp-2"
                >
                  {t("learning.metric.precisionDef")}
                </span>
              </td>
            </tr>
            <tr>
              <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                {t("learning.metric.abstention")}
              </td>
              <td className="px-4 text-right font-semibold tabular-nums whitespace-nowrap text-[var(--ok)]">
                {abstentionPct}%
              </td>
              <td className="px-4 text-right text-[14px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                blind-spot cases
              </td>
              <td className="px-4 text-[14px] text-[var(--text-muted)]">
                <span
                  title={t("learning.metric.abstentionDef")}
                  className="line-clamp-2"
                >
                  {t("learning.metric.abstentionDef")}
                </span>
              </td>
            </tr>
            <tr>
              <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                {t("learning.metric.evidence")}
              </td>
              <td className="px-4 text-right font-semibold tabular-nums whitespace-nowrap text-[var(--text)]">
                {evidencePct}%
              </td>
              <td className="px-4 text-right text-[14px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                cited IDs
              </td>
              <td className="px-4 text-[14px] text-[var(--text-muted)]">
                <span
                  title={t("learning.metric.evidenceDef")}
                  className="line-clamp-2"
                >
                  {t("learning.metric.evidenceDef")}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Operator Corrections Reused */}
      <section className="space-y-3">
        <h2 className="section-title">{t("learning.correctionsTitle")}</h2>
        <div className="space-y-3">
          {correctionsList.length === 0 ? (
            <div className="ops-card text-[14px] text-[var(--text-muted)]">
              No operator corrections recorded in PostgreSQL yet. Use Correct / Decline on any incident attribution to record one.
            </div>
          ) : (
            correctionsList.map((c) => (
            <div key={c.id} className="ops-card space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[14.5px] font-semibold text-[var(--text)]">
                    {c.id}
                  </span>
                  <span className="font-mono text-[14.5px] text-[var(--accent)]">
                    {c.incidentId}
                  </span>
                  <span className="text-[13.5px] text-[var(--text-muted)]">
                    by {c.operator}
                  </span>
                </div>
                <BSTTime iso={c.timestamp} />
              </div>

              <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-3.5">
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-4 space-y-1.5">
                  <div className="micro-label">{t("learning.originalOutput")}</div>
                  <p className="text-[14.5px] text-[var(--text-muted)]">{c.original}</p>
                </div>
                <div className="rounded-[12px] border border-[var(--ok-border)] border-l-[3px] border-l-[var(--ok)] bg-[var(--ok-bg)] p-4 space-y-1.5">
                  <div className="micro-label text-[var(--ok)]">
                    {t("learning.operatorCorrection")}
                  </div>
                  <p className="text-[14.5px] text-[var(--text)]">{c.corrected}</p>
                </div>
              </div>

              <div className="text-[13px] text-[var(--text-muted)]">
                {t("learning.reusedIn")} {c.reusedIn}
              </div>
            </div>
          ))
          )}
        </div>
      </section>

      {/* Post-Incident Reviews */}
      <section className="space-y-3">
        <h2 className="section-title">{t("learning.pirsTitle")}</h2>
        <div className="space-y-3">
          {pirsList.length === 0 ? (
            <div className="ops-card text-[14px] text-[var(--text-muted)]">
              No Post-Incident Reviews persisted in PostgreSQL yet. Close any verified incident to auto-generate a PIR.
            </div>
          ) : (
            pirsList.map((p) => (
            <div
              key={p.id}
              className="ops-card flex flex-wrap items-start justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[14.5px] font-semibold text-[var(--text)]">
                    {p.id}
                  </span>
                  <span className="text-[15.5px] font-medium text-[var(--text)]">
                    {p.title}
                  </span>
                </div>
                <p className="text-[14px] text-[var(--text-muted)]">{p.summary}</p>
              </div>
              <div className="text-right text-[13px] text-[var(--text-muted)] space-y-1 shrink-0">
                <div className="tabular-nums">
                  {t("learning.budgetConsumed")} {p.budgetConsumedPct}%
                </div>
                <BSTTime iso={p.closedAt} />
              </div>
            </div>
          ))
          )}
        </div>
      </section>
    </div>
  );
}
