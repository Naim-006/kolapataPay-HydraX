"use client";

import React from "react";
import { motion } from "framer-motion";

interface BrandLeafLogoProps {
  className?: string;
  layoutId?: string;
  drawAnimate?: boolean;
}

/**
 * Gold two-leaf logo matching the target hero design.
 * Supports Framer Motion shared-layoutId transition from IntroOverlay -> Navbar.
 */
export function BrandLeafLogo({
  className = "w-8 h-8",
  layoutId,
  drawAnimate = false,
}: BrandLeafLogoProps) {
  const Wrapper = layoutId ? motion.div : "div";

  return (
    <Wrapper
      {...(layoutId ? { layoutId } : {})}
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-[0_2px_10px_rgba(212,162,79,0.28)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="brand-leaf-gold-a" x1="6" y1="6" x2="26" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E9CFA0" />
            <stop offset="55%" stopColor="#D4A24F" />
            <stop offset="100%" stopColor="#9C7331" />
          </linearGradient>
          <linearGradient id="brand-leaf-gold-b" x1="18" y1="10" x2="35" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#DFBA76" />
            <stop offset="100%" stopColor="#8E672B" />
          </linearGradient>
        </defs>

        {/* Left larger tea leaf */}
        <motion.path
          d="M19 34C11 30 6.5 21.5 7 10.5C16.5 11.5 22.5 18 22 30.5"
          fill="url(#brand-leaf-gold-a)"
          stroke="#E9CFA0"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={drawAnimate ? { pathLength: 0, fillOpacity: 0 } : false}
          animate={drawAnimate ? { pathLength: 1, fillOpacity: 0.95 } : { fillOpacity: 0.95 }}
          transition={drawAnimate ? { duration: 0.75, ease: "easeInOut" } : undefined}
        />
        <motion.path
          d="M19 34C15.5 25.5 12 18.5 9.5 13"
          stroke="#12231F"
          strokeOpacity="0.65"
          strokeWidth="1.15"
          strokeLinecap="round"
          initial={drawAnimate ? { pathLength: 0 } : false}
          animate={drawAnimate ? { pathLength: 1 } : undefined}
          transition={drawAnimate ? { duration: 0.5, delay: 0.35 } : undefined}
        />

        {/* Right smaller tea leaf */}
        <motion.path
          d="M21 33.5C22.5 23 27 16 34.5 13C34.5 22.5 29.5 29.5 21 33.5Z"
          fill="url(#brand-leaf-gold-b)"
          stroke="#E9CFA0"
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={drawAnimate ? { pathLength: 0, fillOpacity: 0 } : false}
          animate={drawAnimate ? { pathLength: 1, fillOpacity: 0.92 } : undefined}
          transition={drawAnimate ? { duration: 0.7, delay: 0.15, ease: "easeInOut" } : undefined}
        />
        <motion.path
          d="M21.5 32.5C25.5 26 29 20.5 32 16"
          stroke="#12231F"
          strokeOpacity="0.6"
          strokeWidth="1.1"
          strokeLinecap="round"
          initial={drawAnimate ? { pathLength: 0 } : false}
          animate={drawAnimate ? { pathLength: 1 } : undefined}
          transition={drawAnimate ? { duration: 0.45, delay: 0.45 } : undefined}
        />
      </svg>
    </Wrapper>
  );
}
