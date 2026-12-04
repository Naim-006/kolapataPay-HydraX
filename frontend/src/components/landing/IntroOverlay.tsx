"use client";

import React, { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { BrandLeafLogo } from "./BrandLeafLogo";

const SESSION_KEY = "chabagan_intro_seen_v1";
const TITLE_TEXT = "CHA-BAGAN OPS AI";

interface IntroOverlayProps {
  reducedMotion: boolean;
  onComplete: () => void;
}

/**
 * Full-screen motion-graphics intro (~2.2s) shown once per session.
 * Sequence: leaf draw & bloom -> staggered title reveal -> gold sweep line -> split wipe.
 */
export function IntroOverlay({ reducedMotion, onComplete }: IntroOverlayProps) {
  const [phase, setPhase] = useState<"checking" | "playing" | "splitting" | "done">("checking");

  const finish = useCallback(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // ignore storage errors
    }
    setPhase("done");
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SESSION_KEY) === "1";
    } catch {
      seen = false;
    }

    if (reducedMotion || seen) {
      const t = window.setTimeout(() => finish(), 0);
      return () => window.clearTimeout(t);
    }

    const startTimer = window.setTimeout(() => setPhase("playing"), 0);
    const splitTimer = window.setTimeout(() => setPhase("splitting"), 1550);
    const doneTimer = window.setTimeout(() => finish(), 2200);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(splitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [reducedMotion, finish]);

  if (phase === "checking" || phase === "done") {
    return null;
  }

  const isSplitting = phase === "splitting";

  return (
    <AnimatePresence>
      <motion.div
        key="intro-overlay"
        onClick={finish}
        role="button"
        tabIndex={0}
        aria-label="Skip intro animation"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
            finish();
          }
        }}
        className="fixed inset-0 z-50 cursor-pointer select-none overflow-hidden"
      >
        {/* Top wipe panel */}
        <motion.div
          className="absolute inset-x-0 top-0 h-1/2 bg-[#0b1512]"
          initial={{ y: 0 }}
          animate={{ y: isSplitting ? "-100%" : 0 }}
          transition={{ duration: 0.65, ease: [0.77, 0, 0.175, 1] }}
        />

        {/* Bottom wipe panel */}
        <motion.div
          className="absolute inset-x-0 bottom-0 h-1/2 bg-[#0b1512]"
          initial={{ y: 0 }}
          animate={{ y: isSplitting ? "100%" : 0 }}
          transition={{ duration: 0.65, ease: [0.77, 0, 0.175, 1] }}
        />

        {/* Subtle radial gold glow */}
        <motion.div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(circle at 50% 48%, rgba(212, 162, 79, 0.14) 0%, rgba(18, 35, 31, 0) 58%)",
          }}
          animate={{ opacity: isSplitting ? 0 : 1 }}
          transition={{ duration: 0.4 }}
        />

        {/* Centerpiece lockup */}
        <motion.div
          className="relative z-10 h-full w-full flex flex-col items-center justify-center px-6"
          animate={{ opacity: isSplitting ? 0 : 1, scale: isSplitting ? 0.96 : 1 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        >
          <motion.div
            initial={{ scale: 0.82, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="mb-5"
          >
            <BrandLeafLogo
              className="w-16 h-16"
              layoutId={isSplitting ? undefined : "brand-leaf-logo"}
              drawAnimate
            />
          </motion.div>

          {/* Staggered letter reveal */}
          <div className="overflow-hidden py-1">
            <div className="flex flex-wrap justify-center tracking-[0.14em] text-[18px] sm:text-[22px] font-semibold text-[#f5f2eb]">
              {TITLE_TEXT.split("").map((ch, idx) => (
                <motion.span
                  key={`${ch}-${idx}`}
                  initial={{ y: "115%", opacity: 0 }}
                  animate={{ y: "0%", opacity: 1 }}
                  transition={{
                    duration: 0.42,
                    delay: 0.42 + idx * 0.025,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className={ch === " " ? "w-2.5" : "inline-block"}
                >
                  {ch === " " ? "\u00A0" : ch}
                </motion.span>
              ))}
            </div>
          </div>

          {/* Sweeping thin gold line */}
          <div className="mt-3 w-52 sm:w-64 h-[1px] bg-[#d4a24f]/15 overflow-hidden rounded-full">
            <motion.div
              className="h-full w-full bg-gradient-to-r from-transparent via-[#d4a24f] to-transparent"
              initial={{ x: "-100%" }}
              animate={{ x: "100%" }}
              transition={{ duration: 0.75, delay: 0.85, ease: "easeInOut" }}
            />
          </div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.55 }}
            transition={{ delay: 0.9, duration: 0.4 }}
            className="mt-6 text-[11px] font-mono tracking-widest uppercase text-[#8ca398]"
          >
            Click anywhere to skip
          </motion.p>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
