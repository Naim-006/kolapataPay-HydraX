"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { API_BASE, ROLES } from "@/lib/api";

const DEMO_ACCOUNTS = [
  { role: ROLES[0], email: "sre@kolapatapay.demo" },
  { role: ROLES[1], email: "platform@kolapatapay.demo" },
  { role: ROLES[2], email: "owner@kolapatapay.demo" },
  { role: ROLES[3], email: "manager@kolapatapay.demo" },
];

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatusMessage("Authenticated successfully.");
      } else {
        setStatusMessage(
          `${data.error ?? `HTTP ${res.status}`}: ${data.message ?? "Authentication request failed."}`
        );
      }
    } catch {
      setStatusMessage("Backend API unreachable. Start FastAPI at NEXT_PUBLIC_API_URL.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-6 py-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-md bg-slate-900 text-white flex items-center justify-center">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Operator Sign In</h1>
            <p className="text-xs text-slate-500">
              Backend RBAC via HttpOnly JWT + Refresh Token Rotation
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="email">
              Operator Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sre@kolapatapay.demo"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        {statusMessage && (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            {statusMessage}
          </div>
        )}
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
          Seeded Demo Role Identities (Milestone 2 Auth)
        </h2>
        <div className="divide-y divide-slate-100 text-xs">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.email}
              type="button"
              onClick={() => setEmail(acc.email)}
              className="w-full py-1.5 flex items-center justify-between text-left hover:bg-slate-50 px-1 rounded"
            >
              <span className="font-medium text-slate-800">{acc.role}</span>
              <span className="font-mono text-slate-500">{acc.email}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
