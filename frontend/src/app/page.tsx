"use client";

import { useEffect, useState } from "react";
import { fetchServices, formatBstTime, ServiceInfo } from "@/lib/api";
import { useConsoleContext } from "@/components/AppShell";

export default function OverviewPage() {
  const { role, readyz } = useConsoleContext();
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchServices().then((s) => {
      setServices(s);
      setLoading(false);
    });
  }, []);

  const edgeServices = services.filter((s) => s.edge_path);
  const internalServices = services.filter((s) => !s.edge_path);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Overview &amp; Live SLO Console
          </h1>
          <p className="text-sm text-slate-600">
            Active Role: <span className="font-medium text-slate-900">{role}</span> · Display Timezone: Bangladesh Standard Time (UTC+6)
          </p>
        </div>
        <div className="text-xs text-slate-500">
          {readyz ? `Instance ${readyz.instance_id} · ${formatBstTime(readyz.checked_at_bst)}` : "Checking backend readiness..."}
        </div>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900 mb-2">
          Kolapata Pay Edge Request Path (User-Visible SLI Boundary)
        </h2>
        <div className="text-xs font-mono bg-slate-50 border border-slate-200 rounded px-3 py-2 text-slate-800">
          gateway-edge → payments-api → &#123;ledger-service, kyc-service, fx-rates-service&#125;
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Internal-only services (<code>fx-rates-cache</code>, <code>settlement-service</code>, <code>notification-service</code>) are tracked separately and never auto-charged to user-facing error budget.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Edge-Path Services ({edgeServices.length})
          </h2>
          {loading ? (
            <div className="text-xs text-slate-500">Loading services from /services...</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {edgeServices.map((svc) => (
                <div key={svc.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-slate-900">{svc.id}</div>
                    <div className="text-slate-500">
                      Owner: {svc.owner} · Measured at: {svc.measured_at}
                    </div>
                  </div>
                  <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 border border-emerald-200">
                    SLO {(svc.objective * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Internal-Only Services ({internalServices.length})
          </h2>
          {loading ? (
            <div className="text-xs text-slate-500">Loading services from /services...</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {internalServices.map((svc) => (
                <div key={svc.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-slate-900">{svc.id}</div>
                    <div className="text-slate-500">Owner: {svc.owner} · Excluded from Edge SLI</div>
                  </div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700 border border-slate-200">
                    Internal {(svc.objective * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
