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
  const [instances, setInstances] = useState(PLATFORM_HEALTH_FIXTURE.apiInstances);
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
        const pgOk = Boolean((ph.postgresql as Record<string, unknown> | undefined)?.ok);
        const activeId = String(ph.instance_id || "api-1");
        setInstances((prev) =>
          prev.map((inst) =>
            inst.id === activeId || prev.length === 1
              ? { ...inst, status: pgOk ? "healthy" : "degraded" }
              : inst
          )
        );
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

      {/* API Instances & Worker */}
      <section className="space-y-3">
        <h2 className="section-title">{t("health.instancesTitle")}</h2>
        <div className="ops-table-wrap">
          <table className="ops-table min-w-[820px]">
            <thead>
              <tr>
                <th className="px-4 whitespace-nowrap">{t("health.col.component")}</th>
                <th className="px-4 whitespace-nowrap">{t("health.col.status")}</th>
                <th className="px-4 text-right whitespace-nowrap">{t("health.col.p95")}</th>
                <th className="px-4 text-right whitespace-nowrap">
                  {t("health.col.throughput")}
                </th>
                <th className="px-4 text-right whitespace-nowrap">
                  {t("health.col.sharedStore")}
                </th>
                <th className="px-4 text-right whitespace-nowrap">
                  {t("health.col.chaos")}
                </th>
              </tr>
            </thead>
            <tbody>
              {instances.map((inst) => (
                <tr key={inst.id}>
                  <td className="px-4 font-semibold text-[var(--text)] whitespace-nowrap">
                    {inst.id}
                  </td>
                  <td className="px-4 whitespace-nowrap">
                    <StatusBadge status={inst.status} />
                  </td>
                  <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                    {inst.status === "healthy" ? `${inst.latencyP95Ms}ms` : "—"}
                  </td>
                  <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                    {inst.status === "healthy"
                      ? `${inst.reqPerSec} req/s`
                      : "0 req/s (ejected by LB)"}
                  </td>
                  <td className="px-4 text-right text-[14px] text-[var(--text-muted)] whitespace-nowrap">
                    {inst.dbConnected ? "connected" : "disconnected"}
                  </td>
                  <td className="px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleInstance(inst.id)}
                      className="ops-btn h-9 min-h-[36px] px-3 text-[13px]"
                    >
                      {inst.status === "healthy" ? t("health.simKill") : t("health.restore")}
                    </button>
                  </td>
                </tr>
              ))}
              <tr>
                <td className="px-4 font-semibold text-[var(--text)] whitespace-nowrap">
                  {PLATFORM_HEALTH_FIXTURE.worker.id}
                </td>
                <td className="px-4 whitespace-nowrap">
                  <StatusBadge status={PLATFORM_HEALTH_FIXTURE.worker.status} />
                </td>
                <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                  age {PLATFORM_HEALTH_FIXTURE.worker.oldestItemAgeSec}s
                </td>
                <td className="px-4 text-right text-[14.5px] tabular-nums whitespace-nowrap">
                  queue depth: {PLATFORM_HEALTH_FIXTURE.worker.queueDepth}
                </td>
                <td className="px-4 text-right text-[14px] text-[var(--text-muted)] whitespace-nowrap">
                  outbox pending: {liveHealth ? String(liveHealth.outbox_pending ?? 0) : PLATFORM_HEALTH_FIXTURE.outbox.pending}
                </td>
                <td className="px-4 text-right text-[13.5px] text-[var(--text-muted)] whitespace-nowrap">
                  {t("health.asyncWorker")}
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
