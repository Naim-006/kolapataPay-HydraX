"use client";

import { useEffect, useState } from "react";
import { API_BASE, formatBstTime } from "@/lib/api";

interface PlatformHealth {
  instance_id: string;
  postgresql: { ok: boolean; detail: string };
  outbox_pending: number;
  adapters: { telemetry: string; reasoning: string; remediation: string };
  degraded_mode: boolean;
  timestamp_bst: string;
}

export default function OperationsHealthPage() {
  const [health, setHealth] = useState<PlatformHealth | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setError(null);
      const res = await fetch(`${API_BASE}/platform/health`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHealth(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to reach /platform/health");
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-900">Platform Operations Health</h1>
        <button
          onClick={load}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Refresh Health
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          Platform API unreachable: {error}
        </div>
      )}

      {health && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">PostgreSQL 16</div>
            <div className={`mt-1 text-sm font-semibold ${health.postgresql.ok ? "text-emerald-700" : "text-rose-700"}`}>
              {health.postgresql.ok ? "Connected" : "Unavailable"}
            </div>
            <div className="mt-1 text-xs text-slate-500">{health.postgresql.detail}</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Transactional Outbox Pending</div>
            <div className="mt-1 text-sm font-semibold text-slate-900">{health.outbox_pending}</div>
            <div className="mt-1 text-xs text-slate-500">Instance: {health.instance_id}</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Active Adapters</div>
            <div className="mt-1 text-xs text-slate-800 space-y-0.5">
              <div>Telemetry: <code>{health.adapters.telemetry}</code></div>
              <div>Reasoning: <code>{health.adapters.reasoning}</code></div>
              <div>Remediation: <code>{health.adapters.remediation}</code></div>
            </div>
            <div className="mt-2 text-[11px] text-slate-400">{formatBstTime(health.timestamp_bst)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
