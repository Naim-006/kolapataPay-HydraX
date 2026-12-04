"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";

interface SloConfigResponse {
  exclusions: Array<{ id: string; enabled: boolean; description: string }>;
  burn_rate_ladder: Array<{ tier: number; long: string; short: string; factor: number; action: string }>;
}

export default function SettingsPolicyPage() {
  const [slo, setSlo] = useState<SloConfigResponse | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/slo`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSlo(d))
      .catch(() => setSlo(null));
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">Settings &amp; Policy</h1>
      {!slo ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-500">
          Connect backend API to inspect live SLO and exclusion policies from <code>/slo</code>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900 mb-2">Configured Exclusion Rules</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {slo.exclusions.map((ex) => (
                <div key={ex.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900">{ex.id}</div>
                    <div className="text-slate-500">{ex.description}</div>
                  </div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {ex.enabled ? "enabled" : "disabled"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900 mb-2">4-Tier Burn-Rate Ladder</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {slo.burn_rate_ladder.map((b) => (
                <div key={b.tier} className="py-2 flex items-center justify-between">
                  <span>Tier {b.tier}: {b.long} / {b.short}</span>
                  <span className="font-mono text-slate-700">{b.factor}x ({b.action})</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
