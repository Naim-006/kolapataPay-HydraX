"use client";

import React from "react";
import { LEARNING_METRICS_FIXTURE } from "@/lib/mock-data";
import { useI18n } from "@/i18n";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function LearningPage() {
  const m = LEARNING_METRICS_FIXTURE;
  const { t } = useI18n();

  return (
    <div className="space-y-7">
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("learning.title")}</h1>
            <ProvenanceBadge kind={m.provenance} />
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
                {m.attributionPrecisionPct}%
              </td>
              <td className="px-4 text-right text-[14px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                {m.totalEvaluatedIncidents} incidents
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
                {m.correctAbstentionRatePct}%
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
                {m.evidencePathValidityPct}%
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
          {m.corrections.map((c) => (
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
          ))}
        </div>
      </section>

      {/* Post-Incident Reviews */}
      <section className="space-y-3">
        <h2 className="section-title">{t("learning.pirsTitle")}</h2>
        <div className="space-y-3">
          {m.pirs.map((p) => (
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
          ))}
        </div>
      </section>
    </div>
  );
}
