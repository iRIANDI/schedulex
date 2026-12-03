"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";

/**
 * Route-aware, non-blocking spotlight guide.
 * - A step only appears on its own page and only when its target is actually on screen.
 * - The dim layer never swallows clicks, so first-time visitors can use menus right away.
 * - Esc or "Lewati" ends the tour; the help button restarts it without a page reload.
 */

interface Step {
  selector: string;
  i18nKey: string;
  match: (path: string) => boolean;
}

const STEPS: Step[] = [
  { selector: "[data-onboarding='nav-tree']", i18nKey: "step1", match: (p) => p === "/" || p === "/schedule" },
  { selector: "[data-onboarding='skill-tree']", i18nKey: "step2", match: (p) => p === "/tree" },
  { selector: "[data-onboarding='skill-tabs']", i18nKey: "step3", match: (p) => p.startsWith("/skill/") },
  { selector: "[data-onboarding='start-learning']", i18nKey: "step4", match: (p) => p.startsWith("/skill/") },
];

const STORAGE_KEY = "onboarding-completed";
const SEEN_KEY = "onboarding-seen-steps";
export const RESTART_ONBOARDING_EVENT = "schedulex:restart-onboarding";

function stripLocale(path: string) {
  if (path === "/id" || path === "/en") return "/";
  if (path.startsWith("/id/") || path.startsWith("/en/")) return path.slice(3);
  return path || "/";
}

function readSeen(): number[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as number[]) : [];
  } catch {
    return [];
  }
}

function findVisible(selector: string): HTMLElement | null {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
  return (
    nodes.find((n) => {
      const r = n.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }) ?? null
  );
}

const subscribeNoop = () => () => {};

export function SpotlightGuide() {
  const t = useTranslations("onboarding");
  const pathname = stripLocale(usePathname() || "/");
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const [completed, setCompleted] = useState<boolean>(true);
  const [seen, setSeen] = useState<number[]>([]);
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  // Load persisted state once on the client (via a scheduled callback, not a synchronous effect setState)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setCompleted(localStorage.getItem(STORAGE_KEY) === "true");
      setSeen(readSeen());
    }, 0);
    const restart = () => {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SEEN_KEY);
      setSeen([]);
      setCompleted(false);
    };
    window.addEventListener(RESTART_ONBOARDING_EVENT, restart);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener(RESTART_ONBOARDING_EVENT, restart);
    };
  }, []);

  // Pick the first unseen step that belongs to this page and whose target exists,
  // measuring its rect synchronously BEFORE mounting so the tooltip never shifts layout (CLS = 0).
  useEffect(() => {
    if (!isClient || completed) return;
    const timer = window.setTimeout(() => {
      const idx = STEPS.findIndex(
        (s, i) => !seen.includes(i) && s.match(pathname) && findVisible(s.selector)
      );
      if (idx >= 0) {
        const el = findVisible(STEPS[idx].selector);
        setTargetRect(el ? el.getBoundingClientRect() : null);
        setStepIndex(idx);
      } else {
        setStepIndex(null);
        setTargetRect(null);
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [isClient, completed, seen, pathname]);

  const measure = useCallback(() => {
    if (stepIndex === null) return;
    const el = findVisible(STEPS[stepIndex].selector);
    setTargetRect(el ? el.getBoundingClientRect() : null);
  }, [stepIndex]);

  useEffect(() => {
    if (stepIndex === null) return;
    const el = findVisible(STEPS[stepIndex].selector);
    if (el && !el.closest("header, nav[aria-label='Mobile Navigation']")) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const raf = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [stepIndex, measure]);

  const finish = useCallback(() => {
    localStorage.setItem(STORAGE_KEY, "true");
    setCompleted(true);
    setStepIndex(null);
    setTargetRect(null);
  }, []);

  const markSeen = useCallback(() => {
    if (stepIndex === null) return;
    const next = Array.from(new Set([...seen, stepIndex]));
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    setSeen(next);
    setStepIndex(null);
    setTargetRect(null);
    if (next.length >= STEPS.length) finish();
  }, [stepIndex, seen, finish]);

  useEffect(() => {
    if (stepIndex === null || !targetRect) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    tooltipRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey);
  }, [stepIndex, targetRect, finish]);

  if (!isClient || completed || stepIndex === null || !targetRect) return null;

  const isLast = seen.length + 1 >= STEPS.length;
  const tooltipWidth = Math.min(300, window.innerWidth - 32);
  const below = targetRect.bottom + 14;
  const fitsBelow = below + 140 < window.innerHeight;
  const tooltipTop = fitsBelow ? below : Math.max(16, targetRect.top - 154);
  const tooltipLeft = Math.max(16, Math.min(targetRect.left, window.innerWidth - tooltipWidth - 16));

  return (
    <div className="pointer-events-none fixed inset-0 z-[110]">
      <div
        aria-hidden="true"
        className="spotlight-ring absolute left-0 top-0 rounded-[12px] border-2 border-[var(--phase-0-accent)]"
        style={{
          transform: `translate3d(${Math.round(targetRect.left - 6)}px, ${Math.round(targetRect.top - 6)}px, 0)`,
          width: Math.round(targetRect.width + 12),
          height: Math.round(targetRect.height + 12),
        }}
      />

      <div
        ref={tooltipRef}
        role="dialog"
        aria-modal="false"
        aria-label={t(STEPS[stepIndex].i18nKey)}
        tabIndex={-1}
        className="pointer-events-auto absolute left-0 top-0 rounded-[12px] border border-[var(--phase-0-border)] bg-popover p-4 shadow-2xl outline-none"
        style={{
          transform: `translate3d(${Math.round(tooltipLeft)}px, ${Math.round(tooltipTop)}px, 0)`,
          width: tooltipWidth,
        }}
      >
        <div className="flex items-start gap-2">
          <p className="flex-1 text-sm leading-relaxed text-foreground">{t(STEPS[stepIndex].i18nKey)}</p>
          <button
            type="button"
            onClick={finish}
            aria-label={t("skip")}
            className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {Math.min(seen.length + 1, STEPS.length)} {t("stepOf")} {STEPS.length}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={finish}
              className="cursor-pointer rounded-[8px] px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              {t("skip")}
            </button>
            <button
              type="button"
              onClick={isLast ? finish : markSeen}
              className="cursor-pointer rounded-[8px] bg-[var(--phase-0-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {isLast ? t("finish") : t("next")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function resetOnboarding() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(RESTART_ONBOARDING_EVENT));
}
