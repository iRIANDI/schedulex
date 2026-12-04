"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "next-intl";
import {
  ArrowRight,
  Check,
  CreditCard,
  Landmark,
  Layers,
  QrCode,
  ShieldCheck,
  X,
  Clock,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Copy,
  AlertTriangle,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "./auth/auth-provider";
import { triggerLoginModal } from "./auth/login-button";
import { SAAS_TIERS, formatIdr } from "@/lib/rbac";
import { ActionButton } from "@/components/ui/action-button";
import { animateSurfaceEntrance, shouldReduceMotion } from "@/lib/motion";
import { notify } from "@/components/ui/toast";
import { useTranslations } from "next-intl";
import { createClient as createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  FOCUS_RECHECK_MIN_GAP_MS,
  getJitteredPaymentPollDelayMs,
  getPaymentBroadcastChannelName,
  PAYMENT_BROADCAST_EVENT,
  PAYMENT_IFRAME_RETURN_MESSAGE,
  type PaymentMethodPreference,
} from "@/lib/payment-sync";

interface LivePrices {
  basicMonthlyIdr: number;
  basicAnnualIdr: number;
  proMonthlyIdr: number;
  proAnnualIdr: number;
}

interface QrisOrderState {
  orderCode: string;
  planTier: "basic" | "pro";
  billingCycle: "monthly" | "annual";
  paymentMethod?: PaymentMethodPreference;
  availableChannels?: string[] | null;
  amountIdr: number;
  merchantDisplayName: string;
  status: "pending" | "paid" | "expired" | "cancelled" | "failed";
  connected: boolean;
  qrisImageUrl: string | null;
  qrisString: string | null;
  checkoutUrl: string | null;
  expiresAt: string;
  serverNowIso?: string;
  warning: string | null;
}

export function PaymentMethodSelector({
  value,
  onChange,
  isId,
  compact = false,
}: {
  value: PaymentMethodPreference;
  onChange: (next: PaymentMethodPreference) => void;
  isId: boolean;
  compact?: boolean;
}) {
  const options: Array<{
    id: PaymentMethodPreference;
    label: string;
    hint: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "all",
      label: isId ? "Semua Metode" : "All Methods",
      hint: isId ? "Kartu, QRIS & Bank VA" : "Card, QRIS & Bank VA",
      icon: <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: "credit_card",
      label: isId ? "Kartu Kredit / Debit" : "Credit / Debit Card",
      hint: "Visa, Mastercard, JCB · 3DS",
      icon: <CreditCard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: "qris",
      label: isId ? "QRIS & E-Wallet" : "QRIS & E-Wallet",
      hint: "GoPay, OVO, DANA, ShopeePay",
      icon: <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: "bank_transfer",
      label: isId ? "Transfer Bank (VA)" : "Bank Virtual Account",
      hint: "BCA, Mandiri, BNI, BRI",
      icon: <Landmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label={isId ? "Pilih metode pembayaran" : "Choose payment method"}
      data-payment-method-selector
      className={`grid gap-2 ${compact ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 lg:grid-cols-4"}`}
    >
      {options.map((opt) => {
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-payment-method={opt.id}
            onClick={() => onChange(opt.id)}
            className={`flex cursor-pointer items-start gap-2 rounded-[10px] border px-3 py-2 text-left transition-colors ${
              selected
                ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-foreground"
                : "border-border bg-background/70 text-muted-foreground hover:border-foreground/30 hover:text-foreground"
            }`}
          >
            <span
              className={`mt-0.5 ${
                selected ? "text-[var(--phase-0-accent)]" : "text-muted-foreground"
              }`}
            >
              {opt.icon}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-foreground">
                {opt.label}
              </span>
              <span className="block truncate text-[10px] text-muted-foreground">
                {opt.hint}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function getCheckoutButtonLabel(params: {
  paymentMethod: PaymentMethodPreference;
  merchantName: string;
  isId: boolean;
}): string {
  const { paymentMethod, merchantName, isId } = params;
  if (paymentMethod === "credit_card") {
    return isId ? `Bayar Kartu Kredit / Debit (${merchantName})` : `Pay by Credit / Debit Card (${merchantName})`;
  }
  if (paymentMethod === "bank_transfer") {
    return isId ? `Bayar Virtual Account (${merchantName})` : `Pay via Bank VA (${merchantName})`;
  }
  if (paymentMethod === "qris") {
    return isId ? `Bayar QRIS & E-Wallet (${merchantName})` : `Pay via QRIS & E-Wallet (${merchantName})`;
  }
  return isId
    ? `Lanjut Bayar — Kartu, QRIS & VA (${merchantName})`
    : `Checkout — Card, QRIS & VA (${merchantName})`;
}

function formatCountdownMMSS(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function QrisCheckoutView({
  order,
  isId,
  onPaid,
  onBack,
  onRetry,
  onNavigateAfterPaid,
}: {
  order: QrisOrderState;
  isId: boolean;
  onPaid: () => void;
  onBack: () => void;
  onRetry?: () => void;
  onNavigateAfterPaid?: () => void;
}) {
  const router = useRouter();
  const initialStatus: QrisOrderState["status"] = order.connected ? order.status : "failed";
  const [status, setStatus] = useState<QrisOrderState["status"]>(initialStatus);
  const tt = useTranslations("toast");
  const [copiedCode, setCopiedCode] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [autoRedirectSec, setAutoRedirectSec] = useState<number | null>(null);

  // Clock-skew compensated countdown (Anti-Hold-Forever)
  const [initialTotalSec] = useState(() => {
    const startMs = order.serverNowIso ? Date.parse(order.serverNowIso) : Date.now();
    const expMs = Date.parse(order.expiresAt);
    if (!Number.isFinite(expMs) || !Number.isFinite(startMs)) return 15 * 60;
    return Math.max(1, Math.round((expMs - startMs) / 1000));
  });
  const [deadlineClientMs] = useState(() => {
    const startMs = order.serverNowIso ? Date.parse(order.serverNowIso) : Date.now();
    const expMs = Date.parse(order.expiresAt);
    const remainingMs =
      Number.isFinite(expMs) && Number.isFinite(startMs)
        ? Math.max(0, expMs - startMs)
        : 15 * 60 * 1000;
    return Date.now() + remainingMs;
  });
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.ceil((deadlineClientMs - Date.now()) / 1000))
  );
  const inFlightRef = useRef(false);
  const paidAnnouncedRef = useRef(false);
  const lastSyncMsRef = useRef(0);
  const pollAttemptRef = useRef(0);

  const announcePaidOnce = useCallback(() => {
    if (paidAnnouncedRef.current) return;
    paidAnnouncedRef.current = true;
    setAutoRedirectSec(5);
    notify.reward(tt("paymentConfirmed"), {
      id: `pay-${order.orderCode}`,
      description: tt("paymentConfirmedDesc"),
    });
    onPaid();
  }, [onPaid, order.orderCode, tt]);

  const navigateToSchedule = useCallback(() => {
    onNavigateAfterPaid?.();
    router.push("/schedule");
  }, [onNavigateAfterPaid, router]);

  // Smooth cancellable auto-redirect to `/schedule` once webhook settles payment
  useEffect(() => {
    if (status !== "paid" || autoRedirectSec === null) return;
    if (autoRedirectSec <= 0) {
      navigateToSchedule();
      return;
    }
    const t = window.setTimeout(() => {
      setAutoRedirectSec((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [autoRedirectSec, navigateToSchedule, status]);

  const syncStatus = useCallback(
    async (opts?: { manual?: boolean; force?: boolean; reconcile?: boolean }) => {
      const isManual = Boolean(opts?.manual);
      const shouldForce = Boolean(opts?.force || isManual);
      const shouldReconcile = Boolean(opts?.reconcile);
      if (inFlightRef.current) return null;
      inFlightRef.current = true;
      if (isManual) setChecking(true);

      try {
        const querySuffix = shouldForce
          ? "&force=1"
          : shouldReconcile
            ? "&reconcile=1"
            : "";
        const res = await fetch(
          `/api/payments/status?orderCode=${encodeURIComponent(order.orderCode)}${querySuffix}`,
          { cache: "no-store" }
        );
        lastSyncMsRef.current = Date.now();
        if (!res.ok) {
          if (isManual) {
            notify.error(tt("networkError"), { id: `pay-err-${order.orderCode}` });
          }
          return null;
        }
        const json = (await res.json()) as { status?: QrisOrderState["status"] };
        const nextStatus = json.status ?? null;
        if (nextStatus) {
          setStatus(nextStatus);
          if (nextStatus === "paid") {
            announcePaidOnce();
          } else if (isManual && nextStatus === "pending") {
            notify.info(
              isId ? "Pembayaran belum terdeteksi" : "Payment not detected yet",
              {
                id: `pay-pending-${order.orderCode}`,
                description: isId
                  ? "Jika Anda baru saja menyelesaikan transfer, tunggu beberapa detik lalu cek lagi — webhook juga mengaktifkan otomatis."
                  : "If you just completed payment, wait a few seconds and check again — webhooks also activate automatically.",
              }
            );
          }
        }
        return nextStatus;
      } catch {
        if (isManual) {
          notify.error(tt("networkError"), { id: `pay-err-${order.orderCode}` });
        }
        return null;
      } finally {
        inFlightRef.current = false;
        if (isManual) setChecking(false);
      }
    },
    [announcePaidOnce, isId, order.orderCode, tt]
  );

  const handleManualCheck = () => syncStatus({ manual: true, force: true });

  const handleCancelOrder = async () => {
    setCancelling(true);
    try {
      const res = await fetch("/api/payments/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderCode: order.orderCode }),
      });
      if (res.ok) {
        setStatus("cancelled");
        notify.info(isId ? "Pembayaran dibatalkan" : "Payment cancelled", {
          id: `pay-cancel-${order.orderCode}`,
          description: isId
            ? `Order ${order.orderCode} ditutup dengan aman.`
            : `Order ${order.orderCode} has been safely cancelled.`,
        });
      } else {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        notify.error(j.error || (isId ? "Gagal membatalkan order." : "Failed to cancel order."));
      }
    } catch {
      notify.error(tt("networkError"));
    } finally {
      setCancelling(false);
    }
  };

  // Live 1-second countdown — auto-expires cleanly at 00:00 (Anti-Hold-Forever!)
  // Uses `reconcile=1` once at 00:00 so a last-second payment is never falsely expired.
  useEffect(() => {
    if (status !== "pending" || !order.connected) return;
    let expiryTriggered = false;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((deadlineClientMs - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem <= 0 && !expiryTriggered) {
        expiryTriggered = true;
        void syncStatus({ manual: false, reconcile: true }).then((finalStatus) => {
          if (finalStatus !== "paid") {
            setStatus("expired");
          }
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineClientMs, order.connected, status, syncStatus]);

  // Layer 1 (Million-User Zero-WAL Push):
  // - Subscribes to Supabase Realtime Broadcast topic `payment-order:<orderCode>` (O(1) Phoenix pub-sub,
  //   zero Postgres WAL/RLS replication overhead — scales to 100k+ concurrent buyers!).
  // - Listens for `postMessage` from `/[locale]/payment/return` if Midtrans Snap redirects inside iframe.
  useEffect(() => {
    if (status !== "pending" || !order.connected) return;
    let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    try {
      supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(getPaymentBroadcastChannelName(order.orderCode))
        .on("broadcast", { event: PAYMENT_BROADCAST_EVENT }, (msg) => {
          const next = String(
            (msg.payload as { status?: string } | null)?.status || ""
          ) as QrisOrderState["status"];
          if (
            next === "paid" ||
            next === "expired" ||
            next === "cancelled" ||
            next === "failed"
          ) {
            setStatus(next);
            if (next === "paid") {
              announcePaidOnce();
            }
          }
        })
        .subscribe();
    } catch {
      // Realtime unavailable in restricted network — visibility + jittered DB-only fallback remain active
    }

    const handleIframeReturn = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; orderCode?: string } | null;
      if (
        data?.type === PAYMENT_IFRAME_RETURN_MESSAGE &&
        (!data.orderCode || data.orderCode === order.orderCode)
      ) {
        void syncStatus({ manual: false, force: true });
      }
    };
    window.addEventListener("message", handleIframeReturn);

    return () => {
      window.removeEventListener("message", handleIframeReturn);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [announcePaidOnce, order.connected, order.orderCode, status, syncStatus]);

  // Layer 2 & 3 (Zero-Upstream-Storm DB-Only Fallback):
  // - Completely paused when tab is hidden (`document.hidden`)
  // - Single silent DB-only check when buyer returns from e-wallet/Snap tab (`visibilitychange` / `focus`)
  // - Decorrelated jittered backoff while visible (15s -> 20s -> 30s -> 45s -> 60s ±20%) -> ZERO Thundering Herd!
  // - Server never calls `neriahpro.com` on passive checks (O(1) local Postgres read only).
  useEffect(() => {
    if (status !== "pending" || !order.connected || secondsLeft <= 0) return;
    let cancelled = false;
    let timeoutId: number | null = null;
    pollAttemptRef.current = 0;
    if (lastSyncMsRef.current === 0) {
      lastSyncMsRef.current = Date.now();
    }

    const clearPendingTimer = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const scheduleNextFallback = () => {
      clearPendingTimer();
      if (cancelled || document.hidden) return;
      const delayMs = getJitteredPaymentPollDelayMs(pollAttemptRef.current);
      timeoutId = window.setTimeout(async () => {
        timeoutId = null;
        if (cancelled || document.hidden) return;
        pollAttemptRef.current += 1;
        const nextStatus = await syncStatus({ manual: false, force: false });
        if (!cancelled && (nextStatus === null || nextStatus === "pending")) {
          scheduleNextFallback();
        }
      }, delayMs);
    };

    const triggerReturnCheck = () => {
      if (cancelled || document.hidden) return;
      const elapsed = Date.now() - lastSyncMsRef.current;
      if (elapsed >= FOCUS_RECHECK_MIN_GAP_MS) {
        void syncStatus({ manual: false, force: false }).then((nextStatus) => {
          if (!cancelled && (nextStatus === null || nextStatus === "pending")) {
            scheduleNextFallback();
          }
        });
      } else {
        scheduleNextFallback();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearPendingTimer();
      } else {
        triggerReturnCheck();
      }
    };

    const handleWindowFocus = () => {
      triggerReturnCheck();
    };

    if (!document.hidden) {
      scheduleNextFallback();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);
    return () => {
      cancelled = true;
      clearPendingTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.orderCode, order.connected, status, syncStatus]);

  const qrRenderUrl =
    order.qrisImageUrl ||
    (order.qrisString
      ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(order.qrisString)}`
      : null);
  const isSnapCheckout = !qrRenderUrl && Boolean(order.checkoutUrl);
  const hasPayableSurface = Boolean(qrRenderUrl || order.checkoutUrl);
  const channels = order.availableChannels ?? null;
  const hasCreditCardLive = Boolean(channels?.includes("credit_card"));
  const hasVaLive = Boolean(channels?.some((ch) => /_va$|echannel|bank_transfer/i.test(ch)));
  const requestedCardOrVa =
    order.paymentMethod === "credit_card" ||
    order.paymentMethod === "bank_transfer" ||
    order.paymentMethod === "all" ||
    !order.paymentMethod;
  const missingCardNotice =
    isSnapCheckout &&
    Array.isArray(channels) &&
    channels.length > 0 &&
    requestedCardOrVa &&
    ((order.paymentMethod === "credit_card" && !hasCreditCardLive) ||
      (order.paymentMethod === "bank_transfer" && !hasVaLive) ||
      ((order.paymentMethod === "all" || !order.paymentMethod) && !hasCreditCardLive && !hasVaLive));

  const progressRatio =
    initialTotalSec > 0 ? Math.max(0, Math.min(1, secondsLeft / initialTotalSec)) : 0;
  const isUrgent = secondsLeft > 0 && secondsLeft <= 120;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/55 px-4 py-3">
        <div className="flex items-center gap-2.5">
          {order.paymentMethod === "credit_card" ? (
            <CreditCard className="h-5 w-5 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
          ) : order.paymentMethod === "bank_transfer" ? (
            <Landmark className="h-5 w-5 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
          ) : (
            <QrCode className="h-5 w-5 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
          )}
          <div>
            <p className="text-xs font-bold text-foreground">
              {isSnapCheckout
                ? `Midtrans Snap Resmi — Merchant: ${order.merchantDisplayName}`
                : `QRIS Resmi — Merchant: ${order.merchantDisplayName}`}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {hasCreditCardLive
                ? "Midtrans Production · Kartu Kredit/Debit (Visa, Mastercard, JCB · 3DS), QRIS, GoPay, Virtual Account"
                : "Midtrans Production · Kartu Kredit/Debit (Visa, Mastercard, JCB), QRIS, GoPay, OVO, DANA, ShopeePay, Bank VA"}
            </p>
          </div>
        </div>
        <span className="font-mono text-sm font-bold text-[var(--phase-2-accent)] tabular-nums">
          {formatIdr(order.amountIdr)}
        </span>
      </div>

      {status === "paid" ? (
        <div
          data-payment-confirmed
          className="space-y-4 rounded-[12px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] p-6 text-center"
        >
          <CheckCircle2 className="mx-auto h-12 w-12 text-[var(--phase-2-accent)]" aria-hidden="true" />
          <div className="space-y-1.5">
            <h3 className="text-lg font-bold text-foreground">
              {isId ? "Pembayaran Berhasil! Paket Aktif." : "Payment Confirmed! Plan Upgraded."}
            </h3>
            <p className="mx-auto max-w-[48ch] text-xs leading-relaxed text-muted-foreground">
              {isId ? (
                <>
                  Order <span className="font-mono font-semibold text-foreground">{order.orderCode}</span> telah terverifikasi otomatis oleh webhook{" "}
                  <span className="font-semibold text-foreground">{order.merchantDisplayName}</span>. Paket{" "}
                  <span className="font-semibold text-[var(--phase-2-accent)]">
                    {order.planTier === "pro" ? "Mastery Pro" : "Scholar"}
                  </span>{" "}
                  Anda sudah aktif.
                </>
              ) : (
                <>
                  Order <span className="font-mono font-semibold text-foreground">{order.orderCode}</span> was verified via{" "}
                  <span className="font-semibold text-foreground">{order.merchantDisplayName}</span> webhook. Your{" "}
                  <span className="font-semibold text-[var(--phase-2-accent)]">
                    {order.planTier === "pro" ? "Mastery Pro" : "Scholar"}
                  </span>{" "}
                  plan is now active.
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={navigateToSchedule}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] bg-[var(--phase-2-accent)] px-4 py-2.5 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
            >
              {isId ? "Lanjut ke Jadwal Dinamis" : "Open Dynamic Schedule"}
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
            {autoRedirectSec !== null && (
              <button
                type="button"
                onClick={() => setAutoRedirectSec(null)}
                className="cursor-pointer rounded-[9px] border border-border bg-background/80 px-3.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {isId
                  ? `Otomatis lanjut dalam ${autoRedirectSec}d (Batal)`
                  : `Redirecting in ${autoRedirectSec}s (Stay)`}
              </button>
            )}
          </div>
        </div>
      ) : status === "expired" || status === "cancelled" ? (
        <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-background p-6 text-center">
          <XCircle
            className={`mx-auto h-11 w-11 ${
              status === "expired" ? "text-[var(--phase-3-accent)]" : "text-muted-foreground"
            }`}
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-foreground">
              {status === "expired"
                ? isId
                  ? "Batas Waktu QRIS Berakhir"
                  : "QRIS Payment Window Expired"
                : isId
                  ? "Pembayaran Dibatalkan"
                  : "Payment Cancelled"}
            </h3>
            <p className="mx-auto max-w-[46ch] text-xs leading-relaxed text-muted-foreground">
              {status === "expired"
                ? isId
                  ? `Order ${order.orderCode} otomatis ditutup agar tidak menggantung (anti-hold). Tidak ada saldo yang terpotong.`
                  : `Order ${order.orderCode} was automatically closed to prevent indefinite holds. No funds were charged.`
                : isId
                  ? `Order ${order.orderCode} sudah dibatalkan dengan aman. Anda bisa memilih paket lain atau membuat kode QRIS baru kapan saja.`
                  : `Order ${order.orderCode} has been cancelled cleanly. You can pick another plan or generate a fresh QRIS code anytime.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onRetry && (
              <ActionButton
                onClick={onRetry}
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
              >
                {isId ? "Buat Kode QRIS Baru" : "Generate New QRIS"}
              </ActionButton>
            )}
            <button
              type="button"
              onClick={onBack}
              className="cursor-pointer rounded-[8px] border border-border px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
            >
              {isId ? "Ganti Paket" : "Change Plan"}
            </button>
          </div>
        </div>
      ) : status === "failed" || !hasPayableSurface ? (
        <div className="flex flex-col items-center gap-4 rounded-[12px] border border-[var(--node-border)] bg-background p-5 text-center">
          <div
            role="alert"
            className="w-full space-y-2 rounded-[10px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/60 p-4 text-left text-xs"
          >
            <div className="flex items-start gap-2 font-semibold text-[var(--phase-3-accent)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isId
                  ? "QRIS belum diterbitkan oleh Proxy Neriah Pro (Order otomatis ditandai gagal — tidak menggantung)"
                  : "QRIS was not issued by Neriah Pro Proxy (Order closed cleanly — no indefinite hold)"}
              </span>
            </div>
            {order.warning && (
              <p className="break-words text-[11px] leading-relaxed text-foreground/85">
                {order.warning}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="rounded-[6px] border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] text-foreground">
              {order.orderCode}
            </span>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(order.orderCode);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1800);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              {copiedCode ? <Check className="h-3 w-3 text-[var(--phase-2-accent)]" /> : <Copy className="h-3 w-3" />}
              {copiedCode ? (isId ? "Tersalin" : "Copied") : isId ? "Salin Kode" : "Copy Code"}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {onRetry && (
              <ActionButton
                onClick={onRetry}
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
              >
                {isId ? "Coba Lagi" : "Try Again"}
              </ActionButton>
            )}
            <button
              type="button"
              onClick={onBack}
              className="cursor-pointer rounded-[8px] border border-border px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {isId ? "Ganti Paket" : "Change Plan"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-[12px] border border-[var(--node-border)] bg-background p-5 text-center">
          {/* Anti-Hold-Forever Live Countdown Rail */}
          <div
            data-payment-countdown
            className={`w-full rounded-[10px] border px-3.5 py-2.5 ${
              isUrgent
                ? "border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/55"
                : "border-border bg-secondary/45"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <Clock
                  className={`h-3.5 w-3.5 ${
                    isUrgent ? "text-[var(--phase-3-accent)]" : "text-[var(--phase-2-accent)]"
                  }`}
                  aria-hidden="true"
                />
                {isId ? "Batas waktu bayar otomatis batal" : "Auto-cancel countdown"}
              </span>
              <span
                className={`font-mono text-sm font-bold tabular-nums ${
                  isUrgent ? "text-[var(--phase-3-accent)]" : "text-foreground"
                }`}
              >
                {formatCountdownMMSS(secondsLeft)}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border/70">
              <div
                aria-hidden="true"
                className={`today-path-fill h-full w-full origin-left rounded-full ${
                  isUrgent ? "bg-[var(--phase-3-accent)]" : "bg-[var(--phase-2-accent)]"
                }`}
                style={{ transform: `scaleX(${progressRatio})` }}
              />
            </div>
          </div>

          {qrRenderUrl ? (
            <>
              <div className="rounded-[12px] border border-border bg-white p-3.5 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic Midtrans/QRIS image URL */}
                <img
                  src={qrRenderUrl}
                  alt={`QRIS ${order.merchantDisplayName}`}
                  className="h-56 w-56 object-contain"
                />
                <p className="mt-2 text-[11px] font-bold tracking-wide text-zinc-900">
                  NMID — {order.merchantDisplayName.toUpperCase()}
                </p>
              </div>

              <ol className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <li>1. {isId ? "Buka GoPay / OVO / DANA / M-Banking" : "Open any QRIS e-wallet or bank app"}</li>
                <li>2. {isId ? "Pindai kode QRIS di atas" : "Scan the QRIS code above"}</li>
                <li>3. {isId ? "Paket aktif otomatis" : "Plan upgrades automatically"}</li>
              </ol>
            </>
          ) : order.checkoutUrl ? (
            <div className="w-full space-y-2.5">
              {missingCardNotice && (
                <div
                  data-card-channel-notice
                  className="flex items-start gap-2.5 rounded-[10px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/65 px-3.5 py-2.5 text-left text-[11px] leading-relaxed text-foreground"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-3-accent)]"
                    aria-hidden="true"
                  />
                  <span>
                    {isId ? (
                      <>
                        <strong>Info Kanal Merchant ({order.merchantDisplayName}):</strong> Saat ini sesi Midtrans Snap dari server proxy baru membuka <strong>QRIS &amp; GoPay</strong>. Anda dapat langsung membayar lewat QRIS di bawah, atau admin dapat mengaktifkan <strong>Kartu Kredit/Debit (Visa/Mastercard/JCB)</strong> &amp; <strong>Virtual Account</strong> di Dashboard Midtrans + meneruskan <code className="font-mono">enabled_payments</code> pada proxy Laravel (contoh lengkap tersedia di <code className="font-mono">/admin</code>).
                      </>
                    ) : (
                      <>
                        <strong>Merchant Channel Notice ({order.merchantDisplayName}):</strong> The upstream Midtrans Snap proxy currently enables <strong>QRIS &amp; GoPay</strong> only. You can pay via QRIS below now, or enable <strong>Credit/Debit Card (Visa/Mastercard/JCB)</strong> &amp; <strong>Virtual Account</strong> in the Midtrans Dashboard and forward <code className="font-mono">enabled_payments</code> in the Laravel proxy (see <code className="font-mono">/admin</code>).
                      </>
                    )}
                  </span>
                </div>
              )}
              <div className="w-full overflow-hidden rounded-[12px] border border-border bg-white shadow-sm">
                <iframe
                  data-midtrans-snap-frame
                  src={order.checkoutUrl}
                  title={`Midtrans Snap Checkout — ${order.merchantDisplayName}`}
                  allow="payment"
                  className="h-[520px] w-full border-0 sm:h-[560px]"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {isId
                  ? "Pilih Kartu Kredit/Debit (Visa, Mastercard, JCB), QRIS, GoPay, OVO, DANA, ShopeePay, atau Virtual Account langsung di layar Midtrans di atas. Untuk pengalaman layar penuh, klik \"Buka di Tab Baru\"."
                  : "Pick Credit/Debit Card (Visa, Mastercard, JCB), QRIS, GoPay, OVO, DANA, ShopeePay, or Bank Virtual Account directly in the Midtrans checkout above. For full-screen checkout, click \"Open in New Tab\"."}
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="rounded-[6px] border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] text-foreground">
              {order.orderCode}
            </span>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(order.orderCode);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1800);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              {copiedCode ? <Check className="h-3 w-3 text-[var(--phase-2-accent)]" /> : <Copy className="h-3 w-3" />}
              {copiedCode ? (isId ? "Tersalin" : "Copied") : isId ? "Salin Kode" : "Copy Code"}
            </button>
            <span
              data-sync-mode="webhook-broadcast"
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
            >
              <ShieldCheck className="h-3 w-3 text-[var(--phase-2-accent)]" aria-hidden="true" />
              {isId
                ? "Aktivasi otomatis via webhook & realtime push"
                : "Auto-activates via webhook & realtime push"}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {order.checkoutUrl && (
              <a
                href={order.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {isId ? "Buka di Tab Baru" : "Open in New Tab"}
              </a>
            )}
            <ActionButton
              loading={checking}
              onClick={handleManualCheck}
              icon={<RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-4 py-2 text-xs font-semibold text-[var(--phase-2-accent)] transition-opacity hover:opacity-90"
            >
              {isId ? "Saya Sudah Bayar (Cek Status)" : "I've Paid (Check Status)"}
            </ActionButton>
            <ActionButton
              loading={cancelling}
              onClick={handleCancelOrder}
              data-cancel-order
              icon={<XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/15"
            >
              {isId ? "Batalkan Pesanan" : "Cancel Order"}
            </ActionButton>
          </div>
        </div>
      )}
    </div>
  );
}

interface PricingModalProps {
  onClose: () => void;
  highlightTier?: "basic" | "pro";
  contextReason?: string;
}

function PricingModalContent({ onClose, highlightTier, contextReason }: PricingModalProps) {
  const { user, planInfo, refreshPlan } = useAuth();
  const locale = useLocale();
  const isId = locale === "id";
  const tt = useTranslations("toast");
  const surfaceRef = useRef<HTMLDivElement>(null);
  const plansAnchorRef = useRef<HTMLDivElement>(null);
  const checkoutSectionRef = useRef<HTMLDivElement>(null);

  const [cycle, setCycle] = useState<"monthly" | "annual">("annual");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodPreference>("all");
  const [merchantName, setMerchantName] = useState("Neriah Pro");
  const [prices, setPrices] = useState<LivePrices>({
    basicMonthlyIdr: 49000,
    basicAnnualIdr: 470000,
    proMonthlyIdr: 129000,
    proAnnualIdr: 1190000,
  });
  const [checkoutBusy, setCheckoutBusy] = useState<"basic" | "pro" | null>(null);
  const [activeOrder, setActiveOrder] = useState<QrisOrderState | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    animateSurfaceEntrance(surfaceRef.current);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    fetch("/api/payments/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.prices) setPrices(j.prices);
        if (j?.merchantDisplayName) setMerchantName(j.merchantDisplayName);
      })
      .catch(() => {});
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Smoothly animate & scroll down to the Neriah Pro checkout section BELOW the plan cards
  const activeOrderCode = activeOrder?.orderCode ?? null;
  useEffect(() => {
    if (!activeOrderCode) return;
    const raf = window.requestAnimationFrame(() => {
      const target = checkoutSectionRef.current;
      if (!target) return;
      animateSurfaceEntrance(target);
      target.scrollIntoView({
        behavior: shouldReduceMotion() ? "auto" : "smooth",
        block: "start",
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeOrderCode]);

  const handleStartCheckout = async (tier: "basic" | "pro", forceNew = false) => {
    if (!user) {
      onClose();
      triggerLoginModal();
      return;
    }
    // 0ms smooth re-scroll if the buyer clicks the already-selected pending plan card
    if (
      !forceNew &&
      activeOrder &&
      activeOrder.connected &&
      activeOrder.status === "pending" &&
      activeOrder.planTier === tier &&
      activeOrder.billingCycle === cycle &&
      (activeOrder.paymentMethod ?? "all") === paymentMethod
    ) {
      checkoutSectionRef.current?.scrollIntoView({
        behavior: shouldReduceMotion() ? "auto" : "smooth",
        block: "start",
      });
      return;
    }
    setCheckoutBusy(tier);
    setErrMsg(null);
    try {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planTier: tier,
          billingCycle: cycle,
          paymentMethod,
          locale: isId ? "id" : "en",
          forceNew,
        }),
      });
      const json = (await res.json()) as QrisOrderState & { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        const msg = json.error || tt("saveFailed");
        setErrMsg(msg);
        notify.error(msg, { onRetry: () => handleStartCheckout(tier, forceNew) });
        return;
      }
      setActiveOrder(json);
      if (json.connected) {
        notify.created(tt("checkoutReady"), {
          id: `pay-${json.orderCode}`,
          description: tt("checkoutReadyDesc", { code: json.orderCode, merchant: json.merchantDisplayName }),
        });
      } else {
        notify.error(
          isId ? "Koneksi QRIS Neriah Pro gagal" : "Neriah Pro QRIS gateway error",
          {
            id: `pay-err-${json.orderCode}`,
            description: json.warning || undefined,
          }
        );
      }
    } catch {
      setErrMsg(tt("networkError"));
      notify.error(tt("networkError"), { onRetry: () => handleStartCheckout(tier, forceNew) });
    } finally {
      setCheckoutBusy(null);
    }
  };

  const scrollBackToPlans = () => {
    setActiveOrder(null);
    plansAnchorRef.current?.scrollIntoView({
      behavior: shouldReduceMotion() ? "auto" : "smooth",
      block: "start",
    });
  };

  const currentPlan = planInfo?.plan || "free";

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-[var(--dialog-scrim)] p-3 backdrop-blur-sm sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={surfaceRef}
        role="dialog"
        aria-modal="true"
        aria-label={isId ? "Pembayaran Paket ScheduleX" : "ScheduleX Plan Checkout"}
        className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-[16px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 shadow-2xl sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="absolute right-4 top-4 cursor-pointer rounded-[8px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <div ref={plansAnchorRef} className="mb-5 scroll-mt-4 pr-8">
          <h2 className="text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">
            {isId
              ? "Upgrade Skill & Jadwal Lebih Cepat untuk Anak, Remaja & Dewasa Muda"
              : "Accelerate Mastery & Dynamic Schedules for Kids, Teens & Young Adults"}
          </h2>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {isId
              ? `Pembayaran resmi Midtrans via ${merchantName} (Kartu Kredit/Debit Visa · Mastercard · JCB, QRIS, GoPay, Virtual Account), aktif instan setelah verifikasi webhook.`
              : `Official Midtrans checkout via ${merchantName} (Credit/Debit Card Visa · Mastercard · JCB, QRIS, GoPay, Bank VA), activated automatically upon webhook confirmation.`}
          </p>
          {contextReason && (
            <p className="mt-2 rounded-[8px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/60 px-3 py-1.5 text-xs font-medium text-[var(--phase-3-accent)]">
              {contextReason}
            </p>
          )}
        </div>

        {/* Billing Cycle Switcher */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-[10px] border border-border bg-secondary/50 p-1">
            <button
              type="button"
              onClick={() => setCycle("monthly")}
              className={`cursor-pointer rounded-[7px] px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                cycle === "monthly"
                  ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {isId ? "Bulanan" : "Monthly"}
            </button>
            <button
              type="button"
              onClick={() => setCycle("annual")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                cycle === "annual"
                  ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {isId ? "Tahunan" : "Annual"}
              <span className="rounded-full bg-[var(--phase-2-tint)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--phase-2-accent)]">
                {isId ? "Hemat 23%" : "Save 23%"}
              </span>
            </button>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-[var(--phase-2-accent)]" aria-hidden="true" />
            {isId
              ? `Merchant resmi ${merchantName} (Midtrans Production · 3DS)`
              : `Official merchant ${merchantName} (Midtrans Production · 3DS)`}
          </span>
        </div>

        {/* Multi-Method Payment Selector (Card, QRIS, VA) */}
        <div className="mb-5">
          <PaymentMethodSelector
            value={paymentMethod}
            onChange={setPaymentMethod}
            isId={isId}
            compact
          />
        </div>

        {errMsg && (
          <div className="mb-4 rounded-[9px] border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive">
            {errMsg}
          </div>
        )}

        <div data-pricing-cards className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {SAAS_TIERS.map((tier) => {
            const isPopular = highlightTier ? tier.id === highlightTier : Boolean(tier.popular);
            const isCurrent = currentPlan === tier.id;
            const isSelectedCheckout = activeOrder?.planTier === tier.id && activeOrder.status === "pending";
            const priceIdr =
              tier.id === "free"
                ? 0
                : tier.id === "basic"
                  ? cycle === "annual"
                    ? Math.round(prices.basicAnnualIdr / 12)
                    : prices.basicMonthlyIdr
                  : cycle === "annual"
                    ? Math.round(prices.proAnnualIdr / 12)
                    : prices.proMonthlyIdr;
            const billedTotal =
              tier.id === "basic"
                ? prices.basicAnnualIdr
                : tier.id === "pro"
                  ? prices.proAnnualIdr
                  : 0;

            return (
              <div
                key={tier.id}
                className={`flex flex-col justify-between rounded-[12px] border p-4 transition-colors ${
                  isSelectedCheckout
                    ? "border-2 border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)]/30"
                    : isPopular
                      ? "border-2 border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/25"
                      : "border-border bg-background/70"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">
                      {isId ? tier.nameId : tier.nameEn}
                    </h3>
                    {isSelectedCheckout ? (
                      <span className="rounded-full bg-[var(--phase-2-accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--phase-on-accent)]">
                        {isId ? "Dipilih" : "Selected"}
                      </span>
                    ) : isPopular ? (
                      <span className="rounded-full bg-[var(--phase-0-accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--phase-on-accent)]">
                        {isId ? "Paling populer" : "Most popular"}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[11px] font-medium text-[var(--phase-1-accent)]">
                    {isId ? tier.audienceId : tier.audienceEn}
                  </p>

                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="font-mono text-2xl font-extrabold text-foreground tabular-nums">
                      {formatIdr(priceIdr)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      /{isId ? "bln" : "mo"}
                    </span>
                  </div>
                  {tier.id !== "free" && cycle === "annual" && (
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {isId ? `Ditagih ${formatIdr(billedTotal)}/tahun` : `Billed ${formatIdr(billedTotal)}/yr`}
                    </p>
                  )}

                  <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                    {isId ? tier.taglineId : tier.taglineEn}
                  </p>

                  <ul className="mt-4 space-y-2 text-xs text-foreground">
                    {(isId ? tier.featuresId : tier.featuresEn).map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5">
                  {tier.id === "free" ? (
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full cursor-pointer rounded-[9px] border border-border bg-secondary px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
                    >
                      {isCurrent
                        ? isId
                          ? "Paket Aktif Saat Ini"
                          : "Current Active Plan"
                        : isId
                          ? "Lanjut Pakai Gratis"
                          : "Continue Free"}
                    </button>
                  ) : (
                    <ActionButton
                      loading={checkoutBusy === tier.id}
                      disabled={isCurrent}
                      onClick={() => handleStartCheckout(tier.id as "basic" | "pro")}
                      icon={
                        checkoutBusy === tier.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : paymentMethod === "credit_card" ? (
                          <CreditCard className="h-3.5 w-3.5" />
                        ) : paymentMethod === "bank_transfer" ? (
                          <Landmark className="h-3.5 w-3.5" />
                        ) : (
                          <QrCode className="h-3.5 w-3.5" />
                        )
                      }
                      className={`flex w-full items-center justify-center gap-1.5 rounded-[9px] px-3 py-2.5 text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-50 ${
                        isPopular
                          ? "bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]"
                          : "bg-primary text-primary-foreground"
                      }`}
                    >
                      {isCurrent
                        ? isId
                          ? "Paket Aktif Anda"
                          : "Your Active Plan"
                        : isSelectedCheckout
                          ? isId
                            ? "Lihat Pembayaran di Bawah"
                            : "View Checkout Below"
                          : getCheckoutButtonLabel({ paymentMethod, merchantName, isId })}
                    </ActionButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Neriah Pro Payment Panel — always revealed BELOW the plan cards with smooth scroll */}
        {activeOrder && (
          <div
            ref={checkoutSectionRef}
            data-checkout-panel
            className="mt-6 scroll-mt-4 border-t border-border pt-6"
          >
            <QrisCheckoutView
              key={activeOrder.orderCode}
              order={activeOrder}
              isId={isId}
              onPaid={() => {
                void refreshPlan();
              }}
              onBack={scrollBackToPlans}
              onRetry={() => void handleStartCheckout(activeOrder.planTier, true)}
              onNavigateAfterPaid={onClose}
            />
          </div>
        )}

        <p className="mt-4 text-center text-[11px] text-muted-foreground">
          {isId
            ? "Bisa batal kapan saja tanpa perpanjangan paksa — lanjutkan gratis jika belum siap upgrade."
            : "Cancel anytime with no forced renewal — stay on the free plan until you are ready."}
        </p>
      </div>
    </div>
  );
}

export function PricingModal({ onClose, highlightTier, contextReason }: PricingModalProps) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <PricingModalContent
      onClose={onClose}
      highlightTier={highlightTier}
      contextReason={contextReason}
    />,
    document.body
  );
}

export function UpgradeButton() {
  const [showPricing, setShowPricing] = useState(false);
  const locale = useLocale();
  const isId = locale === "id";

  return (
    <>
      <button
        type="button"
        onClick={() => setShowPricing(true)}
        className="rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-0-accent)] transition-colors hover:bg-accent sm:text-sm"
      >
        {isId ? "Upgrade Pro" : "Upgrade Pro"}
      </button>
      {showPricing && <PricingModal onClose={() => setShowPricing(false)} />}
    </>
  );
}
