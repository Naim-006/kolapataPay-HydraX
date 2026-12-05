"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ChevronDown,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";
import { useOps } from "@/lib/ops-context";
import {
  ApiError,
  getGoogleOAuthLoginUrl,
  getGoogleOAuthStatusRequest,
  resendVerificationRequest,
} from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { BrandLeafLogo } from "@/components/landing/BrandLeafLogo";
import { LeafField } from "@/components/landing/LeafField";
import { GlassOverlay } from "@/components/landing/GlassOverlay";
import { HeroHeadline } from "@/components/landing/HeroHeadline";
import { useReducedMotion, useSharedPointerRef } from "@/components/landing/use-landing-env";

const ROLE_OPTIONS = [
  {
    value: "SRE On-Call",
    plainLabel: "On-call engineer",
    summary: "Starts test problems, runs the AI investigator, approves routine fixes, and closes incidents.",
  },
  {
    value: "Platform Engineer (Mesh/GitOps)",
    plainLabel: "Platform engineer",
    summary: "Sets reliability goals, decides how much the system can do on its own, and approves rollbacks.",
  },
  {
    value: "Service Owner",
    plainLabel: "Service owner",
    summary: "Reviews incidents for their service, confirms or corrects the cause, and writes reports. Cannot make changes.",
  },
  {
    value: "Engineering Manager",
    plainLabel: "Engineering manager",
    summary: "Gives final approvals, manages automation level, and reviews closed incidents.",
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

function toFriendlyAuthError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    console.error(`[Auth ${err.code}]`, err.message, err.detail);
    const code = err.code.toUpperCase();
    if (code.includes("INVALID_CREDENTIALS") || code.includes("UNAUTHORIZED") || code.includes("401")) {
      return "That email or password doesn't look right. Please try again.";
    }
    if (code.includes("EMAIL_ALREADY_REGISTERED") || code.includes("EMAIL_EXISTS") || code.includes("CONFLICT")) {
      return "An account with this email already exists. Try signing in instead.";
    }
    if (code.includes("EMAIL_DELIVERY_NOT_CONFIGURED")) {
      return "Email verification is not configured on the server yet. Set SMTP_PASSWORD in .env and restart FastAPI.";
    }
    if (code.includes("EMAIL_SEND_FAILED")) {
      return `Could not send verification email via SMTP: ${err.detail || err.message}`;
    }
    if (code.includes("EMAIL_NOT_VERIFIED")) {
      return "Please verify your email address with the 6-digit code sent to your inbox before signing in.";
    }
    if (code.includes("INVALID_VERIFICATION_CODE")) {
      return "That 6-digit verification code is incorrect. Please check your inbox and try again.";
    }
    if (code.includes("ROLE_NOT_ASSIGNED")) {
      return err.message || "Your account does not have that role assigned.";
    }
    if (code.includes("INVALID_ROLE")) {
      return err.message || "Please select a valid team role.";
    }
    if (code.includes("VALIDATION")) {
      return err.message || "Please check your details and try again.";
    }
    return err.message || "Authentication failed. Please check your details and try again.";
  }
  console.error("[Auth error]", err);
  return fallback;
}

function AuthPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, signIn, signUp, verifyEmail, adoptCookieSession, signOut } = useOps();

  const reducedMotion = useReducedMotion();
  const pointerRef = useSharedPointerRef(reducedMotion);

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRole, setSelectedRole] = useState(ROLE_OPTIONS[0].value);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([ROLE_OPTIONS[0].value]);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const roleMenuRef = useRef<HTMLDivElement>(null);
  const [googleStatus, setGoogleStatus] = useState<{
    configured: boolean;
    redirect_uri: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!roleMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (roleMenuRef.current && !roleMenuRef.current.contains(e.target as Node)) {
        setRoleMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRoleMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [roleMenuOpen]);

  useEffect(() => {
    let active = true;
    getGoogleOAuthStatusRequest()
      .then((st) => {
        if (active) setGoogleStatus(st);
      })
      .catch(() => {});

    const oauthResult = searchParams.get("oauth");
    const oauthErr = searchParams.get("oauth_error");
    let errTimer: number | undefined;
    if (oauthResult === "success") {
      adoptCookieSession()
        .then((me) => {
          if (!active) return;
          setSuccessMsg(`Welcome back, ${me.display_name}! Opening your dashboard…`);
          router.push("/");
        })
        .catch((err) => {
          console.error("[Google OAuth session verify failed]", err);
          if (active) {
            setErrorMsg("Google sign-in worked, but we couldn't verify your session. Please try again.");
          }
        });
    } else if (oauthErr) {
      console.error("[Google OAuth error]", oauthErr);
      errTimer = window.setTimeout(() => {
        if (active) {
          setErrorMsg("Google sign-in didn't complete. Please try again or use your email.");
        }
      }, 0);
    }

    return () => {
      active = false;
      if (errTimer !== undefined) window.clearTimeout(errTimer);
    };
  }, [adoptCookieSession, router, searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (mode === "signup") {
      if (password.length < 8) {
        setErrorMsg("Please choose a password with at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Those two passwords don't match. Please check and try again.");
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === "signin") {
        const signedIn = await signIn(email, password, selectedRole);
        setSuccessMsg(`Welcome, ${signedIn.display_name}! Taking you to your dashboard…`);
        router.push("/");
      } else {
        const res = await signUp({
          email,
          display_name: displayName,
          password,
          role: selectedRoles[0] || selectedRole,
          roles: selectedRoles.length > 0 ? selectedRoles : [selectedRole],
        });
        if (res.verificationRequired) {
          setPendingVerifyEmail(res.email);
          setSuccessMsg(res.message);
        } else {
          setSuccessMsg(`Welcome, ${res.user.display_name}! Taking you to your dashboard…`);
          router.push("/");
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_NOT_VERIFIED") {
        setPendingVerifyEmail(email.trim().toLowerCase());
      }
      setErrorMsg(
        toFriendlyAuthError(
          err,
          "We couldn't reach the server right now. Please make sure the service is running."
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingVerifyEmail) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const verifiedUser = await verifyEmail(pendingVerifyEmail, verifyCode);
      setSuccessMsg(`Email verified! Welcome, ${verifiedUser.display_name}.`);
      router.push("/");
    } catch (err) {
      setErrorMsg(
        toFriendlyAuthError(err, "Invalid verification code. Please check and try again.")
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResendCode = async () => {
    if (!pendingVerifyEmail) return;
    setErrorMsg(null);
    try {
      const res = await resendVerificationRequest(pendingVerifyEmail);
      setSuccessMsg(res.message);
    } catch (err) {
      setErrorMsg(toFriendlyAuthError(err, "Could not resend verification code."));
    }
  };

  const handleGoogleContinue = () => {
    setErrorMsg(null);
    if (!googleStatus?.configured) {
      console.error(
        `[GOOGLE_OAUTH_NOT_CONFIGURED] Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env (redirect URI: ${
          googleStatus?.redirect_uri ?? "http://localhost:8000/auth/google/callback"
        })`
      );
      setErrorMsg(
        "Google sign-in isn't set up on this server yet. Please use a demo account or your email below."
      );
      return;
    }
    window.location.href = getGoogleOAuthLoginUrl(selectedRole);
  };

  const activeRoleOption = ROLE_OPTIONS.find((r) => r.value === selectedRole);

  return (
    <div
      className="relative min-h-screen flex flex-col text-[#f5f2eb] selection:bg-[#d4a24f]/30 selection:text-[#f5f2eb] overflow-x-hidden"
      style={{
        background:
          "linear-gradient(145deg, #0b1512 0%, #0f1d19 48%, #12231f 100%)",
      }}
    >
      {/* Top-right warm amber/gold radial glow + subtle vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background: [
            "radial-gradient(ellipse 52% 48% at 78% 18%, rgba(201, 160, 102, 0.24) 0%, rgba(201, 160, 102, 0.06) 45%, transparent 75%)",
            "radial-gradient(ellipse 85% 85% at 50% 50%, transparent 55%, rgba(5, 11, 9, 0.65) 100%)",
          ].join(", "),
        }}
      />

      {/* Floating depth-layered tea leaves + corner botanical silhouettes */}
      <LeafField pointerRef={pointerRef} reducedMotion={reducedMotion} />

      {/* Frosted glass overlay layer */}
      <GlassOverlay className="bottom-6 h-auto min-h-[680px]" />

      {/* Standalone Top Header matching Image #1 */}
      <header className="relative z-30 w-full">
        <div className="max-w-[1220px] mx-auto px-6 sm:px-10 h-20 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group focus:outline-none">
            <BrandLeafLogo className="w-8 h-8 transition-transform duration-300 group-hover:scale-105" />
            <div className="leading-tight">
              <div className="text-[14.5px] sm:text-[15px] font-bold tracking-[0.06em] text-[#f5f2eb]">
                CHA-BAGAN OPS AI
              </div>
              <div className="text-[12px] text-[#8ca398] font-normal tracking-wide">
                Kolapata Pay · Access Portal
              </div>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-[#d4a24f]/40 bg-[#12231f]/55 px-4 sm:px-5 py-2 text-[13px] font-medium text-[#e8edea] backdrop-blur-md transition-all duration-200 hover:border-[#d4a24f] hover:bg-[#d4a24f]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a24f]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#d4a24f]" />
            <span>Back to Overview</span>
          </Link>
        </div>
      </header>

      {/* Main Centered Auth Layout */}
      <main className="relative z-10 flex-1 flex items-start justify-center px-6 pt-6 sm:pt-10 pb-12">
        <div className="max-w-[580px] w-full space-y-6">
          {/* Centered Headline */}
          <motion.div
            className="text-center space-y-4"
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            <h1 className="font-[family-name:var(--font-serif)] text-[30px] sm:text-[38px] font-medium leading-[1.15] tracking-[-0.015em] sm:whitespace-nowrap">
              <HeroHeadline
                text={mode === "signin" ? "Sign in to your" : "Create your"}
                as="span"
                pointerRef={pointerRef}
                reducedMotion={reducedMotion}
                className="text-[#f5f2eb]"
              />{" "}
              <HeroHeadline
                text={mode === "signin" ? "Control Room" : "Operator Account"}
                as="span"
                pointerRef={pointerRef}
                reducedMotion={reducedMotion}
                letterClassName="bg-gradient-to-r from-[#f0dbb2] via-[#d4a24f] to-[#be8d42] bg-clip-text text-transparent"
              />
            </h1>

            {user && (
              <div className="rounded-2xl border border-[#d4a24f]/35 bg-[#13241e]/80 backdrop-blur-md p-3.5 flex items-center justify-between gap-3 text-left">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldCheck className="h-5 w-5 text-[#d4a24f] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#f5f2eb] truncate">
                      {user.display_name}
                    </div>
                    <div className="text-[12px] font-mono text-[#8ca398] truncate">
                      {user.uiRole} · Active session
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="rounded-full border border-white/15 bg-[#0b1512]/70 hover:border-[#d4a24f]/50 px-3.5 py-1.5 text-[12px] font-medium text-[#f5f2eb] shrink-0 transition-colors cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            )}
          </motion.div>

          {/* Centered Glassmorphism Auth Card */}
          <motion.div
            className="max-w-[450px] w-full mx-auto"
            initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="rounded-2xl border border-[#d4a24f]/30 bg-[#101c18]/76 backdrop-blur-xl p-6 sm:p-8 space-y-5 shadow-[0_28px_70px_rgba(0,0,0,0.58)]">
              {/* Segmented Sign In / Create Account Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-white/10 bg-[#0b1512]/70">
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={cn(
                    "h-10 rounded-lg text-[13.5px] font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a24f]",
                    mode === "signin"
                      ? "bg-[#d4a24f] text-[#0b1512] shadow-sm"
                      : "text-[#8ca398] hover:text-[#f5f2eb]"
                  )}
                >
                  Sign In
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
                    "h-10 rounded-lg text-[13.5px] font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a24f]",
                    mode === "signup"
                      ? "bg-[#d4a24f] text-[#0b1512] shadow-sm"
                      : "text-[#8ca398] hover:text-[#f5f2eb]"
                  )}
                >
                  Create Account
                </button>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#e08b82]/35 bg-[#e08b82]/10 px-4 py-3 text-[13.5px] text-[#f3b5ae]"
                >
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="rounded-xl border border-[#8fc788]/35 bg-[#8fc788]/10 px-4 py-3 text-[13.5px] text-[#b4e3ae]"
                >
                  {successMsg}
                </div>
              )}

              {/* Google OAuth Pill Button */}
              <div>
                <button
                  type="button"
                  onClick={handleGoogleContinue}
                  className="w-full h-11 rounded-full border border-white/15 bg-[#15241f]/75 hover:bg-[#1b2e27] hover:border-[#d4a24f]/45 flex items-center justify-center gap-2.5 text-[14px] font-medium text-[#f5f2eb] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a24f]"
                >
                  <GoogleIcon />
                  <span>Continue with Google</span>
                </button>
                {googleStatus?.configured && (
                  <p className="mt-2 text-[11.5px] text-[#8ca398] text-center">
                    Assigns &ldquo;{activeRoleOption?.plainLabel ?? selectedRole}&rdquo; on first Google sign-in.
                  </p>
                )}
              </div>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-white/10" />
                <span className="mx-3 text-[11px] font-mono uppercase tracking-[0.12em] text-[#7e958a]">
                  OR USE YOUR EMAIL
                </span>
                <div className="flex-grow border-t border-white/10" />
              </div>

              {pendingVerifyEmail ? (
                <form onSubmit={handleVerifyEmail} className="space-y-4">
                  <div className="rounded-xl border border-[#d4a24f]/35 bg-[#d4a24f]/10 p-4 space-y-1.5">
                    <div className="text-[13px] font-semibold text-[#f5f2eb]">
                      Verify your email address
                    </div>
                    <p className="text-[12.5px] text-[#c5cfc9]">
                      Enter the 6-digit verification code sent to{" "}
                      <span className="font-mono text-[#f5f2eb]">{pendingVerifyEmail}</span> to unlock portal access.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-verify-code"
                      className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#8ca398]"
                    >
                      6-DIGIT VERIFICATION CODE
                    </label>
                    <input
                      id="auth-verify-code"
                      type="text"
                      required
                      minLength={6}
                      maxLength={8}
                      autoComplete="one-time-code"
                      suppressHydrationWarning
                      placeholder="123456"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-[#0b1512]/90 px-3.5 h-11 text-[16px] font-mono tracking-[0.25em] text-center text-[#f5f2eb] focus:outline-none focus:border-[#d4a24f]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-xl bg-[#d4a24f] hover:bg-[#dfa84e] text-[#0b1512] text-[14px] font-semibold transition-all cursor-pointer"
                  >
                    {busy ? "Verifying…" : "Verify Email & Enter Portal"}
                  </button>

                  <div className="flex items-center justify-between text-[12.5px]">
                    <button
                      type="button"
                      onClick={handleResendCode}
                      className="text-[#d4a24f] hover:underline cursor-pointer"
                    >
                      Resend Code
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingVerifyEmail(null);
                        setVerifyCode("");
                      }}
                      className="text-[#8ca398] hover:text-[#f5f2eb] cursor-pointer"
                    >
                      Back to Sign In
                    </button>
                  </div>
                </form>
              ) : (
              <>
              {/* Manual Email / Password / Role Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-display-name"
                      className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#8ca398]"
                    >
                      YOUR NAME
                    </label>
                    <input
                      id="auth-display-name"
                      type="text"
                      required
                      minLength={2}
                      autoComplete="name"
                      suppressHydrationWarning
                      placeholder="e.g. Rafiq Ahmed"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-[#0b1512]/80 px-3.5 h-11 text-[14px] text-[#f5f2eb] placeholder:text-[#5c7267] focus:outline-none focus:border-[#d4a24f] focus:ring-2 focus:ring-[#d4a24f]/25 transition-all"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#8ca398]"
                  >
                    WORK EMAIL
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    suppressHydrationWarning
                    placeholder="operator@kolapatapay.demo"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0b1512]/80 px-3.5 h-11 text-[14px] font-mono text-[#f5f2eb] placeholder:text-[#5c7267] focus:outline-none focus:border-[#d4a24f] focus:ring-2 focus:ring-[#d4a24f]/25 transition-all"
                  />
                </div>

                <div className="space-y-1.5" ref={roleMenuRef}>
                  <label
                    id="auth-role-label"
                    htmlFor="auth-role"
                    className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#8ca398]"
                  >
                    {mode === "signup" ? "YOUR ROLES IN THE TEAM (MULTI-ROLE)" : "SIGN IN AS ROLE"}
                  </label>
                  <div className="relative">
                    <button
                      id="auth-role"
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={roleMenuOpen}
                      aria-labelledby="auth-role-label auth-role"
                      onClick={() => setRoleMenuOpen((o) => !o)}
                      className={cn(
                        "w-full rounded-xl border bg-[#0b1512]/90 px-3.5 h-11 text-[14px] text-[#f5f2eb] flex items-center justify-between gap-2 transition-all cursor-pointer focus:outline-none",
                        roleMenuOpen
                          ? "border-[#d4a24f] ring-2 ring-[#d4a24f]/25"
                          : "border-white/15 hover:border-[#d4a24f]/45"
                      )}
                    >
                      <span className="truncate">
                        {mode === "signup"
                          ? selectedRoles
                              .map((rv) => ROLE_OPTIONS.find((x) => x.value === rv)?.plainLabel ?? rv)
                              .join(" + ")
                          : activeRoleOption?.plainLabel ?? selectedRole}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 text-[#d4a24f] shrink-0 transition-transform duration-200",
                          roleMenuOpen && "rotate-180"
                        )}
                      />
                    </button>

                    {roleMenuOpen && (
                      <ul
                        role="listbox"
                        aria-labelledby="auth-role-label"
                        className="absolute z-40 mt-1.5 w-full rounded-xl border border-[#d4a24f]/35 bg-[#0f1d19]/98 backdrop-blur-xl py-1.5 shadow-[0_18px_45px_rgba(0,0,0,0.65)]"
                      >
                        {ROLE_OPTIONS.map((r) => {
                          const isSelected =
                            mode === "signup"
                              ? selectedRoles.includes(r.value)
                              : r.value === selectedRole;
                          return (
                            <li
                              key={r.value}
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                if (mode === "signup") {
                                  setSelectedRoles((prev) => {
                                    const next = prev.includes(r.value)
                                      ? prev.length > 1
                                        ? prev.filter((x) => x !== r.value)
                                        : prev
                                      : [...prev, r.value];
                                    setSelectedRole(next[0]);
                                    return next;
                                  });
                                } else {
                                  setSelectedRole(r.value);
                                  setRoleMenuOpen(false);
                                }
                              }}
                              className={cn(
                                "px-3.5 py-2.5 cursor-pointer flex items-center justify-between gap-2 transition-colors",
                                isSelected
                                  ? "bg-[#d4a24f]/18 text-[#f5f2eb]"
                                  : "text-[#c5cfc9] hover:bg-white/[0.06] hover:text-[#f5f2eb]"
                              )}
                            >
                              <span className="text-[13.5px] font-medium">{r.plainLabel}</span>
                              {mode === "signup" && (
                                <span className="text-[11px] font-mono text-[#d4a24f]">
                                  {isSelected ? "Selected" : "Add"}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#8ca398]"
                  >
                    PASSWORD
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={mode === "signup" ? 8 : 1}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      suppressHydrationWarning
                      placeholder={mode === "signup" ? "At least 8 characters" : "Enter password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-[#0b1512]/80 pl-3.5 pr-10 h-11 text-[14px] text-[#f5f2eb] placeholder:text-[#5c7267] focus:outline-none focus:border-[#d4a24f] focus:ring-2 focus:ring-[#d4a24f]/25 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#d4a24f]/75 hover:text-[#e9cfa0] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a24f] rounded"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#8ca398]"
                    >
                      CONFIRM PASSWORD
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      placeholder="Type your password again"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-[#0b1512]/80 px-3.5 h-11 text-[14px] text-[#f5f2eb] placeholder:text-[#5c7267] focus:outline-none focus:border-[#d4a24f] focus:ring-2 focus:ring-[#d4a24f]/25 transition-all"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl bg-[#d4a24f] hover:bg-[#e0af5d] active:scale-[0.99] text-[14.5px] font-semibold text-[#0b1512] shadow-[0_8px_28px_rgba(212,162,79,0.28)] transition-all cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0dbb2]"
                >
                  {busy
                    ? "Signing you in…"
                    : mode === "signin"
                    ? "Sign In to Dashboard"
                    : "Create My Account"}
                </button>
              </form>
              </>
              )}
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#0b1512] text-[14px] text-[#8ca398]">
          Loading sign-in page…
        </div>
      }
    >
      <AuthPageInner />
    </Suspense>
  );
}
