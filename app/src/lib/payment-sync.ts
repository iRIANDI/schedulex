/**
 * Pure, runtime-safe (browser + server) payment status synchronization policy.
 *
 * Replaces aggressive fixed 5-second polling (~180 reqs per 15-min checkout)
 * with a zero-spam hybrid strategy:
 *   1. Instant webhook settlement (server) + Supabase Realtime push (browser)
 *   2. Instant single check on tab return (`visibilitychange` / `window.focus`)
 *   3. Gentle visibility-aware adaptive backoff fallback: 15s -> 20s -> 30s -> 45s -> 60s
 *   4. Server-side upstream gateway cooldown (15s passive / 3s manual force)
 */

/** Adaptive fallback schedule (ms) while the checkout tab is visible and pending. */
export const PAYMENT_POLL_BACKOFF_MS = [15_000, 20_000, 30_000, 45_000, 60_000] as const;

/** Minimum delay (ms) between automatic checks triggered by tab focus / visibility return. */
export const FOCUS_RECHECK_MIN_GAP_MS = 6_000;

/** Server-side minimum gap (ms) between passive upstream proxy status checks per order. */
export const UPSTREAM_STATUS_COOLDOWN_MS = 15_000;

/** Server-side anti-spam floor (ms) even when user clicks "Saya Sudah Bayar (Cek Status)". */
export const MANUAL_FORCE_COOLDOWN_MS = 3_000;

/**
 * Returns the next adaptive fallback polling delay (ms) for a zero-based attempt index.
 * Strictly >= 15s and capped at 60s (~17 total checks across a full 15-minute checkout,
 * down ~90% from 180 checks at fixed 5s polling).
 */
export function getNextPaymentPollDelayMs(attemptIndex: number): number {
  const safeIndex = Number.isFinite(attemptIndex)
    ? Math.max(0, Math.floor(attemptIndex))
    : 0;
  const clamped = Math.min(safeIndex, PAYMENT_POLL_BACKOFF_MS.length - 1);
  return PAYMENT_POLL_BACKOFF_MS[clamped];
}

export interface UpstreamStatusCooldownParams {
  /** True only when user explicitly clicks the manual "Cek Status" button. */
  force: boolean;
  /** Timestamp (ms epoch) when this order last queried the upstream payment gateway. */
  lastCheckedAtMs?: number | null;
  /** Optional current time override for deterministic testing. */
  nowMs?: number;
}

export interface UpstreamStatusCooldownDecision {
  shouldQuery: boolean;
  retryAfterMs: number;
}

/**
 * Decides whether `/api/payments/status` should call the upstream gateway (`neriahpro.com`
 * or Midtrans) or serve directly from the local Supabase `saas_payment_orders` row in O(1).
 */
export function evaluateUpstreamStatusCooldown({
  force,
  lastCheckedAtMs,
  nowMs = Date.now(),
}: UpstreamStatusCooldownParams): UpstreamStatusCooldownDecision {
  if (
    lastCheckedAtMs === null ||
    lastCheckedAtMs === undefined ||
    !Number.isFinite(lastCheckedAtMs) ||
    lastCheckedAtMs <= 0
  ) {
    return { shouldQuery: true, retryAfterMs: 0 };
  }

  const minGap = force ? MANUAL_FORCE_COOLDOWN_MS : UPSTREAM_STATUS_COOLDOWN_MS;
  const elapsed = Math.max(0, nowMs - lastCheckedAtMs);
  if (elapsed >= minGap) {
    return { shouldQuery: true, retryAfterMs: 0 };
  }

  return {
    shouldQuery: false,
    retryAfterMs: minGap - elapsed,
  };
}
