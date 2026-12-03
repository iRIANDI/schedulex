"use client";

/**
 * Ledger Toasts — the signature notification system of Human Skill Tree.
 *
 * Every CRUD outcome is written as a "ledger slip": a hairline rail on top that drains
 * (the timer you can see), a stroke-drawn glyph that inks itself in, and kind-specific
 * anatomy borrowed from the Astryx Toast spec (uniqueID + collision overwrite, endContent
 * actions, dismiss reasons, swipe to dismiss):
 *
 *   created  — check glyph, optional schedule-category tint on the rail
 *   updated  — pen glyph + a before/after diff line in tabular mono
 *   deleted  — trash glyph + Undo, rail drains the undo window
 *   restored — return glyph (fired automatically after Undo)
 *   synced   — two-arc glyph for cloud / Sheets / import results
 *   reward   — star glyph + XP figure: the one bright moment
 *   progress — inking ring, resolved in place by notify.promise()
 *   error    — triangle glyph + Retry, announced assertively
 *   info     — neutral note
 *
 * Timing is driven by the rail's own CSS animation, so hovering, focusing or hiding the tab
 * pauses the countdown for free. Hallmark floor: tokens only, transform/opacity only,
 * reduced-motion fallback, focus-visible on every control.
 */

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, X } from "lucide-react";

export type ToastKind =
  | "created"
  | "updated"
  | "deleted"
  | "restored"
  | "synced"
  | "reward"
  | "progress"
  | "error"
  | "info";

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface ToastInput {
  /** Astryx-style uniqueID: a toast with the same id is overwritten in place instead of stacked. */
  id?: string;
  kind?: ToastKind;
  title: string;
  description?: string;
  /** A before/after pair, shown as a tabular diff line (updated toasts). */
  diff?: { from: string; to: string };
  /** XP awarded, shown as the toast's bright figure (reward toasts). */
  xp?: number;
  /** Schedule category key (math, music…) to tint the rail with that domain's accent. */
  category?: string;
  action?: ToastAction;
  /** Delete toasts: restores the record. A "restored" toast follows automatically. */
  onUndo?: () => void | Promise<void>;
  restoredTitle?: string;
  /** Error toasts: one-click retry. */
  onRetry?: () => void | Promise<void>;
  duration?: number;
}

interface ToastRecord extends ToastInput {
  id: string;
  kind: ToastKind;
  duration: number;
  createdAt: number;
  exiting: boolean;
  version: number;
}

const DEFAULT_DURATION: Record<ToastKind, number> = {
  created: 4200,
  updated: 4600,
  deleted: 7000,
  restored: 3600,
  synced: 4200,
  reward: 5200,
  progress: 60000,
  error: 8000,
  info: 4200,
};

const MAX_VISIBLE = 3;

/* ── tiny external store (no provider needed to call notify from anywhere) ── */
let records: ToastRecord[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => records;
const serverSnapshot = (): ToastRecord[] => [];

let seq = 0;
const makeId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;

function vibrate(ms: number) {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(ms);
  } catch {
    /* unsupported */
  }
}

function push(input: ToastInput): string {
  const kind = input.kind ?? "info";
  const id = input.id ?? makeId();
  const existing = records.find((r) => r.id === id);
  const next: ToastRecord = {
    ...input,
    id,
    kind,
    duration: input.duration ?? DEFAULT_DURATION[kind],
    createdAt: Date.now(),
    exiting: false,
    version: (existing?.version ?? 0) + 1,
  };
  records = existing ? records.map((r) => (r.id === id ? next : r)) : [...records, next];
  if (kind === "error" || kind === "deleted") vibrate(10);
  emit();
  return id;
}

function dismiss(id: string) {
  const target = records.find((r) => r.id === id);
  if (!target || target.exiting) return;
  records = records.map((r) => (r.id === id ? { ...r, exiting: true } : r));
  emit();
  setTimeout(() => {
    records = records.filter((r) => r.id !== id);
    emit();
  }, 170);
}

function dismissLatest() {
  const live = records.filter((r) => !r.exiting);
  const last = live[live.length - 1];
  if (last) dismiss(last.id);
}

/** Public API — call from any client component or handler. */
export const notify = {
  show: (input: ToastInput) => push(input),
  created: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "created" }),
  updated: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "updated" }),
  deleted: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "deleted" }),
  restored: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "restored" }),
  synced: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "synced" }),
  reward: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "reward" }),
  error: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "error" }),
  info: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "info" }),
  progress: (title: string, opts: Omit<ToastInput, "title" | "kind"> = {}) =>
    push({ ...opts, title, kind: "progress" }),
  dismiss,
  /** Shows a progress slip, then resolves it in place into success or error. */
  async promise<T>(
    work: Promise<T>,
    msgs: {
      loading: string;
      success: string | ((value: T) => ToastInput);
      error: string | ((err: unknown) => ToastInput);
      successKind?: ToastKind;
    }
  ): Promise<T> {
    const id = push({ kind: "progress", title: msgs.loading });
    try {
      const value = await work;
      const s = typeof msgs.success === "function" ? msgs.success(value) : { title: msgs.success };
      push({ kind: msgs.successKind ?? "created", ...s, id });
      return value;
    } catch (err) {
      const e =
        typeof msgs.error === "function"
          ? msgs.error(err)
          : { title: msgs.error, description: err instanceof Error ? err.message : undefined };
      push({ kind: "error", ...e, id });
      throw err;
    }
  },
};

/** Backward-compatible API used by older call sites (chat, auth). Emoji are mapped to kinds, never rendered. */
export function showToast(toast: {
  message: string;
  emoji?: string;
  action?: ToastAction;
  duration?: number;
}) {
  const e = toast.emoji || "";
  const kind: ToastKind = /❌|⚠/.test(e)
    ? "error"
    : /✅/.test(e)
      ? "created"
      : /📊|🧪|⏳/.test(e) && (toast.duration ?? 0) >= 10000
        ? "progress"
        : "info";
  push({ kind, title: toast.message, action: toast.action, duration: toast.duration });
}

/* ── stroke-drawn glyphs (pathLength=1 lets CSS ink them in) ── */
const GLYPHS: Record<ToastKind, string[]> = {
  created: ["M5 12.5l4.2 4.2L19 7"],
  updated: ["M4 20h4L19 9l-4-4L4 16v4z", "M13.5 6.5l4 4"],
  deleted: ["M4 7h16", "M9 7V4.5h6V7", "M6.2 7l.9 12.5h9.8L17.8 7"],
  restored: ["M9 14L4 9l5-5", "M4 9h10a6 6 0 0 1 0 12h-3"],
  synced: ["M19.5 10.5A7.5 7.5 0 0 0 6 6.2L4.5 8", "M4.5 4v4h4", "M4.5 13.5A7.5 7.5 0 0 0 18 17.8l1.5-1.8", "M19.5 20v-4h-4"],
  reward: ["M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7L12 3.5z"],
  progress: ["M12 3.5a8.5 8.5 0 1 1-8.5 8.5"],
  error: ["M12 3.8l9 16H3l9-16z", "M12 10v4", "M12 17.2v.05"],
  info: ["M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z", "M12 11v5", "M12 7.6v.05"],
};

const KIND_TONE: Record<ToastKind, { accent: string; tint: string; border: string }> = {
  created: { accent: "var(--phase-2-accent)", tint: "var(--phase-2-tint)", border: "var(--phase-2-border)" },
  updated: { accent: "var(--phase-1-accent)", tint: "var(--phase-1-tint)", border: "var(--phase-1-border)" },
  deleted: { accent: "var(--phase-4-accent)", tint: "var(--phase-4-tint)", border: "var(--phase-4-border)" },
  restored: { accent: "var(--phase-6-accent)", tint: "var(--phase-6-tint)", border: "var(--phase-6-border)" },
  synced: { accent: "var(--phase-6-accent)", tint: "var(--phase-6-tint)", border: "var(--phase-6-border)" },
  reward: { accent: "var(--phase-3-accent)", tint: "var(--phase-3-tint)", border: "var(--phase-3-border)" },
  progress: { accent: "var(--phase-0-accent)", tint: "var(--phase-0-tint)", border: "var(--phase-0-border)" },
  error: { accent: "var(--destructive)", tint: "color-mix(in oklch, var(--destructive) 12%, transparent)", border: "color-mix(in oklch, var(--destructive) 40%, transparent)" },
  info: { accent: "var(--muted-foreground)", tint: "var(--secondary)", border: "var(--border)" },
};

function Glyph({ kind }: { kind: ToastKind }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`ledger-glyph h-4 w-4 ${kind === "progress" ? "ledger-glyph-spin" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPHS[kind].map((d, i) => (
        <path key={i} d={d} pathLength={1} style={{ animationDelay: `${i * 70}ms` }} />
      ))}
    </svg>
  );
}

function LedgerSlip({ rec, index, total }: { rec: ToastRecord; index: number; total: number }) {
  const t = useTranslations("toast");
  const slipRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; dx: number; id: number | null }>({ x: 0, dx: 0, id: null });
  const tone = KIND_TONE[rec.kind];
  const railColor =
    rec.category && rec.kind !== "error" ? `var(--cat-${rec.category}-accent, ${tone.accent})` : tone.accent;

  const run = useCallback(
    async (fn?: () => void | Promise<void>) => {
      dismiss(rec.id);
      if (fn) await fn();
    },
    [rec.id]
  );

  const handleUndo = useCallback(async () => {
    dismiss(rec.id);
    if (rec.onUndo) {
      await rec.onUndo();
      push({ kind: "restored", title: rec.restoredTitle || t("restored"), category: rec.category });
    }
  }, [rec, t]);

  // Swipe to dismiss (touch or pen), transform only
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") return;
    drag.current = { x: e.clientX, dx: 0, id: e.pointerId };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current.id !== e.pointerId || !slipRef.current) return;
    const dx = e.clientX - drag.current.x;
    drag.current.dx = dx;
    slipRef.current.style.transform = `translateX(${dx}px)`;
    slipRef.current.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 220));
  };
  const onPointerEnd = () => {
    if (drag.current.id === null || !slipRef.current) return;
    const { dx } = drag.current;
    drag.current.id = null;
    if (Math.abs(dx) > 84) {
      dismiss(rec.id);
    } else {
      slipRef.current.style.transform = "";
      slipRef.current.style.opacity = "";
    }
  };

  const isAlert = rec.kind === "error";
  const depth = total - 1 - index; // 0 = newest

  return (
    <div
      ref={slipRef}
      role={isAlert ? "alert" : "status"}
      aria-live={isAlert ? "assertive" : "polite"}
      aria-atomic="true"
      data-kind={rec.kind}
      data-exiting={rec.exiting ? "true" : "false"}
      data-depth={depth}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      className="ledger-slip pointer-events-auto relative w-full overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] text-foreground"
      style={{ "--ledger-accent": railColor, "--ledger-dur": `${rec.duration}ms` } as CSSProperties}
    >
      {/* The hairline rail: the visible countdown. Its animationend dismisses the slip. */}
      <span
        key={rec.version}
        aria-hidden="true"
        className="ledger-rail absolute inset-x-0 top-0 h-[2px] origin-left"
        onAnimationEnd={() => dismiss(rec.id)}
      />

      <div className="flex items-start gap-3 px-3.5 py-3">
        <span
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border"
          style={{ color: tone.accent, backgroundColor: tone.tint, borderColor: tone.border }}
        >
          <Glyph kind={rec.kind} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[13px] font-semibold leading-snug text-foreground">{rec.title}</p>
            {typeof rec.xp === "number" && rec.xp > 0 && (
              <span className="ledger-xp shrink-0 font-mono text-[13px] font-bold tabular-nums text-[var(--phase-3-accent)]">
                +{rec.xp} XP
              </span>
            )}
          </div>

          {rec.description && (
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{rec.description}</p>
          )}

          {rec.diff && (
            <p className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-[6px] border border-border bg-secondary/60 px-2 py-0.5 font-mono text-[11px] tabular-nums">
              <span className="truncate text-muted-foreground line-through decoration-[var(--muted-foreground)]/50">
                {rec.diff.from}
              </span>
              <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate font-semibold text-foreground">{rec.diff.to}</span>
            </p>
          )}

          {(rec.onUndo || rec.onRetry || rec.action) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {rec.onUndo && (
                <button type="button" onClick={() => void handleUndo()} className="ledger-btn ledger-btn-primary">
                  {t("undo")}
                </button>
              )}
              {rec.onRetry && (
                <button type="button" onClick={() => void run(rec.onRetry)} className="ledger-btn ledger-btn-primary">
                  {t("retry")}
                </button>
              )}
              {rec.action && (
                <button type="button" onClick={() => void run(rec.action?.onClick)} className="ledger-btn">
                  {rec.action.label}
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => dismiss(rec.id)}
          aria-label={t("dismiss")}
          className="ledger-close -mr-1 -mt-0.5 shrink-0 rounded-[6px] p-1 text-muted-foreground"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function ToastProvider() {
  const t = useTranslations("toast");
  const list = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const visible = list.slice(-MAX_VISIBLE);
  const hiddenCount = Math.max(0, list.length - MAX_VISIBLE);

  // Esc dismisses the newest slip; hidden tab pauses all rails
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && records.some((r) => !r.exiting)) dismissLatest();
    };
    const onVis = () => {
      document.documentElement.dataset.ledgerPaused = document.hidden ? "true" : "false";
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <section
      aria-label={t("region")}
      className="ledger-stack pointer-events-none fixed inset-x-3 z-[120] mx-auto flex max-w-[380px] flex-col gap-2 md:inset-x-auto md:right-5 md:mx-0 md:w-[380px]"
    >
      {hiddenCount > 0 && (
        <p className="pointer-events-auto self-end rounded-[6px] border border-border bg-[var(--node-surface)] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
          {t("moreCount", { count: hiddenCount })}
        </p>
      )}
      {visible.map((rec, i) => (
        <LedgerSlip key={rec.id} rec={rec} index={i} total={visible.length} />
      ))}
    </section>
  );
}
