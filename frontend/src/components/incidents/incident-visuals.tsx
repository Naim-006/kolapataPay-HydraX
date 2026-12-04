"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, ArrowRight, Bot, FileSearch, ShieldCheck, Wrench } from "lucide-react";
import type { Incident } from "@/lib/schemas";

export function IncidentVisuals({ incident }: { incident: Incident }) {
  const metricCount = incident.evidence.filter((e) => e.signal === "metric").length;
  const logCount = incident.evidence.filter((e) => e.signal === "log").length;
  const traceCount = incident.evidence.filter((e) => e.signal === "trace").length;
  const changeCount = incident.evidence.filter((e) => e.signal === "change").length;

  const signalData = [
    { name: "Metrics", count: metricCount, color: "#86B97E" },
    { name: "Logs", count: logCount, color: "#D2AE66" },
    { name: "Traces", count: traceCount, color: "#7AA8D8" },
    { name: "Changes", count: changeCount, color: "#E08B82" },
  ];

  const userErrPct = Number((incident.userVisibleErrorRate ?? 0).toFixed(2));
  const internalErrPct = Number((incident.internalErrorRate ?? 0).toFixed(2));
  const budgetUsedPct = Number((incident.budgetConsumedPct ?? 0).toFixed(1));

  const impactData = [
    { name: "Customer Error %", value: userErrPct, color: "#E08B82" },
    { name: "Internal Retry %", value: internalErrPct, color: "#D2AE66" },
    { name: "Budget Used %", value: budgetUsedPct, color: "#86B97E" },
  ];

  const firstAction = incident.plan[0];
  const rootCauseText =
    incident.attribution.status === "declined"
    ? "AI could not confirm a single root cause from available signals. Human review is needed."
    : incident.attribution.narrative ||
      `${incident.attribution.objectName || incident.service} (${incident.attribution.field || "config"})`;

  return (
    <div className="space-y-4">
      {/* AI Investigation Report Card */}
      <div className="ops-card p-5 space-y-4 border-[var(--accent-border)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4.5 w-4.5 text-[var(--accent)]" />
            <h2 className="card-title">AI Investigation Report</h2>
          </div>
          <span className="text-[12px] font-mono text-[var(--text-muted)]">
            {incident.trajectory.length > 0
              ? `${incident.trajectory.length} AI steps recorded`
              : "Telemetry correlated"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-[13.5px]">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 micro-label text-[var(--accent)]">
              <Activity className="h-3.5 w-3.5" />
              What Happened
            </div>
            <p className="text-[var(--text)] leading-snug">{incident.severityReason}</p>
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 micro-label text-[var(--accent)]">
              <FileSearch className="h-3.5 w-3.5" />
              Signals Analyzed
            </div>
            <p className="text-[var(--text)] leading-snug">
              {metricCount} metrics, {logCount} logs, {traceCount} traces, and {changeCount} config/code changes inspected.
            </p>
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 micro-label text-[var(--accent)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Probable Root Cause
            </div>
            <p className="text-[var(--text)] leading-snug line-clamp-3">{rootCauseText}</p>
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 micro-label text-[var(--accent)]">
              <Wrench className="h-3.5 w-3.5" />
              Recommended Fix
            </div>
            <p className="text-[var(--text)] leading-snug">
              {firstAction
                ? `${firstAction.title} (${firstAction.approvalState})`
                : "No fix proposed yet — open Recommended Fix to create one."}
            </p>
          </div>
        </div>
      </div>

      {/* Live Charts Row: Signals Analyzed & Error Impact */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="ops-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14.5px] font-semibold text-[var(--text)]">
              Collected Signals (Metrics, Logs, Traces, Changes)
            </h3>
            <span className="text-[12px] font-mono text-[var(--text-muted)]">
              {incident.evidence.length} total items
            </span>
          </div>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={signalData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(190,225,185,0.12)" />
                <XAxis dataKey="name" stroke="#A3B5A6" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#A3B5A6" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#13281E",
                    border: "1px solid rgba(190,225,185,0.25)",
                    borderRadius: "8px",
                    color: "#E8F0E6",
                    fontSize: "12.5px",
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {signalData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="ops-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14.5px] font-semibold text-[var(--text)]">
              Error Impact &amp; Budget Usage (%)
            </h3>
            <span className="text-[12px] font-mono text-[var(--text-muted)]">
              SLO target: 99.9%
            </span>
          </div>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={impactData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(190,225,185,0.12)" />
                <XAxis dataKey="name" stroke="#A3B5A6" fontSize={11.5} />
                <YAxis stroke="#A3B5A6" fontSize={12} unit="%" />
                <Tooltip
                  formatter={(v) => [`${v}%`, "Rate"]}
                  contentStyle={{
                    backgroundColor: "#13281E",
                    border: "1px solid rgba(190,225,185,0.25)",
                    borderRadius: "8px",
                    color: "#E8F0E6",
                    fontSize: "12.5px",
                  }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {impactData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Trace Request Flow Strip */}
      <div className="ops-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <span className="micro-label">Trace Request Flow</span>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[12.5px]">
          <span className="ops-chip ops-chip-neutral">gateway-edge</span>
          <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span className="ops-chip ops-chip-neutral">payments-api</span>
          <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          {(incident.blastRadiusServices.length > 0
            ? incident.blastRadiusServices
            : [incident.service]
          ).map((svc) => (
            <span key={svc} className="ops-chip ops-chip-danger">
              {svc}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
