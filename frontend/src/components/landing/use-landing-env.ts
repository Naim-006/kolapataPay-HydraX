"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

export interface PointerState {
  x: number;
  y: number;
  active: boolean;
  isTouch: boolean;
  isHidden: boolean;
}

const subscribeReducedMotion = (callback: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
};

const getReducedMotionSnapshot = () => {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
};

/**
 * Tracks prefers-reduced-motion safely across SSR and client updates.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
}

/**
 * Single shared mousemove + visibilitychange listener stored in a mutable ref
 * so rAF physics loops can read cursor coordinates at 60fps without re-renders.
 */
export function useSharedPointerRef(disabled: boolean) {
  const ref = useRef<PointerState>({
    x: -9999,
    y: -9999,
    active: false,
    isTouch: false,
    isHidden: false,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const isCoarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
    ref.current.isTouch = isCoarse;
    ref.current.isHidden = document.hidden;

    const onVisibility = () => {
      ref.current.isHidden = document.hidden;
    };
    document.addEventListener("visibilitychange", onVisibility);

    if (disabled || isCoarse) {
      return () => {
        document.removeEventListener("visibilitychange", onVisibility);
      };
    }

    const onMouseMove = (e: MouseEvent) => {
      ref.current.x = e.clientX;
      ref.current.y = e.clientY;
      ref.current.active = true;
    };

    const onMouseLeave = () => {
      ref.current.active = false;
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseleave", onMouseLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [disabled]);

  return ref;
}
