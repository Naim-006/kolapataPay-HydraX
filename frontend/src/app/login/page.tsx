"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "@/components/shared/provenance-badge";

const DEMO_USERS = [
  {
    email: "sre@kolapatapay.demo",
    password: "ChaBagan!SRE2026",
    role: "SRE On-Call",
    label: "Amina Rahman · Full Incident & Agent Control",
  },
  {
    email: "platform@kolapatapay.demo",
    password: "ChaBagan!Plat2026",
    role: "Platform Engineer (Mesh/GitOps)",
    label: "Tariq Mahmud · SLO Config, Kill Switch & Approvals",
  },
  {
    email: "owner@kolapatapay.demo",
    password: "ChaBagan!Owner2026",
    role: "Service Owner",
    label: "Nadia Karim · Read-only + Pir / Review (403 on Writes)",
  },
  {
    email: "manager@kolapatapay.demo",
    password: "ChaBagan!Mgr2026",
    role: "Engineering Manager",
    label: "Faisal Chowdhury · Approvals, Closure & PIR",
  },
];

const SIGNUP_ROLES = [
  "Service Owner",
  "SRE On-Call",
  "Platform Engineer (Mesh/GitOps)",
  "Engineering Manager",
];

export default function AuthPage() {
  const router = useRouter();
  const { user, signIn, signUp, signOut } = useOps();
  const { t } = useI18n();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("sre@kolapatapay.demo");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("ChaBagan!SRE2026");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [selectedRole, setSelectedRole] = useState(SIGNUP_ROLES[0]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (mode === "signup") {
      if (password.length < 8) {
        setErrorMsg("Password must be at least 8 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Passwords do not match.");
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === "signin") {
        const logged = await signIn(email.trim(), password);
        setSuccessMsg(`Signed in as ${logged.display_name} (${logged.role}).`);
      } else {
        const created = await signUp({
          email: email.trim(),
          display_name: displayName.trim(),
          password,
          role: selectedRole,
        });
        setSuccessMsg(`Account created & signed in as ${created.display_name} (${created.role}).`);
      }
      router.push("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(`${err.code}: ${err.message}${err.detail ? ` — ${err.detail}` : ""}`);
      } else {
        setErrorMsg(
          "Cannot reach backend auth server at http://localhost:8000. Ensure FastAPI is running."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async (demo: (typeof DEMO_USERS)[number]) => {
    setMode("signin");
    setEmail(demo.email);
    setPassword(demo.password);
    setErrorMsg(null);
    setBusy(true);
    try {
      const logged = await signIn(demo.email, demo.password);
      setSuccessMsg(`Signed in as ${logged.display_name} (${logged.role}).`);
      router.push("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(`${err.code}: ${err.message}`);
      } else {
        setErrorMsg("Backend auth endpoint unreachable (ensure uvicorn on :8000 is running).");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-7 max-w-[1040px]">
      <div className="border-b border-[var(--border)] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{t("auth.title")}</h1>
            <ProvenanceBadge kind="implemented" />
          </div>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            {t("auth.subtitle")}
          </p>
        </div>

        {user && (
          <div className="ops-card py-2.5 px-4 flex items-center gap-3">
            <ShieldCheck className="h-4 w-4 text-[var(--ok)]" />
            <div className="text-[13.5px]">
              <span className="font-semibold text-[var(--text)]">{user.display_name}</span>{" "}
              <span className="text-[var(--text-muted)]">({user.role})</span>
            </div>
            <button type="button" onClick={() => signOut()} className="ops-btn h-8 px-3 text-[12.5px]">
              {t("shell.signOut")}
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="ops-glass rounded-[12px] border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-[14px] text-[var(--danger)]"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="ops-glass rounded-[12px] border-[var(--ok-border)] bg-[var(--ok-bg)] px-4 py-3 text-[14px] text-[var(--ok)]">
          {successMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Auth Form Card */}
        <form onSubmit={handleSubmit} className="ops-card space-y-5">
          <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
              }}
              className={cn("ops-btn flex-1", mode === "signin" && "ops-btn-primary")}
            >
              <LogIn className="h-4 w-4" />
              {t("auth.tabSignIn")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setEmail("");
                setPassword("");
                setErrorMsg(null);
              }}
              className={cn("ops-btn flex-1", mode === "signup" && "ops-btn-primary")}
            >
              <UserPlus className="h-4 w-4" />
              {t("auth.tabSignUp")}
            </button>
          </div>

          {mode === "signup" && (
            <label className="block space-y-1.5">
              <span className="micro-label">{t("auth.displayName")}</span>
              <input
                type="text"
                required
                minLength={2}
                placeholder="e.g. Rafiq Ahmed"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 h-10 text-[14px]"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="micro-label">{t("auth.email")}</span>
            <input
              type="email"
              required
              placeholder="sre@kolapatapay.demo"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 h-10 text-[14px] font-mono"
            />
          </label>

          {mode === "signup" && (
            <label className="block space-y-1.5">
              <span className="micro-label">{t("auth.role")}</span>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="w-full px-3 h-10 text-[14px]"
              >
                {SIGNUP_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="micro-label">{t("auth.password")}</span>
            <input
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              placeholder={mode === "signup" ? "Min 8 characters" : "Enter password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 h-10 text-[14px]"
            />
          </label>

          {mode === "signup" && (
            <label className="block space-y-1.5">
              <span className="micro-label">{t("auth.confirmPassword")}</span>
              <input
                type="password"
                required
                minLength={8}
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 h-10 text-[14px]"
              />
            </label>
          )}

          <button
            type="submit"
            disabled={busy}
            className="ops-btn ops-btn-primary w-full justify-center"
          >
            {busy
              ? "Authenticating..."
              : mode === "signin"
              ? t("auth.submitSignIn")
              : t("auth.submitSignUp")}
          </button>
        </form>

        {/* Quick RBAC Demo Accounts */}
        <div className="ops-card space-y-4">
          <h2 className="card-title border-b border-[var(--border)] pb-3">
            {t("auth.quickDemoTitle")}
          </h2>
          <p className="text-[13.5px] text-[var(--text-muted)]">
            {t("auth.quickDemoNote")}
          </p>

          <div className="space-y-2.5">
            {DEMO_USERS.map((demo) => (
              <div
                key={demo.email}
                className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[var(--text)]">
                    {demo.role}
                  </div>
                  <div className="text-[12.5px] font-mono text-[var(--text-muted)] truncate">
                    {demo.email}
                  </div>
                  <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                    {demo.label}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleQuickDemo(demo)}
                  className="ops-btn shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Use Account
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
