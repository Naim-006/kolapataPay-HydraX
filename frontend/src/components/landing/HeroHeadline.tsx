"use client";

import React, { useEffect, useRef } from "react";
import type { PointerState } from "./use-landing-env";

interface HeroHeadlineProps {
  text: string;
  as?: "h1" | "h2" | "h3" | "p" | "span";
  className?: string;
  letterClassName?: string;
  pointerRef: React.MutableRefObject<PointerState>;
  reducedMotion: boolean;
  radius?: number;
  maxLift?: number;
}

/**
 * Splits text into accessible per-letter spans with a light, 60fps cursor-proximity
 * ripple (subtle lift, tiny scale-up, and warm gold glow).
 */
export function HeroHeadline({
  text,
  as: Tag = "h1",
  className = "",
  letterClassName = "",
  pointerRef,
  reducedMotion,
  radius = 115,
  maxLift = 4.5,
}: HeroHeadlineProps) {
  const spansRef = useRef<(HTMLSpanElement | null)[]>([]);
  const centersRef = useRef<{ x: number; y: number }[]>([]);
  const currentRef = useRef<Float32Array>(new Float32Array(0));

  useEffect(() => {
    if (reducedMotion) return;

    const spans = spansRef.current;
    const count = spans.length;
    if (count === 0) return;

    currentRef.current = new Float32Array(count * 3); // [dx, dy, influence]

    const measure = () => {
      centersRef.current = spans.map((el) => {
        if (!el) return { x: -9999, y: -9999 };
        const rect = el.getBoundingClientRect();
        return {
          x: rect.left + rect.width * 0.5,
          y: rect.top + rect.height * 0.5,
        };
      });
    };

    measure();
    window.addEventListener("resize", measure, { passive: true });
    window.addEventListener("scroll", measure, { passive: true });

    let rafId = 0;

    const tick = () => {
      rafId = window.requestAnimationFrame(tick);
      const ptr = pointerRef.current;
      if (ptr.isHidden || ptr.isTouch) return;

      const cur = currentRef.current;
      const centers = centersRef.current;

      for (let i = 0; i < count; i++) {
        const el = spans[i];
        const center = centers[i];
        if (!el || !center) continue;

        let targetDx = 0;
        let targetDy = 0;
        let targetInf = 0;

        if (ptr.active) {
          const dx = center.x - ptr.x;
          const dy = center.y - ptr.y;
          const dist = Math.hypot(dx, dy);

          if (dist < radius) {
            const inf = Math.pow(1 - dist / radius, 2);
            targetInf = inf;
            const norm = dist > 0.5 ? 1 / dist : 0;
            targetDx = dx * norm * inf * 2.5;
            targetDy = -inf * maxLift + dy * norm * inf * 1.2;
          }
        }

        const idx = i * 3;
        cur[idx] += (targetDx - cur[idx]) * 0.16;
        cur[idx + 1] += (targetDy - cur[idx + 1]) * 0.16;
        cur[idx + 2] += (targetInf - cur[idx + 2]) * 0.16;

        const inf = cur[idx + 2];
        if (inf > 0.004 || Math.abs(cur[idx]) > 0.01 || Math.abs(cur[idx + 1]) > 0.01) {
          const scale = 1 + inf * 0.085;
          el.style.transform = `translate3d(${cur[idx].toFixed(2)}px, ${cur[idx + 1].toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
          el.style.textShadow =
            inf > 0.05
              ? `0 0 ${(inf * 18).toFixed(1)}px rgba(212, 162, 79, ${(inf * 0.55).toFixed(2)})`
              : "none";
          el.style.filter = inf > 0.08 ? `brightness(${(1 + inf * 0.15).toFixed(2)})` : "none";
        } else if (el.style.transform !== "") {
          el.style.transform = "";
          el.style.textShadow = "";
          el.style.filter = "";
        }
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [pointerRef, reducedMotion, radius, maxLift, text]);

  const words = text.split(" ");
  let charCursor = 0;

  return (
    <Tag aria-label={text} className={className}>
      {words.map((word, wIdx) => (
        <React.Fragment key={`${word}-${wIdx}`}>
          <span className="inline-block whitespace-nowrap" aria-hidden="true">
            {word.split("").map((char) => {
              const i = charCursor++;
              return (
                <span
                  key={i}
                  ref={(el) => {
                    spansRef.current[i] = el;
                  }}
                  className={`inline-block will-change-transform ${letterClassName}`}
                >
                  {char}
                </span>
              );
            })}
          </span>
          {wIdx < words.length - 1 ? " " : null}
        </React.Fragment>
      ))}
    </Tag>
  );
}
