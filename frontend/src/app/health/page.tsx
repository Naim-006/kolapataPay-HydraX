"use client";

import React, { useEffect, useState } from "react";
import { PLATFORM_HEALTH_FIXTURE } from "@/lib/mock-data";
import { useI18n } from "@/i18n";
import { useOps } from "@/lib/ops-context";
import {
  getPlatformAlertsRequest,
  getPlatformHealthRequest,
  getReadyzRequest,
} from "@/lib/api-client";
import { StatusBadge } from "@/components/shared/status-badge";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

export default function PlatformHealthPage() {
  const { user } = useOps();
  const [liveHealth, setLiveHealth] = useState<Record<string, unknown> | null>(null);
  const [liveReady, setLiveReady] = useState<Record<string, unknown> | null>(null);
  const [liveAlerts, setLiveAlerts] = useState<
    { id: string; name: string; condition: string; state: string }[]
  >(PLATFORM_HEALTH_FIXTURE.alerts14B);
  const { t } = useI18n();

  useEffect(() => {
    let active = true;
    const syncHealth = async () => {
      try {
        const [ph, rz] = await Promise.all([
          getPlatformHealthRequest(),
          getReadyzRequest().catch(() => null),
        ]);
        if (!active) return;
        setLiveHealth(ph);
        if (rz) setLiveReady(rz);
        if (user) {
          const al = await getPlatformAlertsRequest().catch(() => null);
          if (active && al && Array.isArray(al.alerts)) {
            setLiveAlerts(
              (al.alerts as Record<string, unknown>[]).map((a) => ({
                id: String(a.alert_id || a.title),
                name: String(a.title || a.alert_id),
                condition: String(a.detail || ""),
                state: a.firing ? ("firing" as const) : ("ok" as const),
              }))
            );
          }
        }
      } catch {
        // Keep last known state if backend temporarily unreachable
      }
    };
    void syncHealth();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncHealth();
      }
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user]);

  return (
    <div className="space-y-7">
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("health.title")}</h1>
            <ProvenanceBadge kind={liveHealth ? "measured" : PLATFORM_HEALTH_FIXTURE.provenance} />
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {liveHealth
              ? `Live backend ${String(liveHealth.instance_id || "api-local")} (${String(
                  liveReady?.status || "ok"
                )}) · PostgreSQL=${
                  (liveHealth.postgresql as Record<string, unknown> | undefined)?.ok
                    ? "connected"
                    : "error"
                } · reasoning=${String(
                  (liveHealth.adapters as Record<string, unknown> | undefined)?.reasoning || "llm"
                )} · outbox_pending=${String(liveHealth.outbox_pending ?? 0)}`
              : t("health.subtitle")}
          </p>
        </div>
      </div>

      {/* Live API & PostgreSQL Components (No Fake Toggle) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Live Backend &amp; Worker Status</h2>
          <span className="text-[12px] font-mono text-[var(--text-muted)]">
            Auto-refreshes every 5s
          </span>
        </div>
        <div className="ops-table-wrap">
          <table className="ops-table min-w-[760px]">
            <thead>
              <tr>
                <th className="px-4 whitespace-nowrap">Component</th>
                <th className="px-4 whitespace-nowrap">Status</th>
                <th className="px-4 whitespace-nowrap">Adapter / Detail</th>
                <th className="px-4 text-right whitespace-nowrap">Database / Queue</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-4 font-semibold text-[var(--text)] whitespace-nowrap">
                  {liveHealth ? String(liveHealth.instance_id || "api-local") : "FastAPI Control Plane"}
                </td>
                <td className="px-4 whitespace-nowrap">
                  <StatusBadge status={liveReady?.status === "ready" ? "healthy" : "degraded"} />
                </td>
                <td className="px-4 text-[13.5px] font-mono text-[var(--text-muted)] whitespace-nowrap">
                  reasoning={String((liveHealth?.adapters as Record<string, unknown> | undefined)?.reasoning ?? "—")} · telemetry={String((liveHealth?.adapters as Record<string, unknown> | undefined)?.telemetry ?? "—")}
                </td>
                <td className="px-4 text-right text-[13.5px] text-[var(--text-muted)] whitespace-nowrap">
                  {(liveHealth?.postgresql as Record<string, unknown> | undefined)?.ok
                    ? "PostgreSQL connected"
                    : "Checking PostgreSQL..."}
                </td>
              </tr>
              <tr>
                <td className="px-4 font-semibold text-[var(--text)] whitespace-nowrap">
                  outbox-worker
                </td>
                <td className="px-4 whitespace-nowrap">
                  <StatusBadge status={liveHealth ? "healthy" : "degraded"} />
                </td>
                <td className="px-4 text-[13.5px] text-[var(--text-muted)] whitespace-nowrap">
                  PostgreSQL SKIP LOCKED dispatcher
                </td>
                <td className="px-4 text-right text-[13.5px] font-mono text-[var(--text-muted)] whitespace-nowrap">
                  outbox pending: {liveHealth ? String(liveHealth.outbox_pending ?? 0) : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Circuit Breakers & 14B Alerts (stack under 1000px) */}
      <div className="grid grid-cols-1 min-[1000px]:grid-cols-2 gap-5">
        <section className="space-y-3">
          <h2 className="section-title">{t("health.breakersTitle")}</h2>
          <div className="ops-glass rounded-[16px] divide-y divide-[var(--border)] overflow-hidden">
            {PLATFORM_HEALTH_FIXTURE.breakers.map((b) => (
              <div
                key={b.adapter}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <span className="font-mono text-[14.5px] text-[var(--text)]">
                  {b.adapter}
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[13px] text-[var(--text-muted)] tabular-nums">
                    failures: {b.failures}
                  </span>
                  <StatusBadge status={b.state} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="section-title">{t("health.alertsTitle")}</h2>
          <div className="ops-glass rounded-[16px] divide-y divide-[var(--border)] overflow-hidden">
            {liveAlerts.map((a) => (
              <div
                key={a.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[var(--text)]">
                    {a.name}
                  </div>
                  <div className="font-mono text-[13px] text-[var(--text-muted)] mt-0.5">
                    {a.condition}
                  </div>
                </div>
                <StatusBadge status={a.state} className="shrink-0" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
