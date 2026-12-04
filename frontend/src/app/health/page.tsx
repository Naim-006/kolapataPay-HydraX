"use client";

import React, { useState } from "react";
import { PLATFORM_HEALTH_FIXTURE } from "@/lib/mock-data";
import { StatusBadge } from "@/components/shared/status-badge";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function PlatformHealthPage() {
  const [instances, setInstances] = useState(PLATFORM_HEALTH_FIXTURE.apiInstances);

  const toggleInstance = (id: string) => {
    setInstances((prev) =>
      prev.map((inst) =>
        inst.id === id
          ? { ...inst, status: inst.status === "healthy" ? "degraded" : "healthy" }
          : inst
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight">
              Platform Health &amp; Meta-Observability (R13, R17)
            </h1>
            <ProvenanceBadge kind={PLATFORM_HEALTH_FIXTURE.provenance} />
          </div>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            Load-balanced API instances, separate worker, transactional outbox, outbound
            circuit breakers, and 14B self-alerts.
          </p>
        </div>
      </div>

      {/* API Instances & Worker */}
      <section className="space-y-2.5">
        <h2 className="text-[14px] font-semibold">
          Load-Balanced API Instances &amp; Worker (R17)
        </h2>
        <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                <th className="px-3 py-2 micro-label">Component</th>
                <th className="px-3 py-2 micro-label">Status</th>
                <th className="px-3 py-2 micro-label text-right">p95 Latency</th>
                <th className="px-3 py-2 micro-label text-right">Throughput / Queue</th>
                <th className="px-3 py-2 micro-label text-right">Shared Store</th>
                <th className="px-3 py-2 micro-label text-right">Chaos Test</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
              {instances.map((inst) => (
                <tr key={inst.id}>
                  <td className="px-3 py-2.5 font-mono font-medium">{inst.id}</td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={inst.status} />
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {inst.status === "healthy" ? `${inst.latencyP95Ms}ms` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {inst.status === "healthy" ? `${inst.reqPerSec} req/s` : "0 req/s (ejected by LB)"}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[12px]">
                    {inst.dbConnected ? "connected" : "disconnected"}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleInstance(inst.id)}
                      className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11.5px] font-medium hover:bg-[var(--border-hairline)]"
                    >
                      {inst.status === "healthy" ? "Simulate Kill" : "Restore"}
                    </button>
                  </td>
                </tr>
              ))}
              <tr>
                <td className="px-3 py-2.5 font-mono font-medium">
                  {PLATFORM_HEALTH_FIXTURE.worker.id}
                </td>
                <td className="px-3 py-2.5">
                  <StatusBadge status={PLATFORM_HEALTH_FIXTURE.worker.status} />
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                  age {PLATFORM_HEALTH_FIXTURE.worker.oldestItemAgeSec}s
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                  queue depth: {PLATFORM_HEALTH_FIXTURE.worker.queueDepth}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-[12px]">
                  outbox pending: {PLATFORM_HEALTH_FIXTURE.outbox.pending}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-[11.5px] text-[var(--text-muted)]">
                  async worker
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Circuit Breakers & 14B Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="space-y-2.5">
          <h2 className="text-[14px] font-semibold">Outbound Adapter Circuit Breakers</h2>
          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
            {PLATFORM_HEALTH_FIXTURE.breakers.map((b) => (
              <div key={b.adapter} className="px-4 py-2.5 flex items-center justify-between text-[13px]">
                <span className="font-mono">{b.adapter}</span>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                    failures: {b.failures}
                  </span>
                  <StatusBadge status={b.state} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-[14px] font-semibold">Platform 14B Alerts (R13)</h2>
          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
            {PLATFORM_HEALTH_FIXTURE.alerts14B.map((a) => (
              <div key={a.id} className="px-4 py-2.5 flex items-center justify-between text-[13px]">
                <div>
                  <div className="font-medium">{a.name}</div>
                  <div className="font-mono text-[11.5px] text-[var(--text-secondary)]">
                    {a.condition}
                  </div>
                </div>
                <StatusBadge status={a.state} />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
