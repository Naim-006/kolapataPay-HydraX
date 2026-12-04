"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  FlaskConical,
  GitBranch,
  Layers,
  Lock,
  LogIn,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

type ShowcaseTab = "mesh" | "safety" | "agent";

const PIPELINE_STAGES = [
  {
    step: "01",
    title: "Detect & Filter",
    desc: "Exclude canary, 429 RL, and internal retries from edge SLI",
  },
  {
    step: "02",
    title: "Observe",
    desc: "Query Prometheus, Loki TEXT logs & OTel trace spans",
  },
  {
    step: "03",
    title: "Correlate",
    desc: "Match Envoy flags (UO, UT, UH, UC) with Git commits",
  },
  {
    step: "04",
    title: "Attribute",
    desc: "Bounded Gemini AI + Rules fallback cite verified evidence",
  },
  {
    step: "05",
    title: "8-Guard Gate",
    desc: "Human recency, Argo self-heal, blast radius & autonomy check",
  },
  {
    step: "06",
    title: "Remediate",
    desc: "Idempotent GitOps rollback with Saga compensation",
  },
  {
    step: "07",
    title: "Verify & PIR",
    desc: "Confirm cause removed + symptom resolved before closure",
  },
];

const SAFETY_GUARDS = [
  { id: "G1", name: "Human Recency (<30m)", detail: "Blocks overwriting recent human emergency edits" },
  { id: "G2", name: "Emergency Prefix", detail: "Honors EMERGENCY- change records & locks" },
  { id: "G3", name: "Self-Heal Ownership", detail: "Detects Argo CD 30s / Flux 10m GitOps flapping" },
  { id: "G4", name: "Sync Window", detail: "Respects active deployment & hold windows" },
  { id: "G5", name: "Idempotency Key", detail: "PostgreSQL dedup prevents duplicate rollbacks" },
  { id: "G6", name: "Blast Radius Cap", detail: "Restricts concurrent mutations & edge scope" },
  { id: "G7", name: "Autonomy Level (L0–L3)", detail: "Global Kill Switch drops all incidents to L0" },
  { id: "G8", name: "RBAC Approval Gate", detail: "Enforces human sign-off before execution" },
];

export function IntroPage() {
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>("mesh");

  return (
    <div className="min-h-screen flex flex-col">
      {/* Standalone Top Header — No Sidebar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--underlayer)] backdrop-blur-xl">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-[10px] bg-[var(--accent)] flex items-center justify-center shrink-0 shadow-sm">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-[var(--text)] leading-none">
                CHA-BAGAN OPS AI
              </div>
              <div className="text-[11.5px] font-mono text-[var(--text-muted)] mt-0.5">
                Kolapata Pay · Service Mesh SRE
              </div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[var(--text-muted)]">
            <a href="#architecture" className="hover:text-[var(--text)] transition-colors">
              Architecture
            </a>
            <a href="#pipeline" className="hover:text-[var(--text)] transition-colors">
              Pipeline
            </a>
            <a href="#capabilities" className="hover:text-[var(--text)] transition-colors">
              Capabilities
            </a>
            <a href="#roles" className="hover:text-[var(--text)] transition-colors">
              RBAC Roles
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link href="/scenarios" className="ops-btn h-9 px-3.5 text-[13px] hidden sm:inline-flex">
              <FlaskConical className="h-3.5 w-3.5" />
              Scenarios
            </Link>
            <Link href="/login" className="ops-btn ops-btn-primary h-9 px-4 text-[13px]">
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1240px] w-full mx-auto px-6 py-12 space-y-20">
        {/* Hero Section with Interactive Visual Architecture Panel */}
        <section id="architecture" className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3.5 py-1 text-[12px] font-mono text-[var(--accent)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Agentic AI Incident Commander · Kolapata Pay
            </div>

            <h1 className="text-[36px] sm:text-[44px] font-bold tracking-tight leading-[1.12] text-[var(--text)]">
              Precision Mesh SRE with{" "}
              <span className="text-[var(--accent)]">Zero-Trust AI Guardrails</span>
            </h1>

            <p className="text-[16px] leading-[1.7] text-[var(--text-muted)] max-w-[58ch]">
              Built for high-stakes payment infrastructure,{" "}
              <strong className="text-[var(--text)]">CHA-BAGAN OPS AI</strong> separates true
              customer-facing SLO burn from noisy internal retries, runs bounded Gemini AI root-cause
              investigations over verified telemetry, and gates every remediation behind an
              8-guard deterministic safety chain.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/login" className="ops-btn ops-btn-primary h-11 px-6 text-[14.5px] font-semibold">
                <LogIn className="h-4 w-4" />
                Sign In / Create Account
              </Link>
              <Link href="/scenarios" className="ops-btn h-11 px-5 text-[14.5px]">
                <FlaskConical className="h-4 w-4" />
                Explore 18 Scenarios (A–R)
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Key Architecture Metrics Strip */}
            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass)] px-4 py-3">
                <div className="text-[20px] font-bold font-mono text-[var(--accent)]">99.9%</div>
                <div className="text-[12px] text-[var(--text-muted)]">Edge SLO Target</div>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass)] px-4 py-3">
                <div className="text-[20px] font-bold font-mono text-[var(--accent)]">8 Guards</div>
                <div className="text-[12px] text-[var(--text-muted)]">Safety Chain</div>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass)] px-4 py-3">
                <div className="text-[20px] font-bold font-mono text-[var(--accent)]">5 Layers</div>
                <div className="text-[12px] text-[var(--text-muted)]">AI Guardrails</div>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Visual System Blueprint */}
          <div className="lg:col-span-6">
            <div className="ops-card p-5 sm:p-6 space-y-5 border-[var(--border-strong)] shadow-xl">
              {/* Visual Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3.5">
                <div className="flex items-center gap-1.5 p-1 rounded-[10px] border border-[var(--border)] bg-[var(--glass)]">
                  {(
                    [
                      ["mesh", "Service Mesh"],
                      ["safety", "8-Guard Chain"],
                      ["agent", "Agentic Loop"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setShowcaseTab(key)}
                      className={cn(
                        "px-3 py-1.5 rounded-[7px] text-[12px] font-semibold transition-colors",
                        showcaseTab === key
                          ? "bg-[var(--accent)] text-white"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  Architecture Blueprint
                </span>
              </div>

              {showcaseTab === "mesh" && (
                <div className="space-y-4">
                  {/* Visual SVG Mesh Diagram */}
                  <div className="rounded-[14px] border border-[var(--border)] bg-[var(--glass-strong)] p-4">
                    <svg
                      viewBox="0 0 520 235"
                      className="w-full h-auto"
                      role="img"
                      aria-label="Kolapata Pay Service Mesh Edge and Off-Edge Topology"
                    >
                      <defs>
                        <marker
                          id="arrow-edge"
                          viewBox="0 0 10 10"
                          refX="8"
                          refY="5"
                          markerWidth="6"
                          markerHeight="6"
                          orient="auto-start-reverse"
                        >
                          <path d="M 0 1 L 10 5 L 0 9 z" fill="#86B97E" />
                        </marker>
                      </defs>

                      {/* Edge Boundary Box */}
                      <rect
                        x="8"
                        y="8"
                        width="504"
                        height="148"
                        rx="12"
                        fill="rgba(134, 185, 126, 0.06)"
                        stroke="rgba(134, 185, 126, 0.35)"
                        strokeDasharray="5 4"
                      />
                      <text x="20" y="27" fill="#86B97E" fontSize="10.5" fontFamily="monospace" fontWeight="600">
                        USER-VISIBLE EDGE SLI PATH (99.9% SLO BUDGET)
                      </text>

                      {/* Node 1: gateway-edge */}
                      <rect x="22" y="54" width="124" height="54" rx="10" fill="rgba(255,255,255,0.06)" stroke="rgba(190,225,185,0.35)" />
                      <text x="84" y="77" textAnchor="middle" fill="#E8F0E6" fontSize="11.5" fontFamily="monospace" fontWeight="600">
                        gateway-edge
                      </text>
                      <text x="84" y="95" textAnchor="middle" fill="#8FC788" fontSize="10" fontFamily="sans-serif">
                        Ingress &amp; SLI Entry
                      </text>

                      {/* Arrow 1 -> 2 */}
                      <line x1="146" y1="81" x2="186" y2="81" stroke="#86B97E" strokeWidth="1.8" markerEnd="url(#arrow-edge)" />

                      {/* Node 2: payments-api */}
                      <rect x="190" y="54" width="124" height="54" rx="10" fill="rgba(255,255,255,0.08)" stroke="rgba(134,185,126,0.55)" />
                      <text x="252" y="77" textAnchor="middle" fill="#E8F0E6" fontSize="11.5" fontFamily="monospace" fontWeight="600">
                        payments-api
                      </text>
                      <text x="252" y="95" textAnchor="middle" fill="#A3B5A6" fontSize="10" fontFamily="sans-serif">
                        Envoy mTLS · OTel
                      </text>

                      {/* Arrows 2 -> 3a/3b/3c */}
                      <path d="M 314 81 L 340 81 L 340 48 L 362 48" fill="none" stroke="#86B97E" strokeWidth="1.5" markerEnd="url(#arrow-edge)" />
                      <line x1="314" y1="81" x2="362" y2="81" stroke="#86B97E" strokeWidth="1.5" markerEnd="url(#arrow-edge)" />
                      <path d="M 314 81 L 340 81 L 340 116 L 362 116" fill="none" stroke="#86B97E" strokeWidth="1.5" markerEnd="url(#arrow-edge)" />

                      {/* Downstream Edge Services */}
                      <rect x="366" y="34" width="132" height="26" rx="7" fill="rgba(255,255,255,0.06)" stroke="rgba(190,225,185,0.28)" />
                      <text x="432" y="51" textAnchor="middle" fill="#E8F0E6" fontSize="10.5" fontFamily="monospace">
                        ledger-service
                      </text>

                      <rect x="366" y="68" width="132" height="26" rx="7" fill="rgba(255,255,255,0.06)" stroke="rgba(190,225,185,0.28)" />
                      <text x="432" y="85" textAnchor="middle" fill="#E8F0E6" fontSize="10.5" fontFamily="monospace">
                        kyc-service
                      </text>

                      <rect x="366" y="102" width="132" height="26" rx="7" fill="rgba(255,255,255,0.06)" stroke="rgba(190,225,185,0.28)" />
                      <text x="432" y="119" textAnchor="middle" fill="#E8F0E6" fontSize="10.5" fontFamily="monospace">
                        fx-rates-service
                      </text>

                      {/* Off-Edge Isolation Zone */}
                      <rect
                        x="8"
                        y="168"
                        width="504"
                        height="58"
                        rx="10"
                        fill="rgba(210, 174, 102, 0.06)"
                        stroke="rgba(210, 174, 102, 0.30)"
                      />
                      <text x="20" y="187" fill="#D2AE66" fontSize="10" fontFamily="monospace" fontWeight="600">
                        EXCLUDED OFF-EDGE SERVICES (NEVER CORRUPT USER SLO)
                      </text>
                      <text x="20" y="209" fill="#A3B5A6" fontSize="11" fontFamily="monospace">
                        settlement-service  ·  notification-service  ·  fx-rates-cache
                      </text>
                    </svg>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
                    <span>Filters canary faults, 429 rate-limit shedding &amp; retry amplification</span>
                    <span className="font-mono text-[var(--accent)]">UTC+6 (BST)</span>
                  </div>
                </div>
              )}

              {showcaseTab === "safety" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SAFETY_GUARDS.map((guard) => (
                    <div
                      key={guard.id}
                      className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[12.5px] font-semibold text-[var(--text)]">
                          {guard.name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--accent)]">{guard.id}</span>
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)] leading-snug">
                        {guard.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {showcaseTab === "agent" && (
                <div className="space-y-3">
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass-strong)] p-4 space-y-2.5 font-mono text-[12px]">
                    <div className="flex items-center justify-between text-[var(--accent)]">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Terminal className="h-3.5 w-3.5" />
                        Bounded Agentic Loop (Max 12 Steps)
                      </span>
                      <span>Gemini + Rules Fallback</span>
                    </div>
                    <div className="space-y-1.5 text-[var(--text-muted)]">
                      <div>1. <span className="text-[var(--text)]">INPUT_GUARD</span> → Scan logs/commits for prompt injection</div>
                      <div>2. <span className="text-[var(--text)]">OBSERVE</span> → Call allowlisted metrics, Istio logs &amp; OTel spans</div>
                      <div>3. <span className="text-[var(--text)]">EVIDENCE_CHECK</span> → Verify every cited ID exists in store</div>
                      <div>4. <span className="text-[var(--text)]">SAFETY_CHAIN</span> → Pass 8 deterministic guards before proposal</div>
                      <div>5. <span className="text-[var(--text)]">VERIFY_LOOP</span> → Require cause_removed &amp; symptom_resolved</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[12px] text-[var(--ok)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Zero unverified claims · Full trajectory persisted in PostgreSQL</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Visual 7-Stage Reliability Pipeline */}
        <section id="pipeline" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="micro-label text-[var(--accent)]">Pipes &amp; Filters Architecture</div>
              <h2 className="text-[24px] font-semibold text-[var(--text)] mt-1">
                From Mesh Anomaly to Verified Resolution
              </h2>
            </div>
            <span className="text-[13px] text-[var(--text-muted)]">
              10-State Incident Lifecycle · Transactional Outbox Worker
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {PIPELINE_STAGES.map((stage) => (
              <div
                key={stage.step}
                className="ops-card p-4 flex flex-col justify-between space-y-3 border-[var(--border)]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] font-bold text-[var(--accent)]">
                    {stage.step}
                  </span>
                  <Layers className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </div>
                <div className="space-y-1">
                  <div className="text-[13.5px] font-semibold text-[var(--text)]">{stage.title}</div>
                  <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                    {stage.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 6 Core System Capabilities */}
        <section id="capabilities" className="space-y-6">
          <div>
            <div className="micro-label text-[var(--accent)]">Core Engineering Capabilities</div>
            <h2 className="text-[24px] font-semibold text-[var(--text)] mt-1">
              Built for Production Service-Mesh Reliability
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                icon: Activity,
                title: "Honest SLI & Burn Accounting",
                desc: "Filters canary traffic, 429 rate-limit shedding, and retry amplification so 30-day error budgets and 4-tier burn rates reflect real customer pain.",
              },
              {
                icon: Bot,
                title: "Bounded Gemini AI Investigator",
                desc: "Executes Observe → Plan → Act → Reflect loops over allowlisted telemetry tools, citing verified evidence IDs with automatic RulesAdapter fallback.",
              },
              {
                icon: Lock,
                title: "5-Layer Code Guardrails",
                desc: "Inspects untrusted inputs for prompt injection, enforces strict Pydantic tool schemas, blocks fabricated evidence IDs, and caps step/token budgets.",
              },
              {
                icon: ShieldAlert,
                title: "8-Guard Safety Chain & Kill Switch",
                desc: "Protects recent human emergency changes (<30m), respects Argo CD self-heal ownership, enforces L0–L3 autonomy, and drops all incidents to L0 on Kill Switch.",
              },
              {
                icon: GitBranch,
                title: "Idempotent GitOps & Outbox Worker",
                desc: "Suppresses duplicate execution via shared PostgreSQL idempotency_records and dispatches async events reliably via SELECT FOR UPDATE SKIP LOCKED.",
              },
              {
                icon: Database,
                title: "Two-Part Verification & PIR Learning",
                desc: "Requires both cause_removed and symptom_resolved before human closure, then generates Post-Incident Reviews and calibration metrics.",
              },
            ].map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="ops-card p-5 space-y-3">
                  <div className="h-10 w-10 rounded-[10px] bg-[var(--accent-bg)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-[15.5px] font-semibold text-[var(--text)]">{cap.title}</h3>
                  <p className="text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                    {cap.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* RBAC Roles & CTA Banner */}
        <section id="roles" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 ops-card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h2 className="card-title flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--accent)]" />
                Enforced Role-Based Access Control (RBAC)
              </h2>
              <Link href="/login" className="text-[13px] text-[var(--accent)] hover:underline">
                Sign In by Role →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px]">
              {[
                ["SRE On-Call", "Trigger scenarios, run Gemini AI, approve standard fixes, verify & close incidents."],
                ["Platform Engineer (Mesh/GitOps)", "Configure SLO objectives, manage L0–L3 autonomy & budgets, approve GitOps rollbacks."],
                ["Service Owner", "Inspect incidents, confirm/correct attribution & generate PIRs (write actions blocked with 403)."],
                ["Engineering Manager", "Executive approvals/overrides, autonomy management, closure & post-incident reviews."],
              ].map(([roleName, roleDesc]) => (
                <div key={roleName} className="rounded-[10px] border border-[var(--border)] bg-[var(--glass-strong)] p-3.5 space-y-1">
                  <div className="font-semibold text-[var(--text)]">{roleName}</div>
                  <div className="text-[12.5px] text-[var(--text-muted)] leading-relaxed">{roleDesc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 ops-card p-6 flex flex-col justify-between space-y-5 border-[var(--accent-border)] bg-[var(--accent-bg)]">
            <div className="space-y-2.5">
              <div className="micro-label text-[var(--accent)]">Ready to Operate</div>
              <h3 className="text-[20px] font-bold text-[var(--text)] leading-snug">
                Start Investigating Kolapata Pay Incidents
              </h3>
              <p className="text-[13.5px] text-[var(--text-muted)] leading-relaxed">
                Sign in with Google OAuth2, create an operator account with your team role, or use a
                seeded demo account.
              </p>
            </div>
            <div className="space-y-2.5">
              <Link href="/login" className="ops-btn ops-btn-primary w-full justify-center h-11 text-[14px] font-semibold">
                <LogIn className="h-4 w-4" />
                Sign In / Create Account
              </Link>
              <Link href="/scenarios" className="ops-btn w-full justify-center h-10 text-[13.5px]">
                <FlaskConical className="h-4 w-4" />
                Browse Scenarios (A–R)
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Landing Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--underlayer)]">
        <div className="max-w-[1240px] mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-[var(--text-muted)]">
          <span>CHA-BAGAN OPS AI · Kolapata Pay Service Mesh Reliability</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-[var(--text)]">
              Sign In / Create Account
            </Link>
            <Link href="/scenarios" className="hover:text-[var(--text)]">
              Scenarios A–R
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
