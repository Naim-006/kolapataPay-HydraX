"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { createContext, useContext, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Cpu,
  LayoutDashboard,
  LogIn,
  PlayCircle,
  Settings,
  ShieldAlert,
} from "lucide-react";
import { fetchReadyz, ReadyzData, ROLES, RoleName } from "@/lib/api";

interface RoleContextValue {
  role: RoleName;
  setRole: (r: RoleName) => void;
  readyz: ReadyzData | null;
}

const RoleContext = createContext<RoleContextValue>({
  role: "SRE On-Call",
  setRole: () => {},
  readyz: null,
});

export function useConsoleContext() {
  return useContext(RoleContext);
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview & SLO", icon: LayoutDashboard },
  { href: "/scenarios", label: "Scenario Runner", icon: PlayCircle },
  { href: "/incidents", label: "Incidents", icon: ShieldAlert },
  { href: "/learning", label: "Learning & PIR", icon: BookOpen },
  { href: "/platform", label: "Platform Health", icon: Activity },
  { href: "/settings", label: "Settings & Policy", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [role, setRole] = useState<RoleName>("SRE On-Call");
  const [readyz, setReadyz] = useState<ReadyzData | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const data = await fetchReadyz();
      if (active) setReadyz(data);
    };
    load();
    const timer = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <RoleContext.Provider value={{ role, setRole, readyz }}>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-md bg-slate-900 text-white flex items-center justify-center">
                <Cpu className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight text-slate-900">
                  CHA-BAGAN OPS AI
                </div>
                <div className="text-xs text-slate-500">
                  Kolapata Pay · Service Mesh Incident Commander
                </div>
              </div>
            </div>

            <nav className="flex flex-wrap items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/dashboard"
                    ? pathname === "/" || pathname.startsWith("/dashboard")
                    : item.href === "/platform"
                      ? pathname.startsWith("/platform") || pathname.startsWith("/operations")
                      : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </Link>
              <label className="text-xs text-slate-500" htmlFor="role-select">
                Role
              </label>
              <select
                id="role-select"
                value={role}
                onChange={(e) => setRole(e.target.value as RoleName)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {readyz === null && (
            <div className="border-t border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-800 flex items-center justify-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5" />
              Backend API unreachable at {process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}. Start uvicorn or Docker core profile.
            </div>
          )}

          {readyz && readyz.degraded_mode && (
            <div className="border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900 flex items-center justify-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                Degraded Mode ({readyz.instance_id}): {readyz.degraded_reasons.join(" · ")}
              </span>
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
          {children}
        </main>
      </div>
    </RoleContext.Provider>
  );
}
