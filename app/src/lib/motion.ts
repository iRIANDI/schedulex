"use client";

import { useEffect } from "react";
import type { RefObject } from "react";
import { animate, createScope, stagger } from "animejs";

export type MotionMode = "dynamic" | "calm";
const MOTION_STORAGE_KEY = "schedulex:motion-mode";
export const MOTION_MODE_EVENT = "schedulex:motion-mode-changed";

export function getMotionMode(): MotionMode {
  if (typeof window === "undefined") return "dynamic";
  try {
    return localStorage.getItem(MOTION_STORAGE_KEY) === "calm" ? "calm" : "dynamic";
  } catch {
    return "dynamic";
  }
}

export function setMotionMode(mode: MotionMode) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MOTION_STORAGE_KEY, mode);
    document.documentElement.dataset.motion = mode;
    window.dispatchEvent(new CustomEvent(MOTION_MODE_EVENT, { detail: mode }));
  } catch {
    // Ignore storage errors
  }
}

export function shouldReduceMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  return getMotionMode() === "calm";
}

/**
 * Hallmark Floor #2 & #7 compliant Anime.js v4 staggered entrance hook.
 * Animates ONLY GPU-composited `transform` and `opacity`, scopes to `rootRef`,
 * auto-reverts on unmount, and respects `(prefers-reduced-motion: reduce)` + Calm Motion mode.
 */
export function useStaggerEntrance(
  rootRef: RefObject<HTMLElement | null>,
  selector: string,
  deps: readonly unknown[] = [],
  options?: { staggerMs?: number; duration?: number; y?: number }
) {
  const staggerMs = options?.staggerMs ?? 34;
  const duration = options?.duration ?? 420;
  const y = options?.y ?? 10;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (getMotionMode() === "calm") return;

    const scope = createScope({
      root,
      mediaQueries: {
        reduceMotion: "(prefers-reduced-motion: reduce)",
      },
    }).add((self) => {
      if (self?.matches?.reduceMotion) return;
      const targets = root.querySelectorAll(selector);
      if (!targets.length) return;
      animate(targets, {
        opacity: [0, 1],
        translateY: [y, 0],
        delay: stagger(staggerMs),
        duration,
        ease: "outExpo",
      });
    });

    return () => {
      scope.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootRef, selector, staggerMs, duration, y, ...deps]);
}

/**
 * Imperative crisp entrance for newly opened modals, drawers, or panels.
 * Respects `prefers-reduced-motion` and Calm Motion mode.
 */
export function animateSurfaceEntrance(el: HTMLElement | null) {
  if (!el || shouldReduceMotion()) return;
  animate(el, {
    opacity: [0, 1],
    scale: [0.97, 1],
    translateY: [8, 0],
    duration: 240,
    ease: "outExpo",
  });
}

/**
 * Subtle tactile micro-pop when toggling completion or applying bulk updates.
 */
export function animateTactilePop(el: HTMLElement | null) {
  if (!el || shouldReduceMotion()) return;
  animate(el, {
    scale: [0.96, 1.02, 1],
    duration: 280,
    ease: "outBack(1.8)",
  });
}

/**
 * Numeric counter animation for Backend Admin KPI cards.
 */
export function animateCountUp(
  el: HTMLElement | null,
  targetValue: number,
  duration = 560
) {
  if (!el || shouldReduceMotion()) {
    if (el) el.textContent = String(targetValue);
    return;
  }
  const obj = { val: 0 };
  animate(obj, {
    val: targetValue,
    duration,
    ease: "outExpo",
    onUpdate: () => {
      el.textContent = String(Math.round(obj.val));
    },
  });
}
