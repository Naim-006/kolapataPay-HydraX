"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  Bot,
  CheckCircle2,
  Database,
  FlaskConical,
  GitBranch,
  Layers,
  Lock,
  LogIn,
  ShieldAlert,
  Terminal,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useReducedMotion, useSharedPointerRef } from "./use-landing-env";
import { IntroOverlay } from "./IntroOverlay";
import { LeafField } from "./LeafField";
import { GlassOverlay } from "./GlassOverlay";
import { Navbar } from "./Navbar";
import { HeroHeadline } from "./HeroHeadline";
import { MeshWorkflowCard } from "./MeshWorkflowCard";

type ShowcaseTab = "mesh" | "safety" | "agent";

const PIPELINE_STAGES = [
  {
    step: "01",
    title: "Spot real problems",
    techName: "Detect & Filter",
    desc: "Ignores test traffic and harmless noise, so only issues that truly hurt customers raise an alarm.",
  },
  {
    step: "02",
    title: "Look at the evidence",
    techName: "Observe",
    desc: "Reads the system's metrics, logs and request traces, like a doctor checking vitals.",
  },
  {
    step: "03",
    title: "Connect the dots",
    techName: "Correlate",
    desc: "Matches the symptoms with recent changes, such as a new software release.",
  },
  {
    step: "04",
    title: "Find the likely cause",
    techName: "Attribute",
    desc: "AI suggests the cause and must point to real evidence for every claim.",
  },
  {
    step: "05",
    title: "Safety checklist",
    techName: "8-Guard Gate",
    desc: "Before any fix, 8 checks must pass, like a pilot's pre-flight list.",
  },
  {
    step: "06",
    title: "Apply the fix",
    techName: "Remediate",
    desc: "Rolls back the faulty change safely, with an undo plan ready.",
  },
  {
    step: "07",
    title: "Confirm and learn",
    techName: "Verify & PIR",
    desc: "Checks that the cause is gone AND customers are fine, then writes a short report so it doesn't happen again.",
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
  const [introDone, setIntroDone] = useState(false);

  const reducedMotion = useReducedMotion();
  const pointerRef = useSharedPointerRef(reducedMotion);

  const handleIntroComplete = useCallback(() => {
    setIntroDone(true);
  }, []);

  const heroReveal = reducedMotion || introDone;

  return (
    <div
      className="relative min-h-screen flex flex-col text-[#f5f2eb] selection:bg-[#d4a24f]/30 selection:text-[#f5f2eb] overflow-x-hidden"
      style={{
        background:
          "linear-gradient(145deg, #0b1512 0%, #0f1d19 48%, #12231f 100%)",
      }}
    >
      {/* Opening Motion-Graphics Intro (~2.2s, once per session) */}
      <IntroOverlay reducedMotion={reducedMotion} onComplete={handleIntroComplete} />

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

      {/* Frosted glass overlay layer over part of the leaf field */}
      <GlassOverlay />

      {/* Top Navigation */}
      <Navbar showSharedLogo={introDone} />

      <main className="relative z-10 flex-1 w-full">
        {/* HERO SECTION — Pixel-faithful to Reference Image #1 */}
        <section className="max-w-[1260px] mx-auto px-6 sm:px-10 pt-10 pb-20 lg:pt-16 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Hero Left */}
            <motion.div
              className="lg:col-span-6 space-y-6"
              initial={reducedMotion ? false : { opacity: 0, y: 18 }}
              animate={heroReveal ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="space-y-1">
                <HeroHeadline
                  text="Your payment system, watched and healed:"
                  as="h1"
                  pointerRef={pointerRef}
                  reducedMotion={reducedMotion}
                  className="font-[family-name:var(--font-serif)] text-[40px] sm:text-[52px] lg:text-[56px] font-medium leading-[1.08] tracking-[-0.015em] text-[#f5f2eb]"
                />
                <HeroHeadline
                  text="Kolapata Pay."
                  as="span"
                  pointerRef={pointerRef}
                  reducedMotion={reducedMotion}
                  className="block font-[family-name:var(--font-serif)] text-[40px] sm:text-[52px] lg:text-[56px] font-medium leading-[1.08] tracking-[-0.015em]"
                  letterClassName="bg-gradient-to-r from-[#f0dbb2] via-[#d4a24f] to-[#be8d42] bg-clip-text text-transparent"
                />
              </div>

              <HeroHeadline
                text="When something goes wrong in Kolapata Pay, CHA-BAGAN OPS AI spots it, finds the real cause, fixes it safely, and checks that customers are no longer affected."
                as="p"
                pointerRef={pointerRef}
                reducedMotion={reducedMotion}
                radius={85}
                maxLift={2}
                className="text-[15.5px] sm:text-[16.5px] leading-[1.68] text-[#9eb1a7] max-w-[49ch] font-normal"
              />

              <motion.div
                className="flex flex-wrap items-center gap-3.5 pt-2"
                initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                animate={heroReveal ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
                transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              >
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-[10px] bg-[#d4a24f] hover:bg-[#e0af5d] active:scale-[0.99] px-6 h-11 text-[14.5px] font-semibold text-[#0b1512] shadow-[0_8px_28px_rgba(212,162,79,0.28)] transition-all duration-200"
                >
                  Open Dashboard
                </Link>
                <Link
                  href="/scenarios"
                  className="inline-flex items-center justify-center rounded-[10px] border border-white/15 bg-[#15241f]/75 hover:bg-[#1b2e27]/90 hover:border-[#d4a24f]/40 px-6 h-11 text-[14.5px] font-medium text-[#e8edea] backdrop-blur-md transition-all duration-200"
                >
                  Try Sample Problems
                </Link>
              </motion.div>
            </motion.div>

            {/* Hero Right: Glassmorphism EDGE SLI Workflow Card */}
            <motion.div
              className="lg:col-span-6"
              initial={reducedMotion ? false : { opacity: 0, y: 22, scale: 0.98 }}
              animate={
                heroReveal
                  ? { opacity: 1, y: 0, scale: 1 }
                  : { opacity: 0, y: 22, scale: 0.98 }
              }
              transition={{ duration: 0.7, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              <MeshWorkflowCard reducedMotion={reducedMotion} />
            </motion.div>
          </div>
        </section>

        {/* LOWER SECTIONS — Preserved content restyled to dark-green / gold */}
        <div className="max-w-[1260px] mx-auto px-6 sm:px-10 pb-20 space-y-24">
          {/* Architecture Blueprint & Key Metrics */}
          <section id="architecture" className="scroll-mt-20 space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { val: "99.9%", label: "Uptime goal", tech: "Technical name: Edge SLO" },
                { val: "8 Checks", label: "8 safety checks before any fix", tech: "Technical name: Safety Chain (8 Guards)" },
                { val: "5 Layers", label: "5 layers keeping the AI in check", tech: "Technical name: AI Guardrails" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-[#d4a24f]/20 bg-[#101e19]/75 backdrop-blur-md px-6 py-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[13px] text-[#f5f2eb] font-medium">{stat.label}</div>
                    <div className="text-[10.5px] font-mono text-[#768c81] mt-0.5">{stat.tech}</div>
                  </div>
                  <div className="text-[21px] font-bold font-mono text-[#e9cfa0] shrink-0">{stat.val}</div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#d4a24f]/25 bg-[#101d19]/80 backdrop-blur-xl p-5 sm:p-7 space-y-6 shadow-[0_20px_50px_rgba(0,0,0,0.4)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div className="flex items-center gap-1.5 p-1 rounded-xl border border-white/10 bg-[#0b1512]/70">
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
                        "px-3.5 py-1.5 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer",
                        showcaseTab === key
                          ? "bg-[#d4a24f] text-[#0b1512] shadow-sm"
                          : "text-[#8ca398] hover:text-[#f5f2eb]"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11.5px] font-mono tracking-wider uppercase text-[#8ca398]">
                  Architecture Blueprint
                </span>
              </div>

              {showcaseTab === "mesh" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0b1512]/75 p-4">
                    <svg
                      viewBox="0 0 520 235"
                      className="w-full h-auto"
                      role="img"
                      aria-label="Kolapata Pay Service Mesh Edge and Off-Edge Topology"
                    >
                      <defs>
                        <marker
                          id="arrow-edge-gold"
                          viewBox="0 0 10 10"
                          refX="8"
                          refY="5"
                          markerWidth="6"
                          markerHeight="6"
                          orient="auto-start-reverse"
                        >
                          <path d="M 0 1 L 10 5 L 0 9 z" fill="#d4a24f" />
                        </marker>
                      </defs>

                      <rect
                        x="8"
                        y="8"
                        width="504"
                        height="148"
                        rx="12"
                        fill="rgba(212, 162, 79, 0.04)"
                        stroke="rgba(212, 162, 79, 0.28)"
                        strokeDasharray="5 4"
                      />
                      <text x="20" y="27" fill="#e9cfa0" fontSize="10.5" fontFamily="monospace" fontWeight="600">
                        USER-VISIBLE EDGE SLI PATH (99.9% SLO BUDGET)
                      </text>

                      <rect x="22" y="54" width="124" height="54" rx="10" fill="rgba(20,35,30,0.9)" stroke="rgba(212,162,79,0.3)" />
                      <text x="84" y="77" textAnchor="middle" fill="#f5f2eb" fontSize="11.5" fontFamily="monospace" fontWeight="600">
                        gateway-edge
                      </text>
                      <text x="84" y="95" textAnchor="middle" fill="#8ca398" fontSize="10" fontFamily="sans-serif">
                        Ingress &amp; SLI Entry
                      </text>

                      <line x1="146" y1="81" x2="186" y2="81" stroke="#d4a24f" strokeWidth="1.6" markerEnd="url(#arrow-edge-gold)" />

                      <rect x="190" y="54" width="124" height="54" rx="10" fill="rgba(20,35,30,0.9)" stroke="rgba(212,162,79,0.48)" />
                      <text x="252" y="77" textAnchor="middle" fill="#f5f2eb" fontSize="11.5" fontFamily="monospace" fontWeight="600">
                        payments-api
                      </text>
                      <text x="252" y="95" textAnchor="middle" fill="#8ca398" fontSize="10" fontFamily="sans-serif">
                        Envoy mTLS · OTel
                      </text>

                      <path d="M 314 81 L 340 81 L 340 48 L 362 48" fill="none" stroke="#d4a24f" strokeWidth="1.4" markerEnd="url(#arrow-edge-gold)" />
                      <line x1="314" y1="81" x2="362" y2="81" stroke="#d4a24f" strokeWidth="1.4" markerEnd="url(#arrow-edge-gold)" />
                      <path d="M 314 81 L 340 81 L 340 116 L 362 116" fill="none" stroke="#d4a24f" strokeWidth="1.4" markerEnd="url(#arrow-edge-gold)" />

                      <rect x="366" y="34" width="132" height="26" rx="7" fill="rgba(20,35,30,0.9)" stroke="rgba(212,162,79,0.26)" />
                      <text x="432" y="51" textAnchor="middle" fill="#f5f2eb" fontSize="10.5" fontFamily="monospace">
                        ledger-service
                      </text>

                      <rect x="366" y="68" width="132" height="26" rx="7" fill="rgba(20,35,30,0.9)" stroke="rgba(212,162,79,0.26)" />
                      <text x="432" y="85" textAnchor="middle" fill="#f5f2eb" fontSize="10.5" fontFamily="monospace">
                        kyc-service
                      </text>

                      <rect x="366" y="102" width="132" height="26" rx="7" fill="rgba(20,35,30,0.9)" stroke="rgba(212,162,79,0.26)" />
                      <text x="432" y="119" textAnchor="middle" fill="#f5f2eb" fontSize="10.5" fontFamily="monospace">
                        fx-rates-service
                      </text>

                      <rect
                        x="8"
                        y="168"
                        width="504"
                        height="58"
                        rx="10"
                        fill="rgba(140, 163, 152, 0.05)"
                        stroke="rgba(140, 163, 152, 0.22)"
                      />
                      <text x="20" y="187" fill="#d4a24f" fontSize="10" fontFamily="monospace" fontWeight="600">
                        EXCLUDED OFF-EDGE SERVICES (NEVER CORRUPT USER SLO)
                      </text>
                      <text x="20" y="209" fill="#8ca398" fontSize="11" fontFamily="monospace">
                        settlement-service  ·  notification-service  ·  fx-rates-cache
                      </text>
                    </svg>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#8ca398]">
                    <span>Filters canary faults, 429 rate-limit shedding &amp; retry amplification</span>
                    <span className="font-mono text-[#e9cfa0]">UTC+6 (BST)</span>
                  </div>
                </div>
              )}

              {showcaseTab === "safety" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {SAFETY_GUARDS.map((guard) => (
                    <div
                      key={guard.id}
                      className="rounded-xl border border-white/[0.08] bg-[#0b1512]/70 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[12.5px] font-semibold text-[#f5f2eb]">
                          {guard.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#d4a24f]">{guard.id}</span>
                      </div>
                      <p className="text-[12px] text-[#8ca398] leading-snug">{guard.detail}</p>
                    </div>
                  ))}
                </div>
              )}

              {showcaseTab === "agent" && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0b1512]/75 p-5 space-y-2.5 font-mono text-[12.5px]">
                    <div className="flex items-center justify-between text-[#e9cfa0]">
                      <span className="flex items-center gap-2 font-semibold">
                        <Terminal className="h-4 w-4 text-[#d4a24f]" />
                        Bounded Agentic Loop (Max 12 Steps)
                      </span>
                      <span className="text-[#8ca398]">Gemini + Rules Fallback</span>
                    </div>
                    <div className="space-y-1.5 text-[#8ca398]">
                      <div>1. <span className="text-[#f5f2eb]">INPUT_GUARD</span> → Scan logs/commits for prompt injection</div>
                      <div>2. <span className="text-[#f5f2eb]">OBSERVE</span> → Call allowlisted metrics, Istio logs &amp; OTel spans</div>
                      <div>3. <span className="text-[#f5f2eb]">EVIDENCE_CHECK</span> → Verify every cited ID exists in store</div>
                      <div>4. <span className="text-[#f5f2eb]">SAFETY_CHAIN</span> → Pass 8 deterministic guards before proposal</div>
                      <div>5. <span className="text-[#f5f2eb]">VERIFY_LOOP</span> → Require cause_removed &amp; symptom_resolved</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[12.5px] text-[#a7d7b8]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#d4a24f]" />
                    <span>Zero unverified claims · Full trajectory persisted in PostgreSQL</span>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 7-Stage Reliability Pipeline */}
          <section id="pipeline" className="scroll-mt-20 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-[#d4a24f]">
                  HOW IT WORKS
                </div>
                <HeroHeadline
                  text="From first warning to confirmed fix"
                  as="h2"
                  pointerRef={pointerRef}
                  reducedMotion={reducedMotion}
                  radius={95}
                  maxLift={2.5}
                  className="font-[family-name:var(--font-serif)] text-[28px] sm:text-[32px] font-medium text-[#f5f2eb] mt-1"
                />
              </div>
              <div className="text-right">
                <span className="block text-[13px] text-[#c5cfc9]">
                  Every problem follows the same 10 tracked stages
                </span>
                <span className="block text-[11px] font-mono text-[#768c81]">
                  Technical name: 10-State Incident Lifecycle · Transactional Outbox Worker
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
              {PIPELINE_STAGES.map((stage) => (
                <div
                  key={stage.step}
                  className="rounded-2xl border border-white/[0.08] bg-[#101d19]/75 backdrop-blur-md p-4 flex flex-col justify-between space-y-3 hover:border-[#d4a24f]/35 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[12px] font-bold text-[#d4a24f]">
                      {stage.step}
                    </span>
                    <Layers className="h-3.5 w-3.5 text-[#8ca398]" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[13.5px] font-semibold text-[#f5f2eb]">{stage.title}</div>
                    <div className="text-[10.5px] font-mono text-[#768c81]">
                      Technical: {stage.techName}
                    </div>
                    <p className="text-[12px] leading-relaxed text-[#8ca398]">{stage.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 6 Core System Capabilities */}
          <section id="capabilities" className="scroll-mt-20 space-y-6">
            <div>
              <div className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-[#d4a24f]">
                WHAT IT DOES
              </div>
              <HeroHeadline
                text="Built to keep payments reliable"
                as="h2"
                pointerRef={pointerRef}
                reducedMotion={reducedMotion}
                radius={95}
                maxLift={2.5}
                className="font-[family-name:var(--font-serif)] text-[28px] sm:text-[32px] font-medium text-[#f5f2eb] mt-1"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  icon: Activity,
                  title: "Honest health tracking",
                  techName: "Technical name: Honest SLI & Burn Accounting",
                  desc: "Counts only problems real customers feel, not test traffic or harmless blips.",
                },
                {
                  icon: Bot,
                  title: "AI investigator with limits",
                  techName: "Technical name: Bounded Gemini AI Investigator",
                  desc: "The AI looks at the evidence, makes a plan, acts, and double-checks, but only with approved tools and always showing proof. If the AI is unavailable, a rule-based backup takes over.",
                },
                {
                  icon: Lock,
                  title: "5 layers of AI protection",
                  techName: "Technical name: 5-Layer Code Guardrails",
                  desc: "Blocks tricked or malicious inputs, enforces strict formats, rejects made-up evidence, and limits how much the AI can do.",
                },
                {
                  icon: ShieldAlert,
                  title: "Safety checks and emergency stop",
                  techName: "Technical name: 8-Guard Safety Chain & Kill Switch",
                  desc: "Won't touch changes a human engineer just made, respects automatic system repairs, limits how much it can change, and one switch instantly puts everything back under manual control.",
                },
                {
                  icon: GitBranch,
                  title: "Safe, no-duplicate fixes",
                  techName: "Technical name: Idempotent GitOps & Outbox Worker",
                  desc: "The same fix is never applied twice, and no step gets lost, even if something crashes midway.",
                },
                {
                  icon: Database,
                  title: "Proof it's really fixed",
                  techName: "Technical name: Two-Part Verification & PIR Learning",
                  desc: "A human can close an incident only after the cause is removed and customers are confirmed healthy. Then a report is written to improve next time.",
                },
              ].map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="rounded-2xl border border-white/[0.08] bg-[#101d19]/75 backdrop-blur-md p-6 space-y-2.5 hover:border-[#d4a24f]/35 transition-colors"
                  >
                    <div className="h-10 w-10 rounded-xl bg-[#d4a24f]/12 border border-[#d4a24f]/30 flex items-center justify-center text-[#e9cfa0]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-[16px] font-semibold text-[#f5f2eb]">{cap.title}</h3>
                    <div className="text-[11px] font-mono text-[#768c81]">{cap.techName}</div>
                    <p className="text-[13.5px] leading-relaxed text-[#8ca398] pt-0.5">{cap.desc}</p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* RBAC Roles & Ready to Operate CTA */}
          <section id="roles" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-8 rounded-2xl border border-white/[0.08] bg-[#101d19]/75 backdrop-blur-md p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                <div>
                  <h2 className="text-[17px] font-semibold text-[#f5f2eb] flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-[#d4a24f]" />
                    Who can do what
                  </h2>
                  <div className="text-[11px] font-mono text-[#768c81] mt-0.5 pl-6">
                    Technical name: Role-Based Access Control (RBAC)
                  </div>
                </div>
                <Link href="/login" className="text-[13px] font-medium text-[#e9cfa0] hover:underline">
                  Sign In by Role →
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[13.5px]">
                {[
                  [
                    "On-call engineer",
                    "SRE On-Call",
                    "Starts test problems, runs the AI investigator, approves routine fixes, and closes incidents.",
                  ],
                  [
                    "Platform engineer",
                    "Platform Engineer (Mesh/GitOps)",
                    "Sets reliability goals, decides how much the system can do on its own, and approves rollbacks.",
                  ],
                  [
                    "Service owner",
                    "Service Owner",
                    "Reviews incidents for their service, confirms or corrects the cause, and writes reports. Cannot make changes.",
                  ],
                  [
                    "Engineering manager",
                    "Engineering Manager",
                    "Gives final approvals, manages automation level, and reviews closed incidents.",
                  ],
                ].map(([roleName, techRole, roleDesc]) => (
                  <div
                    key={roleName}
                    className="rounded-xl border border-white/[0.07] bg-[#0b1512]/65 p-4 space-y-1.5"
                  >
                    <div className="font-semibold text-[#f5f2eb]">{roleName}</div>
                    <div className="text-[10.5px] font-mono text-[#768c81]">
                      Technical name: {techRole}
                    </div>
                    <div className="text-[12.5px] text-[#8ca398] leading-relaxed">{roleDesc}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-[#d4a24f]/35 bg-gradient-to-br from-[#162720]/90 to-[#0e1a16]/95 p-6 flex flex-col justify-between space-y-5 shadow-[0_16px_40px_rgba(0,0,0,0.35)]">
              <div className="space-y-2.5">
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#d4a24f]">
                  GET STARTED
                </div>
                <h3 className="font-[family-name:var(--font-serif)] text-[24px] font-medium text-[#f5f2eb] leading-snug">
                  See it work on Kolapata Pay
                </h3>
                <p className="text-[13.5px] text-[#9eb1a7] leading-relaxed">
                  Sign in with Google, create an operator account with your team role, or use a
                  demo account.
                </p>
              </div>
              <div className="space-y-2.5">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center gap-2 w-full rounded-[10px] bg-[#d4a24f] hover:bg-[#e0af5d] h-11 text-[14px] font-semibold text-[#0b1512] transition-colors"
                >
                  <LogIn className="h-4 w-4" />
                  Sign In / Create Account
                </Link>
                <Link
                  href="/scenarios"
                  className="inline-flex items-center justify-center gap-2 w-full rounded-[10px] border border-white/15 bg-[#15241f]/75 hover:bg-[#1b2e27] h-10 text-[13.5px] font-medium text-[#f5f2eb] transition-colors"
                >
                  <FlaskConical className="h-4 w-4 text-[#d4a24f]" />
                  Browse 18 sample problems (A–R)
                </Link>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Clean Landing Footer */}
      <footer className="relative z-10 border-t border-white/[0.08] bg-[#09120f]/80 backdrop-blur-md">
        <div className="max-w-[1260px] mx-auto px-6 sm:px-10 py-6 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-[#8ca398]">
          <span>CHA-BAGAN OPS AI · Kolapata Pay Service Mesh Reliability</span>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-[#f5f2eb] transition-colors">
              Sign In / Create Account
            </Link>
            <Link href="/scenarios" className="hover:text-[#f5f2eb] transition-colors">
              Scenarios A–R
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
