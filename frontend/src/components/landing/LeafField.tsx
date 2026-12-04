"use client";

import React, { useEffect, useRef } from "react";
import type { PointerState } from "./use-landing-env";

interface LeafSpec {
  id: number;
  xPct: number;
  yPct: number;
  size: number;
  depth: number; // 0.25 (far) -> 1.0 (near)
  baseRot: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase: number;
  blur: number;
  opacity: number;
  tone: "gold" | "sage";
}

const LEAVES: LeafSpec[] = [
  { id: 1, xPct: 8, yPct: 18, size: 34, depth: 0.35, baseRot: -25, ampX: 14, ampY: 18, speed: 0.42, phase: 0.2, blur: 0, opacity: 0.24, tone: "sage" },
  { id: 2, xPct: 18, yPct: 68, size: 52, depth: 0.75, baseRot: 32, ampX: 20, ampY: 24, speed: 0.34, phase: 1.4, blur: 2, opacity: 0.22, tone: "gold" },
  { id: 3, xPct: 27, yPct: 30, size: 24, depth: 0.28, baseRot: 14, ampX: 11, ampY: 14, speed: 0.5, phase: 2.3, blur: 0, opacity: 0.2, tone: "sage" },
  { id: 4, xPct: 38, yPct: 82, size: 42, depth: 0.55, baseRot: -48, ampX: 16, ampY: 20, speed: 0.38, phase: 3.1, blur: 1, opacity: 0.22, tone: "sage" },
  { id: 5, xPct: 47, yPct: 14, size: 28, depth: 0.32, baseRot: 55, ampX: 13, ampY: 16, speed: 0.46, phase: 0.8, blur: 0, opacity: 0.2, tone: "gold" },
  { id: 6, xPct: 56, yPct: 54, size: 64, depth: 0.9, baseRot: -16, ampX: 24, ampY: 28, speed: 0.28, phase: 4.0, blur: 3.5, opacity: 0.18, tone: "gold" },
  { id: 7, xPct: 64, yPct: 24, size: 36, depth: 0.45, baseRot: 28, ampX: 15, ampY: 19, speed: 0.4, phase: 2.7, blur: 0.5, opacity: 0.26, tone: "gold" },
  { id: 8, xPct: 73, yPct: 72, size: 48, depth: 0.68, baseRot: -38, ampX: 18, ampY: 22, speed: 0.36, phase: 5.1, blur: 1.5, opacity: 0.22, tone: "sage" },
  { id: 9, xPct: 82, yPct: 38, size: 30, depth: 0.4, baseRot: 72, ampX: 12, ampY: 15, speed: 0.48, phase: 1.9, blur: 0, opacity: 0.25, tone: "gold" },
  { id: 10, xPct: 90, yPct: 18, size: 58, depth: 0.85, baseRot: -52, ampX: 22, ampY: 25, speed: 0.31, phase: 3.6, blur: 2.8, opacity: 0.2, tone: "gold" },
  { id: 11, xPct: 92, yPct: 62, size: 32, depth: 0.38, baseRot: 18, ampX: 14, ampY: 18, speed: 0.44, phase: 0.5, blur: 0, opacity: 0.22, tone: "sage" },
  { id: 12, xPct: 12, yPct: 45, size: 60, depth: 0.92, baseRot: 44, ampX: 22, ampY: 26, speed: 0.3, phase: 4.7, blur: 3.5, opacity: 0.16, tone: "sage" },
  { id: 13, xPct: 44, yPct: 42, size: 22, depth: 0.24, baseRot: -12, ampX: 10, ampY: 12, speed: 0.55, phase: 2.1, blur: 0, opacity: 0.18, tone: "gold" },
  { id: 14, xPct: 69, yPct: 86, size: 38, depth: 0.5, baseRot: 62, ampX: 16, ampY: 18, speed: 0.39, phase: 5.6, blur: 0.8, opacity: 0.21, tone: "sage" },
  { id: 15, xPct: 24, yPct: 90, size: 46, depth: 0.72, baseRot: -20, ampX: 18, ampY: 20, speed: 0.35, phase: 1.1, blur: 2, opacity: 0.19, tone: "gold" },
];

interface LeafFieldProps {
  pointerRef: React.MutableRefObject<PointerState>;
  reducedMotion: boolean;
}

/**
 * Floating tea-leaf field + corner botanical line-art silhouettes.
 * Uses a single rAF loop with sine drift, depth parallax, and soft cursor repel.
 */
export function LeafField({ pointerRef, reducedMotion }: LeafFieldProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const leafElsRef = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (reducedMotion) return;

    let rafId = 0;
    const count = LEAVES.length;
    const rx = new Float32Array(count);
    const ry = new Float32Array(count);
    const rRot = new Float32Array(count);
    const vx = new Float32Array(count);
    const vy = new Float32Array(count);

    const startTime = performance.now();

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);

      const ptr = pointerRef.current;
      if (ptr.isHidden) return;

      const t = (now - startTime) * 0.001;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;

      const normX = ptr.active ? (ptr.x / vw - 0.5) * 2 : 0;
      const normY = ptr.active ? (ptr.y / vh - 0.5) * 2 : 0;

      for (let i = 0; i < count; i++) {
        const spec = LEAVES[i];
        const el = leafElsRef.current[i];
        if (!el) continue;

        // Gentle sine-based breeze drift
        const driftX = Math.sin(t * spec.speed + spec.phase) * spec.ampX;
        const driftY = Math.cos(t * spec.speed * 0.82 + spec.phase * 1.3) * spec.ampY;
        const driftRot = Math.sin(t * spec.speed * 0.65 + spec.phase) * 9;

        // Depth-weighted parallax
        const parallaxX = normX * spec.depth * -22;
        const parallaxY = normY * spec.depth * -16;

        // Soft cursor repel
        if (ptr.active && !ptr.isTouch) {
          const baseX = (spec.xPct / 100) * vw + driftX + parallaxX;
          const baseY = (spec.yPct / 100) * vh + driftY + parallaxY;
          const dx = baseX - ptr.x;
          const dy = baseY - ptr.y;
          const dist = Math.hypot(dx, dy);
          const radius = 155;

          if (dist < radius && dist > 1) {
            const force = Math.pow(1 - dist / radius, 2) * (1.8 + spec.depth * 1.4);
            vx[i] += (dx / dist) * force;
            vy[i] += (dy / dist) * force;
          }
        }

        // Spring back + damping
        vx[i] = vx[i] * 0.88 - rx[i] * 0.045;
        vy[i] = vy[i] * 0.88 - ry[i] * 0.045;
        rx[i] += vx[i];
        ry[i] += vy[i];
        rRot[i] += ((vx[i] * 1.6 - rRot[i]) * 0.12);

        const tx = driftX + parallaxX + rx[i];
        const ty = driftY + parallaxY + ry[i];
        const rot = spec.baseRot + driftRot + rRot[i];

        el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [pointerRef, reducedMotion]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-[2]"
    >
      {/* Faint line-art tea-leaf silhouettes in corners (matching reference #1) */}
      <svg
        viewBox="0 0 360 360"
        fill="none"
        className="absolute -bottom-10 -left-10 w-[340px] sm:w-[440px] h-auto text-[#8ca398] opacity-[0.13]"
      >
        <path
          d="M30 340 C75 260, 120 190, 195 110"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <path
          d="M110 245 C65 215, 42 170, 52 115 C105 135, 130 185, 110 245 Z"
          stroke="currentColor"
          strokeWidth="1.2"
          fill="currentColor"
          fillOpacity="0.16"
        />
        <path
          d="M145 205 C195 190, 240 160, 265 110 C215 112, 170 148, 145 205 Z"
          stroke="currentColor"
          strokeWidth="1.2"
          fill="currentColor"
          fillOpacity="0.14"
        />
        <path
          d="M185 130 C192 85, 222 50, 270 34 C258 84, 232 115, 185 130 Z"
          stroke="currentColor"
          strokeWidth="1.2"
          fill="currentColor"
          fillOpacity="0.12"
        />
      </svg>

      <svg
        viewBox="0 0 360 360"
        fill="none"
        className="absolute top-12 -right-8 w-[320px] sm:w-[420px] h-auto text-[#c9a066] opacity-[0.14]"
      >
        <path
          d="M320 330 C270 250, 225 180, 150 95"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <path
          d="M245 230 C295 200, 320 155, 305 100 C255 120, 225 170, 245 230 Z"
          stroke="currentColor"
          strokeWidth="1.2"
          fill="currentColor"
          fillOpacity="0.14"
        />
        <path
          d="M205 175 C155 162, 115 135, 92 85 C140 88, 182 122, 205 175 Z"
          stroke="currentColor"
          strokeWidth="1.2"
          fill="currentColor"
          fillOpacity="0.12"
        />
      </svg>

      {/* Depth-layered drifting tea leaves */}
      {LEAVES.map((leaf, idx) => (
        <div
          key={leaf.id}
          ref={(el) => {
            leafElsRef.current[idx] = el;
          }}
          style={{
            left: `${leaf.xPct}%`,
            top: `${leaf.yPct}%`,
            width: `${leaf.size}px`,
            height: `${leaf.size * 1.35}px`,
            opacity: leaf.opacity,
            filter: leaf.blur > 0 ? `blur(${leaf.blur}px)` : undefined,
            transform: `translate3d(0,0,0) rotate(${leaf.baseRot}deg)`,
            willChange: "transform",
          }}
          className="absolute"
        >
          <svg
            viewBox="0 0 48 64"
            fill="none"
            className="w-full h-full"
          >
            <path
              d="M24 58 C10 46, 6 28, 12 10 C18 4, 24 2, 24 2 C24 2, 30 4, 36 10 C42 28, 38 46, 24 58 Z"
              fill={leaf.tone === "gold" ? "#d4a24f" : "#6f9282"}
              fillOpacity="0.65"
              stroke={leaf.tone === "gold" ? "#e9cfa0" : "#9db8ab"}
              strokeOpacity="0.55"
              strokeWidth="1"
            />
            <path
              d="M24 56 C24 40, 24 22, 24 6"
              stroke="#0b1512"
              strokeOpacity="0.45"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <path
              d="M24 40 L15 32 M24 30 L16 22 M24 36 L33 28 M24 24 L32 17"
              stroke="#0b1512"
              strokeOpacity="0.3"
              strokeWidth="0.8"
              strokeLinecap="round"
            />
          </svg>
        </div>
      ))}
    </div>
  );
}
