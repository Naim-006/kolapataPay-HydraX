"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface GlassOverlayProps {
  className?: string;
}

/**
 * Frosted-glass overlay panel inspired by reference image #4:
 * sits over part of the floating leaf field so leaves pass behind it
 * and appear refracted/blurred through the translucent surface.
 */
export function GlassOverlay({ className }: GlassOverlayProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-x-0 top-16 mx-auto max-w-[1320px] h-[610px] px-4 sm:px-8 z-[4]",
        className
      )}
    >
      <div
        className="w-full h-full rounded-[28px] border border-white/[0.08] shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
        style={{
          background:
            "linear-gradient(135deg, rgba(255,255,255,0.045) 0%, rgba(18,35,31,0.22) 48%, rgba(201,160,102,0.04) 100%)",
          backdropFilter: "blur(14px) saturate(115%)",
          WebkitBackdropFilter: "blur(14px) saturate(115%)",
          maskImage:
            "radial-gradient(ellipse 92% 88% at 52% 48%, black 58%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 92% 88% at 52% 48%, black 58%, transparent 100%)",
        }}
      />
    </div>
  );
}
