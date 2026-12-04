/**
 * Million-user scale, runtime-safe (browser + server) payment status synchronization policy.
 *
 * Enterprise architecture built for 1,000,000+ users & flash-sale mass checkouts:
 *   1. Webhook-Only Upstream Authority (`POST /api/webhooks/neriahpro-midtrans`) —
 *      Passive client checks NEVER call `neriahpro.com` or Midtrans (zero upstream storm!).
 *   2. Zero-WAL Realtime Broadcast Push (`payment-order:<orderCode>`) —
 *      Webhook pushes directly over Supabase Realtime Broadcast (O(1) Phoenix pub-sub,
 *      no Postgres WAL replication slot / per-subscriber RLS bottleneck).
 *   3. Decorrelated Jittered DB-Only Fallback (`15s -> 20s -> 30s -> 45s -> 60s` ±20%) —
 *      Paused completely while `document.hidden`; prevents synchronized Thundering Herd spikes;
 *      reads ONLY the local indexed Postgres row (`order_code` O(1) index seek).
 *   4. Distributed DB-Persisted Upstream Cooldown —
 *      Manual "Saya Sudah Bayar" (`force=1`, >= 5s gap) and final expiry reconciliation
 *      (`reconcile=1`, >= 15s gap) coordinate via Postgres `metadata.lastUpstreamCheckAt`
 *      across hundreds of stateless serverless Lambdas.
 *   5. Idempotent Pending Order Reuse —
 *      Double-clicks / retries reuse an active pending order with >= 3 minutes remaining
 *      instead of spawning duplicate Midtrans Snap transactions.
 */

/** Adaptive DB-only fallback schedule (ms) while checkout tab is visible and pending. */
export const PAYMENT_POLL_BACKOFF_MS = [15_000, 20_000, 30_000, 45_000, 60_000] as const;

/** ±20% decorrelated jitter band to break synchronized Thundering Herd bursts at mass checkout. */
export const PAYMENT_POLL_JITTER_RATIO = 0.2;

/** Minimum delay (ms) between automatic DB-only checks triggered by tab return (`focus`/`visibilitychange`). */
export const FOCUS_RECHECK_MIN_GAP_MS = 6_000;

/** Server-side minimum gap (ms) for final expiry reconciliation against upstream gateway. */
export const UPSTREAM_STATUS_COOLDOWN_MS = 15_000;

/** Server-side distributed anti-spam floor (ms) when user clicks "Saya Sudah Bayar (Cek Status)". */
export const MANUAL_FORCE_COOLDOWN_MS = 5_000;

/** Minimum remaining validity (ms) required to idempotently reuse an active pending order on checkout. */
export const MIN_REUSABLE_ORDER_REMAINING_MS = 3 * 60 * 1000;

export type PaymentMethodPreference = "all" | "credit_card" | "qris" | "bank_transfer";

export const MIDTRANS_ENABLED_PAYMENTS_BY_PREFERENCE: Record<
  PaymentMethodPreference,
  readonly string[]
> = {
  all: [
    "credit_card",
    "gopay",
    "other_qris",
    "shopeepay",
    "bca_va",
    "bni_va",
    "bri_va",
    "echannel",
    "permata_va",
    "cimb_va",
  ],
  credit_card: ["credit_card"],
  qris: ["other_qris", "gopay", "shopeepay"],
  bank_transfer: ["bca_va", "bni_va", "bri_va", "echannel", "permata_va", "cimb_va"],
};

export function resolveEnabledMidtransPayments(
  pref: PaymentMethodPreference = "all"
): string[] {
  return [...(MIDTRANS_ENABLED_PAYMENTS_BY_PREFERENCE[pref] ?? MIDTRANS_ENABLED_PAYMENTS_BY_PREFERENCE.all)];
}

export function normalizePaymentMethodPreference(raw?: string | null): PaymentMethodPreference {
  if (raw === "credit_card" || raw === "qris" || raw === "bank_transfer" || raw === "all") {
    return raw;
  }
  return "all";
}

/** Supabase Realtime Broadcast event name pushed by the webhook on terminal transitions. */
export const PAYMENT_BROADCAST_EVENT = "status_changed";

/** PostMessage type emitted by `/[locale]/payment/return` to break out of an embedded Midtrans Snap iframe. */
export const PAYMENT_IFRAME_RETURN_MESSAGE = "SCHEDULEX_PAYMENT_RETURN";

/** Returns the scoped Zero-WAL Supabase Realtime Broadcast topic for one order. */
export function getPaymentBroadcastChannelName(orderCode: string): string {
  return `payment-order:${orderCode.trim()}`;
}

/**
 * Returns the deterministic base adaptive fallback delay (ms) for a zero-based attempt index.
 * Strictly >= 15s and capped at 60s (~17 DB-only checks max across a full 15-min checkout).
 */
export function getNextPaymentPollDelayMs(attemptIndex: number): number {
  const safeIndex = Number.isFinite(attemptIndex)
    ? Math.max(0, Math.floor(attemptIndex))
    : 0;
  const clamped = Math.min(safeIndex, PAYMENT_POLL_BACKOFF_MS.length - 1);
  return PAYMENT_POLL_BACKOFF_MS[clamped];
}

/**
 * Applies ±20% decorrelated jitter to prevent synchronized Thundering Herd polling spikes
 * when tens of thousands of buyers open checkout simultaneously during a launch or promo.
 * Floor is clamped at 12,000ms so delays can never degenerate into rapid polling.
 */
export function getJitteredPaymentPollDelayMs(
  attemptIndex: number,
  randomUnit: number = Math.random()
): number {
  const base = getNextPaymentPollDelayMs(attemptIndex);
  const clampedRand = Number.isFinite(randomUnit)
    ? Math.max(0, Math.min(1, randomUnit))
    : 0.5;
  const factor = 1 + (clampedRand * 2 - 1) * PAYMENT_POLL_JITTER_RATIO;
  return Math.max(12_000, Math.round(base * factor));
}

export type UpstreamCheckMode = "passive" | "manual" | "expiry_reconcile";

export interface UpstreamStatusCooldownParams {
  /**
   * - `"passive"`: background / tab-return check -> NEVER hits upstream gateway (0 upstream storm!).
   * - `"manual"`: explicit user click "Saya Sudah Bayar (Cek Status)" (`?force=1`).
   * - `"expiry_reconcile"`: single final check when 15-min timer expires (`?reconcile=1`).
   */
  mode?: UpstreamCheckMode;
  /** Backwards-compatible alias: `true` maps to `"manual"`, `false` maps to `"passive"`. */
  force?: boolean;
  /** Timestamp (ms epoch) when this order last queried the upstream payment gateway. */
  lastCheckedAtMs?: number | null;
  /** Optional current time override for deterministic testing. */
  nowMs?: number;
}

export interface UpstreamStatusCooldownDecision {
  shouldQuery: boolean;
  retryAfterMs: number;
  reason: "passive_db_only" | "allowed" | "cooldown";
}

/**
 * Decides whether `/api/payments/status` may call the upstream gateway (`neriahpro.com`
 * or Midtrans) or MUST serve strictly from the local indexed Postgres row in O(1).
 *
 * Million-user guarantee: `"passive"` ALWAYS returns `shouldQuery: false` so background
 * browser traffic can NEVER cascade into an upstream DDoS on `neriahpro.com` or Midtrans.
 */
export function evaluateUpstreamStatusCooldown({
  mode,
  force,
  lastCheckedAtMs,
  nowMs = Date.now(),
}: UpstreamStatusCooldownParams): UpstreamStatusCooldownDecision {
  const resolvedMode: UpstreamCheckMode = mode ?? (force ? "manual" : "passive");

  // Hard scale invariant: passive checks NEVER touch upstream payment gateways.
  if (resolvedMode === "passive") {
    return { shouldQuery: false, retryAfterMs: 0, reason: "passive_db_only" };
  }

  if (
    lastCheckedAtMs === null ||
    lastCheckedAtMs === undefined ||
    !Number.isFinite(lastCheckedAtMs) ||
    lastCheckedAtMs <= 0
  ) {
    return { shouldQuery: true, retryAfterMs: 0, reason: "allowed" };
  }

  const minGap =
    resolvedMode === "manual" ? MANUAL_FORCE_COOLDOWN_MS : UPSTREAM_STATUS_COOLDOWN_MS;
  const elapsed = Math.max(0, nowMs - lastCheckedAtMs);
  if (elapsed >= minGap) {
    return { shouldQuery: true, retryAfterMs: 0, reason: "allowed" };
  }

  return {
    shouldQuery: false,
    retryAfterMs: minGap - elapsed,
    reason: "cooldown",
  };
}

export interface ReusablePendingOrderCandidate {
  status?: string | null;
  plan_tier?: string | null;
  billing_cycle?: string | null;
  amount_idr?: number | null;
  payment_method?: string | null;
  expires_at?: string | null;
  checkout_url?: string | null;
  qris_image_url?: string | null;
  qris_string?: string | null;
}

/**
 * Checks whether an existing pending order can be safely reused for an idempotent checkout retry,
 * preventing duplicate Midtrans Snap charges when users double-click or refresh during mass orders,
 * while issuing a fresh Snap session if the user switches payment method (e.g. QRIS -> Credit/Debit Card).
 */
export function isReusablePendingOrder(params: {
  order: ReusablePendingOrderCandidate | null | undefined;
  planTier: "basic" | "pro";
  billingCycle: "monthly" | "annual";
  amountIdr: number;
  paymentMethod?: PaymentMethodPreference;
  nowMs?: number;
}): boolean {
  const { order, planTier, billingCycle, amountIdr, paymentMethod, nowMs = Date.now() } = params;
  if (!order) return false;
  if (order.status !== "pending") return false;
  if (order.plan_tier !== planTier || order.billing_cycle !== billingCycle) return false;
  if (Number(order.amount_idr) !== amountIdr) return false;

  if (paymentMethod && order.payment_method) {
    const expectedDbMethod = `midtrans_${paymentMethod}`;
    const legacyCompatible = paymentMethod === "qris" && order.payment_method === "qris_neriahpro";
    if (order.payment_method !== expectedDbMethod && !legacyCompatible) {
      return false;
    }
  }

  const hasPayableArtifact = Boolean(
    order.checkout_url || order.qris_image_url || order.qris_string
  );
  if (!hasPayableArtifact) return false;

  const expMs = order.expires_at ? Date.parse(order.expires_at) : NaN;
  if (!Number.isFinite(expMs)) return false;

  return expMs - nowMs >= MIN_REUSABLE_ORDER_REMAINING_MS;
}
