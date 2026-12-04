"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import { useI18n } from "@/i18n";
import {
  ApiError,
  getGoogleOAuthLoginUrl,
  getGoogleOAuthStatusRequest,
} from "@/lib/api-client";
import { cn } from "@/lib/utils";

const ROLE_OPTIONS = [
  {
    value: "SRE On-Call",
    summary: "Run scenarios, Gemini AI investigations, approve standard fixes & verify/close incidents",
  },
  {
    value: "Platform Engineer (Mesh/GitOps)",
    summary: "Configure SLOs, manage L0–L3 autonomy & agent budgets, approve GitOps rollbacks",
  },
  {
    value: "Service Owner",
    summary: "Read incidents, confirm/correct attribution & generate PIRs (writes return HTTP 403)",
  },
  {
    value: "Engineering Manager",
    summary: "Executive approvals/overrides, autonomy management, closure & PIR review",
  },
];

const DEMO_USERS = [
  {
    email: "sre@kolapatapay.demo",
    password: "ChaBagan!SRE2026",
    role: "SRE On-Call",
    label: "Amina Rahman · Full Incident & Gemini AI Control",
  },
  {
    email: "platform@kolapatapay.demo",
    password: "ChaBagan!Plat2026",
    role: "Platform Engineer (Mesh/GitOps)",
    label: "Tariq Mahmud · SLO Config, Policy Budgets & GitOps",
  },
  {
    email: "owner@kolapatapay.demo",
    password: "ChaBagan!Owner2026",
    role: "Service Owner",
    label: "Nadia Karim · Read-only + Attribution Review (403 on Writes)",
  },
  {
    email: "manager@kolapatapay.demo",
    password: "ChaBagan!Mgr2026",
    role: "Engineering Manager",
    label: "Faisal Chowdhury · Approvals, Policy & Incident Closure",
  },
];

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function AuthPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, signIn, signUp, adoptCookieSession, signOut } = useOps();
  const { t } = useI18n();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("sre@kolapatapay.demo");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("ChaBagan!SRE2026");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRole, setSelectedRole] = useState(ROLE_OPTIONS[0].value);
  const [googleStatus, setGoogleStatus] = useState<{
    configured: boolean;
    redirect_uri: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getGoogleOAuthStatusRequest()
      .then((st) => {
        if (active) setGoogleStatus(st);
      })
      .catch(() => {});

    const oauthResult = searchParams.get("oauth");
    const oauthErr = searchParams.get("oauth_error");
    if (oauthResult === "success") {
      adoptCookieSession()
        .then((me) => {
          if (!active) return;
          setSuccessMsg(`Signed in with Google as ${me.display_name} (${me.role}).`);
          router.push("/");
        })
        .catch(() => {
          if (active) setErrorMsg("Google OAuth succeeded, but session verification failed.");
        });
    } else if (oauthErr) {
      setErrorMsg(`Google OAuth error: ${oauthErr}`);
    }

    return () => {
      active = false;
    };
  }, [adoptCookieSession, router, searchParams]);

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
      const signedIn =
        mode === "signin"
          ? await signIn(email, password)
          : await signUp({
              email,
              display_name: displayName,
              password,
              role: selectedRole,
            });
      setSuccessMsg(`Authenticated as ${signedIn.display_name} (${signedIn.role}).`);
      router.push("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(`${err.code}: ${err.message}`);
      } else {
        setErrorMsg("Authentication failed. Confirm backend API is running on port 8000.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async (demo: (typeof DEMO_USERS)[number]) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const signedIn = await signIn(demo.email, demo.password);
      setSuccessMsg(`Authenticated as ${signedIn.display_name} (${signedIn.role}).`);
      router.push("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(`${err.code}: ${err.message}`);
      } else {
        setErrorMsg("Demo login failed. Confirm PostgreSQL and backend API are running.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleContinue = () => {
    setErrorMsg(null);
    if (!googleStatus?.configured) {
      setErrorMsg(
        `GOOGLE_OAUTH_NOT_CONFIGURED: Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env (redirect URI: ${
          googleStatus?.redirect_uri ?? "http://localhost:8000/auth/google/callback"
        }) and restart the backend.`
      );
      return;
    }
    window.location.href = getGoogleOAuthLoginUrl(selectedRole);
  };

  const activeRoleDesc =
    ROLE_OPTIONS.find((r) => r.value === selectedRole)?.summary ?? "";

  return (
    <div className="min-h-screen flex flex-col">
      {/* Standalone Top Header (No Sidebar) */}
      <header className="border-b border-[var(--border)] bg-[var(--underlayer)] backdrop-blur-xl">
        <div className="max-w-[1160px] mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="h-9 w-9 rounded-[10px] bg-[var(--accent)] flex items-center justify-center shrink-0">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-[var(--text)] leading-none">
                CHA-BAGAN OPS AI
              </div>
              <div className="text-[11.5px] font-mono text-[var(--text-muted)] mt-0.5">
                Kolapata Pay · Access Portal
              </div>
            </div>
          </Link>

          <Link href="/" className="ops-btn h-9 px-3.5 text-[13px]">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Overview
          </Link>
        </div>
      </header>

      {/* Main Split-Pane Auth Layout */}
      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="max-w-[1100px] w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Context, Security Guarantees & 1-Click RBAC Demo Roles */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3 py-1 text-[12px] font-mono text-[var(--accent)]">
                <Lock className="h-3.5 w-3.5" />
                PostgreSQL RBAC · HttpOnly JWT + Google OAuth2
              </div>
              <h1 className="text-[28px] font-bold tracking-tight text-[var(--text)] leading-tight">
                {mode === "signin"
                  ? "Sign in to Command Center"
                  : "Create your Operator Account"}
              </h1>
              <p className="text-[14px] leading-relaxed text-[var(--text-muted)]">
                Access the Kolapata Pay incident mesh with role-enforced permissions across
                Gemini AI investigations, GitOps remediation approvals, and post-incident reviews.
              </p>
            </div>

            {user && (
              <div className="ops-card p-4 border-[var(--accent-border)] bg-[var(--accent-bg)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldCheck className="h-5 w-5 text-[var(--accent)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[var(--text)] truncate">
                      {user.display_name}
                    </div>
                    <div className="text-[12px] font-mono text-[var(--text-muted)] truncate">
                      {user.uiRole} · Active session
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="ops-btn h-8 px-3 text-[12px] shrink-0"
                >
                  Sign Out
                </button>
              </div>
            )}

            {/* Quick RBAC Demo Accounts */}
            <div className="ops-card p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
                <h2 className="text-[14px] font-semibold text-[var(--text)]">
                  {t("auth.quickDemoTitle")}
                </h2>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  1-Click Sign In
                </span>
              </div>
              <p className="text-[12.5px] text-[var(--text-muted)]">
                {t("auth.quickDemoNote")}
              </p>

              <div className="space-y-2">
                {DEMO_USERS.map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    disabled={busy}
                    onClick={() => handleQuickDemo(demo)}
                    className="w-full text-left rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-bg)] transition-colors p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[var(--text)]">
                        {demo.role}
                      </div>
                      <div className="text-[12px] font-mono text-[var(--text-muted)] truncate">
                        {demo.email}
                      </div>
                    </div>
                    <span className="ops-chip ops-chip-neutral text-[11.5px] shrink-0">
                      Sign In →
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Primary Unified Auth Card */}
          <div className="lg:col-span-7">
            <div className="ops-card p-6 sm:p-7 space-y-5 border-[var(--border-strong)]">
              {/* Segmented Sign In / Create Account Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[12px] border border-[var(--border)] bg-[var(--glass)]">
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={cn(
                    "h-10 rounded-[9px] text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-colors",
                    mode === "signin"
                      ? "bg-[var(--accent)] text-white shadow-sm"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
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
                    setConfirmPassword("");
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={cn(
                    "h-10 rounded-[9px] text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-colors",
                    mode === "signup"
                      ? "bg-[var(--accent)] text-white shadow-sm"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
                >
                  <UserPlus className="h-4 w-4" />
                  {t("auth.tabSignUp")}
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-[10px] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-[13.5px] text-[var(--danger)]">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="rounded-[10px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-4 py-3 text-[13.5px] text-[var(--ok)]">
                  {successMsg}
                </div>
              )}

              {/* Google OAuth CTA */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleGoogleContinue}
                  className="ops-btn w-full justify-center h-11 font-medium text-[14px]"
                >
                  <GoogleIcon />
                  <span>Continue with Google</span>
                 
                </button>
                <p className="text-[12px] text-[var(--text-muted)] text-center">
                  {googleStatus?.configured
                    ? `Assigns "${selectedRole}" on first Google sign-in.`
                    : "Custom Google OAuth2 supported via GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in .env."}
                </p>
              </div>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-[var(--border)]" />
                <span className="mx-3 text-[11.5px] uppercase tracking-wider text-[var(--text-muted)]">
                  or continue with email
                </span>
                <div className="flex-grow border-t border-[var(--border)]" />
              </div>

              {/* Manual Email / Password / Role Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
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
                    placeholder="operator@kolapatapay.demo"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 h-10 text-[14px] font-mono"
                  />
                </label>

                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <label className="block space-y-1.5">
                      <span className="micro-label">{t("auth.role")}</span>
                      <select
                        value={selectedRole}
                        onChange={(e) => setSelectedRole(e.target.value)}
                        className="w-full px-3 h-10 text-[14px]"
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.value}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="text-[12px] text-[var(--text-muted)]">{activeRoleDesc}</p>
                  </div>
                )}

                <label className="block space-y-1.5">
                  <span className="micro-label">{t("auth.password")}</span>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={mode === "signup" ? 8 : 1}
                      placeholder={mode === "signup" ? "Min 8 characters" : "Enter password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-3.5 pr-10 h-10 text-[14px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                {mode === "signup" && (
                  <label className="block space-y-1.5">
                    <span className="micro-label">{t("auth.confirmPassword")}</span>
                    <input
                      type={showPassword ? "text" : "password"}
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
                  className="ops-btn ops-btn-primary w-full justify-center h-11 text-[14.5px] font-semibold"
                >
                  {busy
                    ? "Authenticating..."
                    : mode === "signin"
                    ? t("auth.submitSignIn")
                    : t("auth.submitSignUp")}
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-6 text-[14px] text-[var(--text-muted)]">
          Loading authentication...
        </div>
      }
    >
      <AuthPageInner />
    </Suspense>
  );
}
