"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface MeshWorkflowCardProps {
  reducedMotion: boolean;
}

type StageIndex = 0 | 1 | 2;

const FOOTER_STAGES = [
  "Find the cause",
  "Pass 8 safety checks",
  "Confirm it's fixed",
] as const;

/**
 * Hero right glassmorphism card matching reference image #1:
 * EDGE SLI | 99.9% SLO + glowing dot
 * Node graph: gateway-edge -> payments-api -> {ledger-service, kyc-service, fx-rates-service}
 * Continuous gold pulse loop, synced footer stages, and periodic ~8s simulated incident.
 */
export function MeshWorkflowCard({ reducedMotion }: MeshWorkflowCardProps) {
  const [stage, setStage] = useState<StageIndex>(0);
  const [activeTier, setActiveTier] = useState<0 | 1 | 2>(0); // 0=gateway, 1=payments, 2=downstream
  const [incidentActive, setIncidentActive] = useState(false);

  useEffect(() => {
    if (reducedMotion) return;

    let isHidden = document.hidden;
    const onVis = () => {
      isHidden = document.hidden;
    };
    document.addEventListener("visibilitychange", onVis);

    let tick = 0;
    const interval = window.setInterval(() => {
      if (isHidden) return;
      tick += 1;

      // Cycle pulse tier & footer stage every 1.4s
      const nextStage = (tick % 3) as StageIndex;
      setStage(nextStage);
      setActiveTier(nextStage);

      // Simulate brief ~2.8s incident every ~8.4s (every 6 ticks)
      const cyclePos = tick % 6;
      setIncidentActive(cyclePos === 3 || cyclePos === 4);
    }, 1400);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reducedMotion]);

  const nodeStyle = (tier: number, isAmber = false) => {
    const lit = !reducedMotion && activeTier === tier;
    if (isAmber) {
      return "border-[#e59838]/85 bg-[#2a1d12]/85 text-[#fbd38d] shadow-[0_0_22px_rgba(229,152,56,0.38)]";
    }
    if (lit) {
      return "border-[#d4a24f]/75 bg-[#192b24]/90 text-[#f5f2eb] shadow-[0_0_20px_rgba(212,162,79,0.28)]";
    }
    return "border-[#d4a24f]/25 bg-[#14231e]/85 text-[#d7dfd9] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]";
  };

  return (
    <div className="relative rounded-2xl border border-[#d4a24f]/30 bg-[#101c18]/72 backdrop-blur-xl shadow-[0_28px_70px_rgba(0,0,0,0.58)] overflow-hidden">
      {/* Subtle top inner sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl"
        style={{
          background:
            "linear-gradient(145deg, rgba(255,255,255,0.06) 0%, rgba(212,162,79,0.03) 35%, transparent 70%)",
        }}
      />

      {/* Card Header */}
      <div className="relative z-10 flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-white/[0.08] bg-[#16231e]/55">
        <div className="font-mono text-[12px] tracking-[0.12em] text-[#c5cfc9]">
          LIVE CUSTOMER HEALTH <span className="text-[#6e8277] mx-1.5">|</span> 99.9% GOAL
        </div>
        <div className="flex items-center gap-2">
          {incidentActive && (
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#f3b05a]">
              Recovering
            </span>
          )}
          <span
            aria-label={incidentActive ? "Simulated incident active" : "Edge SLI healthy"}
            className={cn(
              "h-2.5 w-2.5 rounded-full transition-all duration-300",
              incidentActive
                ? "bg-[#e59838] shadow-[0_0_14px_rgba(229,152,56,0.95)] scale-110"
                : "bg-[#e5c07b] shadow-[0_0_12px_rgba(229,192,123,0.85)]",
              !reducedMotion && "animate-pulse"
            )}
          />
        </div>
      </div>

      {/* Node Graph Canvas */}
      <div className="relative z-10 px-4 sm:px-6 py-7 sm:py-9">
        <div className="relative w-full aspect-[460/230] min-h-[210px]">
          {/* Curved Gold Connector Lines + Traveling Pulse */}
          <svg
            viewBox="0 0 460 230"
            fill="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="mesh-gold-line" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#9c7331" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#e6c27a" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#9c7331" stopOpacity="0.55" />
              </linearGradient>
              <filter id="mesh-pulse-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* gateway-edge -> payments-api */}
            <path
              id="path-gw-pay"
              d="M 118 115 L 168 115"
              stroke="url(#mesh-gold-line)"
              strokeWidth="1.35"
            />

            {/* payments-api -> ledger-service */}
            <path
              id="path-pay-ledger"
              d="M 272 115 C 306 115, 310 46, 344 46"
              stroke={incidentActive ? "#e59838" : "url(#mesh-gold-line)"}
              strokeWidth="1.35"
              className="transition-colors duration-300"
            />

            {/* payments-api -> kyc-service */}
            <path
              id="path-pay-kyc"
              d="M 272 115 L 344 115"
              stroke="url(#mesh-gold-line)"
              strokeWidth="1.35"
            />

            {/* payments-api -> fx-rates-service */}
            <path
              id="path-pay-fx"
              d="M 272 115 C 306 115, 310 184, 344 184"
              stroke="url(#mesh-gold-line)"
              strokeWidth="1.35"
            />

            {/* Animated gold pulses */}
            {!reducedMotion && (
              <>
                <circle r="3" fill="#f3d28f" filter="url(#mesh-pulse-glow)">
                  <animateMotion dur="2.8s" repeatCount="indefinite" path="M 118 115 L 168 115" />
                </circle>
                <circle r="3" fill={incidentActive ? "#f59e0b" : "#f3d28f"} filter="url(#mesh-pulse-glow)">
                  <animateMotion dur="2.8s" begin="0.7s" repeatCount="indefinite" path="M 272 115 C 306 115, 310 46, 344 46" />
                </circle>
                <circle r="3" fill="#f3d28f" filter="url(#mesh-pulse-glow)">
                  <animateMotion dur="2.8s" begin="0.85s" repeatCount="indefinite" path="M 272 115 L 344 115" />
                </circle>
                <circle r="3" fill="#f3d28f" filter="url(#mesh-pulse-glow)">
                  <animateMotion dur="2.8s" begin="1.0s" repeatCount="indefinite" path="M 272 115 C 306 115, 310 184, 344 184" />
                </circle>
              </>
            )}
          </svg>

          {/* Pill Nodes positioned to match SVG coordinates */}
          {/* gateway-edge */}
          <div
            style={{ left: "1%", top: "50%", transform: "translateY(-50%)" }}
            className={cn(
              "absolute w-[25%] py-2 px-2 rounded-full border text-center font-mono text-[10.5px] sm:text-[11.5px] transition-all duration-300 truncate",
              nodeStyle(0)
            )}
          >
            gateway-edge
          </div>

          {/* payments-api */}
          <div
            style={{ left: "36%", top: "50%", transform: "translateY(-50%)" }}
            className={cn(
              "absolute w-[24%] py-2 px-2 rounded-full border text-center font-mono text-[10.5px] sm:text-[11.5px] transition-all duration-300 truncate",
              nodeStyle(1)
            )}
          >
            payments-api
          </div>

          {/* ledger-service */}
          <div
            style={{ right: "1%", top: "20%", transform: "translateY(-50%)" }}
            className={cn(
              "absolute w-[27%] py-2 px-2 rounded-full border text-center font-mono text-[10.5px] sm:text-[11.5px] transition-all duration-300 truncate",
              nodeStyle(2, incidentActive)
            )}
          >
            ledger-service
          </div>

          {/* kyc-service */}
          <div
            style={{ right: "1%", top: "50%", transform: "translateY(-50%)" }}
            className={cn(
              "absolute w-[27%] py-2 px-2 rounded-full border text-center font-mono text-[10.5px] sm:text-[11.5px] transition-all duration-300 truncate",
              nodeStyle(2)
            )}
          >
            kyc-service
          </div>

          {/* fx-rates-service */}
          <div
            style={{ right: "1%", top: "80%", transform: "translateY(-50%)" }}
            className={cn(
              "absolute w-[27%] py-2 px-2 rounded-full border text-center font-mono text-[10.5px] sm:text-[11.5px] transition-all duration-300 truncate",
              nodeStyle(2)
            )}
          >
            fx-rates-service
          </div>
        </div>
        <p className="mt-3 text-center text-[11.5px] text-[#8ca398]">
          Each box is a part of the payment system. A glowing pulse shows a request travelling through it.
        </p>
      </div>

      {/* Card Footer */}
      <div className="relative z-10 px-4 sm:px-6 py-3.5 border-t border-white/[0.08] bg-[#0d1714]/60 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11.5px] sm:text-[12px]">
        {FOOTER_STAGES.map((label, idx) => {
          const isCurrent = !reducedMotion && stage === idx;
          return (
            <React.Fragment key={label}>
              <span
                className={cn(
                  "transition-colors duration-300",
                  isCurrent ? "text-[#e9cfa0] font-medium" : "text-[#8ca398]"
                )}
              >
                {label}
              </span>
              {idx < FOOTER_STAGES.length - 1 && (
                <span className="text-[#d4a24f]/60" aria-hidden="true">
                  →
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
