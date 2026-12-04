"use client";

import React from "react";
import { LEARNING_METRICS_FIXTURE } from "@/lib/mock-data";
import { BSTTime } from "@/components/shared/bst-time";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function LearningPage() {
  const m = LEARNING_METRICS_FIXTURE;

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight">
              Calibration &amp; Learning (R14)
            </h1>
            <ProvenanceBadge kind={m.provenance} />
          </div>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            Attribution precision, correct-abstention rate, evidence-path validity, operator
            corrections, and post-incident reviews.
          </p>
        </div>
      </div>

      {/* Compact Calibration Table (not 4 big KPI cards) */}
      <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              <th className="px-4 py-2 micro-label">Calibration Metric</th>
              <th className="px-4 py-2 micro-label text-right">Measured Value</th>
              <th className="px-4 py-2 micro-label text-right">Sample</th>
              <th className="px-4 py-2 micro-label">Definition</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
            <tr>
              <td className="px-4 py-2.5 font-medium">Attribution Precision</td>
              <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                {m.attributionPrecisionPct}%
              </td>
              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                {m.totalEvaluatedIncidents} incidents
              </td>
              <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                Proposed object/field/commit confirmed without operator override
              </td>
            </tr>
            <tr>
              <td className="px-4 py-2.5 font-medium">Correct-Abstention Rate</td>
              <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--status-ok-text)]">
                {m.correctAbstentionRatePct}%
              </td>
              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                blind-spot cases
              </td>
              <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                Declined to attribute (NEEDS_REVIEW) when evidence had gaps
              </td>
            </tr>
            <tr>
              <td className="px-4 py-2.5 font-medium">Evidence-Path Validity</td>
              <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                {m.evidencePathValidityPct}%
              </td>
              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                cited IDs
              </td>
              <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                Cited metric/log/trace/change IDs resolved in store (0 hallucinated IDs)
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Operator Corrections Reused */}
      <section className="space-y-2.5">
        <h2 className="text-[14px] font-semibold">
          Operator Corrections Reused in Later Decisions
        </h2>
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
          {m.corrections.map((c) => (
            <div key={c.id} className="p-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[12px] font-semibold">{c.id}</span>
                  <span className="font-mono text-[12px] text-[var(--accent)]">
                    {c.incidentId}
                  </span>
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    by {c.operator}
                  </span>
                </div>
                <BSTTime iso={c.timestamp} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px] pt-1">
                <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
                  <span className="micro-label">Original Agent Output: </span>
                  <span className="text-[var(--text-secondary)]">{c.original}</span>
                </div>
                <div className="rounded-[4px] border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] p-2">
                  <span className="micro-label">Operator Correction: </span>
                  <span className="text-[var(--text-primary)]">{c.corrected}</span>
                </div>
              </div>
              <div className="font-mono text-[11.5px] text-[var(--accent)]">
                Reused in: {c.reusedIn}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Post-Incident Reviews */}
      <section className="space-y-2.5">
        <h2 className="text-[14px] font-semibold">Generated Post-Incident Reviews (PIRs)</h2>
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
          {m.pirs.map((p) => (
            <div key={p.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[12px] font-semibold">{p.id}</span>
                  <span className="font-medium">{p.title}</span>
                </div>
                <p className="text-[12.5px] text-[var(--text-secondary)]">{p.summary}</p>
              </div>
              <div className="text-right font-mono text-[12px]">
                <div>Budget consumed: {p.budgetConsumedPct}%</div>
                <BSTTime iso={p.closedAt} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
