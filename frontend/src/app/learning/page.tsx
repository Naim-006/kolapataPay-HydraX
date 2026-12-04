"use client";

import React from "react";
import { LEARNING_METRICS_FIXTURE } from "@/lib/mock-data";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function LearningPage() {
  const m = LEARNING_METRICS_FIXTURE;

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">Calibration &amp; Learning (R14)</h1>
            <ProvenanceBadge kind={m.provenance} />
          </div>
          <p className="mt-1 text-[14px] text-[var(--text-muted)]">
            Attribution precision, correct-abstention rate, evidence-path validity, operator
            corrections, and post-incident reviews.
          </p>
        </div>
      </div>

      {/* Compact Calibration Table */}
      <div className="ops-table-wrap">
        <table className="ops-table min-w-[740px]">
          <thead>
            <tr>
              <th className="px-4 whitespace-nowrap">Calibration Metric</th>
              <th className="px-4 text-right whitespace-nowrap">Measured Value</th>
              <th className="px-4 text-right whitespace-nowrap">Sample</th>
              <th className="px-4 whitespace-nowrap">Definition</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                Attribution Precision
              </td>
              <td className="px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[var(--text)]">
                {m.attributionPrecisionPct}%
              </td>
              <td className="px-4 text-right font-mono text-[13px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                {m.totalEvaluatedIncidents} incidents
              </td>
              <td className="px-4 text-[13px] text-[var(--text-muted)]">
                <span
                  title="Proposed object/field/commit confirmed without operator override"
                  className="line-clamp-2"
                >
                  Proposed object/field/commit confirmed without operator override
                </span>
              </td>
            </tr>
            <tr>
              <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                Correct-Abstention Rate
              </td>
              <td className="px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[var(--ok)]">
                {m.correctAbstentionRatePct}%
              </td>
              <td className="px-4 text-right font-mono text-[13px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                blind-spot cases
              </td>
              <td className="px-4 text-[13px] text-[var(--text-muted)]">
                <span
                  title="Declined to attribute (NEEDS_REVIEW) when evidence had gaps"
                  className="line-clamp-2"
                >
                  Declined to attribute (NEEDS_REVIEW) when evidence had gaps
                </span>
              </td>
            </tr>
            <tr>
              <td className="px-4 font-medium text-[var(--text)] whitespace-nowrap">
                Evidence-Path Validity
              </td>
              <td className="px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[var(--text)]">
                {m.evidencePathValidityPct}%
              </td>
              <td className="px-4 text-right font-mono text-[13px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                cited IDs
              </td>
              <td className="px-4 text-[13px] text-[var(--text-muted)]">
                <span
                  title="Cited metric/log/trace/change IDs resolved in store (0 hallucinated IDs)"
                  className="line-clamp-2"
                >
                  Cited metric/log/trace/change IDs resolved in store (0 hallucinated IDs)
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Operator Corrections Reused */}
      <section className="space-y-3">
        <h2 className="section-title">
          Operator Corrections Reused in Later Decisions
        </h2>
        <div className="space-y-3">
          {m.corrections.map((c) => (
            <div key={c.id} className="ops-card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[13px] font-semibold text-[var(--text)]">
                    {c.id}
                  </span>
                  <span className="font-mono text-[13px] text-[var(--accent)]">
                    {c.incidentId}
                  </span>
                  <span className="text-[12.5px] text-[var(--text-muted)]">
                    by {c.operator}
                  </span>
                </div>
                <BSTTime iso={c.timestamp} />
              </div>

              <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-3">
                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Original Agent Output
                  </div>
                  <p className="text-[13.5px] text-[var(--text-muted)]">{c.original}</p>
                </div>
                <div className="rounded-[8px] border border-[var(--ok-border)] border-l-[3px] border-l-[var(--ok)] bg-[var(--ok-bg)] p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ok)]">
                    Operator Correction
                  </div>
                  <p className="text-[13.5px] text-[var(--text)]">{c.corrected}</p>
                </div>
              </div>

              <div className="font-mono text-[12px] text-[var(--text-muted)]">
                Reused in: {c.reusedIn}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Post-Incident Reviews */}
      <section className="space-y-3">
        <h2 className="section-title">Generated Post-Incident Reviews (PIRs)</h2>
        <div className="space-y-3">
          {m.pirs.map((p) => (
            <div
              key={p.id}
              className="ops-card flex flex-wrap items-start justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[13px] font-semibold text-[var(--text)]">
                    {p.id}
                  </span>
                  <span className="text-[14px] font-medium text-[var(--text)]">
                    {p.title}
                  </span>
                </div>
                <p className="text-[13px] text-[var(--text-muted)]">{p.summary}</p>
              </div>
              <div className="text-right font-mono text-[12px] text-[var(--text-muted)] space-y-1 shrink-0">
                <div className="tabular-nums">Budget consumed: {p.budgetConsumedPct}%</div>
                <BSTTime iso={p.closedAt} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
