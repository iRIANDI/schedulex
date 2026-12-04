"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";
import { formatIdr } from "@/lib/rbac";
import { createClient as createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  getPaymentBroadcastChannelName,
  PAYMENT_BROADCAST_EVENT,
  PAYMENT_IFRAME_RETURN_MESSAGE,
} from "@/lib/payment-sync";
import { animateSurfaceEntrance } from "@/lib/motion";

type PaymentStatusValue = "pending" | "paid" | "expired" | "cancelled" | "failed";

interface VerifiedOrderPayload {
  orderCode: string;
  status: PaymentStatusValue;
  planTier?: string;
  amountIdr?: number;
  merchantDisplayName?: string;
  paidAt?: string | null;
}

function PaymentReturnContent() {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const isId = locale === "id";
  const router = useRouter();
  const tt = useTranslations("toast");
  const { user, loading: authLoading, refreshPlan } = useAuth();
  const cardRef = useRef<HTMLDivElement>(null);

  // Midtrans Snap appends `order_id`; our custom return_url passes `order_code`
  const orderCode = (
    searchParams.get("order_code") ||
    searchParams.get("order_id") ||
    ""
  ).trim();

  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [order, setOrder] = useState<VerifiedOrderPayload | null>(null);
  const [errorKind, setErrorKind] = useState<"missing" | "unauth" | "not_found" | "network" | null>(
    null
  );
  const [autoRedirectSec, setAutoRedirectSec] = useState<number | null>(null);
  const announcedPaidRef = useRef(false);

  useEffect(() => {
    animateSurfaceEntrance(cardRef.current);
  }, []);

  // Break out cleanly if Midtrans redirected inside our embedded Snap iframe
  useEffect(() => {
    if (typeof window === "undefined" || !orderCode) return;
    if (window.self !== window.top) {
      try {
        window.top?.postMessage(
          { type: PAYMENT_IFRAME_RETURN_MESSAGE, orderCode },
          window.location.origin
        );
      } catch {
        // Cross-origin frame parent — render standalone receipt below
      }
    }
  }, [orderCode]);

  const handlePaidTransition = useCallback(() => {
    if (announcedPaidRef.current) return;
    announcedPaidRef.current = true;
    setAutoRedirectSec(5);
    void refreshPlan();
    notify.reward(tt("paymentConfirmed"), {
      id: `pay-return-${orderCode}`,
      description: tt("paymentConfirmedDesc"),
    });
  }, [orderCode, refreshPlan, tt]);

  const verifyWithServer = useCallback(
    async (opts?: { manual?: boolean; force?: boolean }) => {
      if (!orderCode) {
        setErrorKind("missing");
        setLoading(false);
        return;
      }
      const isManual = Boolean(opts?.manual);
      const forceFlag = Boolean(opts?.force || isManual);
      if (isManual) setChecking(true);

      try {
        const res = await fetch(
          `/api/payments/status?orderCode=${encodeURIComponent(orderCode)}${forceFlag ? "&force=1" : ""}`,
          { cache: "no-store" }
        );
        if (res.status === 401) {
          setErrorKind("unauth");
          return;
        }
        if (res.status === 404) {
          setErrorKind("not_found");
          return;
        }
        if (!res.ok) {
          setErrorKind("network");
          return;
        }

        const json = (await res.json()) as {
          orderCode?: string;
          status?: PaymentStatusValue;
          planTier?: string;
          amountIdr?: number;
          merchantDisplayName?: string;
          paidAt?: string | null;
        };
        setErrorKind(null);
        const verified: VerifiedOrderPayload = {
          orderCode: json.orderCode || orderCode,
          status: json.status || "pending",
          planTier: json.planTier,
          amountIdr: json.amountIdr,
          merchantDisplayName: json.merchantDisplayName || "Neriah Pro",
          paidAt: json.paidAt ?? null,
        };
        setOrder(verified);

        if (verified.status === "paid") {
          handlePaidTransition();
        } else if (isManual && verified.status === "pending") {
          notify.info(
            isId ? "Menunggu verifikasi webhook" : "Waiting for webhook verification",
            {
              id: `pay-return-pending-${orderCode}`,
              description: isId
                ? "Transaksi masih diproses oleh Midtrans / Neriah Pro. Halaman ini akan otomatis aktif begitu webhook masuk."
                : "Transaction is still settling via Midtrans / Neriah Pro. This page will unlock automatically once the webhook arrives.",
            }
          );
        }
      } catch {
        setErrorKind("network");
      } finally {
        setLoading(false);
        if (isManual) setChecking(false);
      }
    },
    [handlePaidTransition, isId, orderCode]
  );

  // Run one authoritative server check once auth finishes hydrating
  useEffect(() => {
    if (authLoading) return;
    if (!orderCode) {
      setErrorKind("missing");
      setLoading(false);
      return;
    }
    if (!user) {
      setErrorKind("unauth");
      setLoading(false);
      return;
    }
    void verifyWithServer({ manual: false, force: true });
  }, [authLoading, orderCode, user, verifyWithServer]);

  // Listen for Zero-WAL Supabase Realtime Broadcast while status is still `pending`
  useEffect(() => {
    if (!orderCode || !user || order?.status !== "pending") return;
    let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    try {
      supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(getPaymentBroadcastChannelName(orderCode))
        .on("broadcast", { event: PAYMENT_BROADCAST_EVENT }, (msg) => {
          const payload = msg.payload as {
            status?: PaymentStatusValue;
            planTier?: string | null;
            paidAt?: string | null;
          } | null;
          const next = payload?.status;
          if (next === "paid" || next === "expired" || next === "cancelled" || next === "failed") {
            setOrder((prev) =>
              prev
                ? {
                    ...prev,
                    status: next,
                    planTier: payload?.planTier || prev.planTier,
                    paidAt: payload?.paidAt || prev.paidAt,
                  }
                : prev
            );
            if (next === "paid") {
              handlePaidTransition();
            }
          }
        })
        .subscribe();
    } catch {
      // Realtime unavailable; user can click manual check
    }
    return () => {
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [handlePaidTransition, order?.status, orderCode, user]);

  // Gentle cancellable auto-redirect to `/schedule` once confirmed `paid`
  useEffect(() => {
    if (order?.status !== "paid" || autoRedirectSec === null) return;
    if (autoRedirectSec <= 0) {
      router.push("/schedule");
      return;
    }
    const t = window.setTimeout(() => {
      setAutoRedirectSec((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [autoRedirectSec, order?.status, router]);

  const planLabel =
    order?.planTier === "pro"
      ? "Mastery Pro"
      : order?.planTier === "basic"
        ? "Scholar"
        : "ScheduleX";

  return (
    <main className="mx-auto flex min-h-[72vh] max-w-2xl items-center justify-center px-4 py-12 sm:px-6">
      <div
        ref={cardRef}
        data-payment-return-card
        className="w-full rounded-[16px] border border-[var(--node-border)] bg-[var(--node-surface)] p-6 shadow-xl sm:p-8"
      >
        {loading ? (
          <div className="space-y-4 py-8 text-center">
            <Loader2
              className="mx-auto h-10 w-10 animate-spin text-[var(--phase-0-accent)]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground">
                {isId ? "Memverifikasi Pembayaran Anda" : "Verifying Your Payment"}
              </h1>
              <p className="mx-auto max-w-[46ch] text-xs leading-relaxed text-muted-foreground">
                {isId
                  ? "Menyinkronkan status pesanan secara aman dengan server ScheduleX dan webhook Neriah Pro."
                  : "Securely confirming your order status with ScheduleX and the Neriah Pro webhook."}
              </p>
            </div>
          </div>
        ) : errorKind === "unauth" ? (
          <div className="space-y-5 py-4 text-center">
            <ShieldCheck
              className="mx-auto h-11 w-11 text-[var(--phase-0-accent)]"
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground">
                {isId ? "Masuk untuk Melihat Status Pesanan" : "Sign In to View Order Status"}
              </h1>
              <p className="mx-auto max-w-[48ch] text-xs leading-relaxed text-muted-foreground">
                {isId
                  ? "Demi keamanan akun Anda, detail verifikasi pembayaran hanya ditampilkan saat Anda masuk menggunakan akun yang melakukan transaksi."
                  : "For account security, payment verification details are displayed only while signed into the purchasing account."}
              </p>
            </div>
            {orderCode && (
              <div className="inline-block rounded-[8px] border border-border bg-secondary px-3 py-1 font-mono text-xs text-foreground">
                {orderCode}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => triggerLoginModal()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] bg-[var(--phase-0-accent)] px-4 py-2.5 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
              >
                {isId ? "Masuk ke Akun" : "Sign In"}
              </button>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {isId ? "Kembali ke Paket" : "Back to Plans"}
              </Link>
            </div>
          </div>
        ) : errorKind === "missing" || errorKind === "not_found" || errorKind === "network" ? (
          <div className="space-y-5 py-4 text-center">
            <XCircle
              className="mx-auto h-11 w-11 text-[var(--phase-3-accent)]"
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground">
                {errorKind === "network"
                  ? isId
                    ? "Gagal Memuat Status Pesanan"
                    : "Unable to Reach Order Status"
                  : isId
                    ? "Kode Pesanan Tidak Ditemukan"
                    : "Order Reference Not Found"}
              </h1>
              <p className="mx-auto max-w-[48ch] text-xs leading-relaxed text-muted-foreground">
                {errorKind === "network"
                  ? isId
                    ? "Koneksi sementara terganggu. Klik coba lagi atau buka halaman Paket untuk memeriksa status langganan Anda."
                    : "Temporary network issue. Retry below or return to Plans to inspect your subscription status."
                  : isId
                    ? "Tautan pengembalian pembayaran tidak memiliki kode order aktif untuk akun ini. Anda dapat memilih paket kembali di halaman Harga."
                    : "This return link does not match an active order on your account. You can choose a plan again on the Pricing page."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {errorKind === "network" && orderCode && (
                <ActionButton
                  loading={checking}
                  onClick={() => verifyWithServer({ manual: true, force: true })}
                  icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[9px] bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  {isId ? "Coba Lagi" : "Try Again"}
                </ActionButton>
              )}
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {isId ? "Ke Halaman Paket" : "Go to Pricing"}
              </Link>
            </div>
          </div>
        ) : order?.status === "paid" ? (
          <div className="space-y-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]">
              <CheckCircle2
                className="h-8 w-8 text-[var(--phase-2-accent)]"
                aria-hidden="true"
              />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-foreground">
                {isId ? "Pembayaran Berhasil! Paket Aktif." : "Payment Confirmed! Plan Active."}
              </h1>
              <p className="mx-auto max-w-[50ch] text-sm leading-relaxed text-muted-foreground">
                {isId
                  ? `Terima kasih! Paket ${planLabel} Anda sudah terverifikasi otomatis oleh webhook ${order.merchantDisplayName || "Neriah Pro"} dan siap digunakan sekarang.`
                  : `Thank you! Your ${planLabel} plan has been verified automatically via the ${order.merchantDisplayName || "Neriah Pro"} webhook and is ready to use.`}
              </p>
            </div>

            <dl className="mx-auto grid max-w-md grid-cols-2 gap-3 rounded-[12px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/45 p-4 text-left text-xs">
              <div>
                <dt className="text-[11px] text-muted-foreground">
                  {isId ? "Kode Pesanan" : "Order Code"}
                </dt>
                <dd className="mt-0.5 font-mono font-semibold text-foreground">{order.orderCode}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">
                  {isId ? "Paket Aktif" : "Active Plan"}
                </dt>
                <dd className="mt-0.5 font-semibold text-[var(--phase-2-accent)]">{planLabel}</dd>
              </div>
              {typeof order.amountIdr === "number" && order.amountIdr > 0 && (
                <div>
                  <dt className="text-[11px] text-muted-foreground">
                    {isId ? "Nominal Dibayar" : "Amount Paid"}
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                    {formatIdr(order.amountIdr)}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[11px] text-muted-foreground">Merchant</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {order.merchantDisplayName || "Neriah Pro"}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Link
                href="/schedule"
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[var(--phase-2-accent)] px-5 py-2.5 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
              >
                {isId ? "Buka Jadwal Dinamis" : "Open Dynamic Schedule"}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/tree"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
              >
                {isId ? "Jelajahi Pohon Skill" : "Explore Skill Tree"}
              </Link>
            </div>

            {autoRedirectSec !== null && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setAutoRedirectSec(null)}
                  className="cursor-pointer text-[11px] text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
                >
                  {isId
                    ? `Mengalihkan otomatis ke Jadwal Dinamis dalam ${autoRedirectSec} detik — klik untuk tetap di sini`
                    : `Redirecting to Dynamic Schedule in ${autoRedirectSec}s — click to stay here`}
                </button>
              </div>
            )}
          </div>
        ) : order?.status === "pending" ? (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]">
              <Clock className="h-7 w-7 text-[var(--phase-3-accent)]" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground">
                {isId ? "Menunggu Konfirmasi Webhook Pembayaran" : "Waiting for Payment Webhook"}
              </h1>
              <p className="mx-auto max-w-[50ch] text-xs leading-relaxed text-muted-foreground">
                {isId
                  ? `Order ${order.orderCode} masih berstatus menunggu. Bila Anda baru saja menyelesaikan pembayaran di Midtrans / e-wallet, halaman ini akan otomatis berubah menjadi aktif saat webhook masuk.`
                  : `Order ${order.orderCode} is still pending. If you just completed payment in Midtrans / your e-wallet, this page will unlock automatically once the webhook arrives.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <ActionButton
                loading={checking}
                onClick={() => verifyWithServer({ manual: true, force: true })}
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-4 py-2.5 text-xs font-semibold text-[var(--phase-2-accent)] transition-opacity hover:opacity-90"
              >
                {isId ? "Cek Status Sekarang" : "Check Status Now"}
              </ActionButton>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {isId ? "Kembali ke Paket" : "Back to Pricing"}
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5 text-center">
            <XCircle
              className="mx-auto h-11 w-11 text-[var(--phase-3-accent)]"
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground">
                {order?.status === "cancelled"
                  ? isId
                    ? "Pembayaran Dibatalkan"
                    : "Payment Cancelled"
                  : isId
                    ? "Sesi Pembayaran Berakhir"
                    : "Payment Session Ended"}
              </h1>
              <p className="mx-auto max-w-[48ch] text-xs leading-relaxed text-muted-foreground">
                {isId
                  ? `Order ${order?.orderCode || orderCode} ditutup secara aman (anti-hold) dan tidak ada saldo yang terpotong. Anda dapat membuat transaksi baru kapan saja.`
                  : `Order ${order?.orderCode || orderCode} was closed safely (anti-hold) with zero funds charged. You can start a fresh checkout anytime.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--phase-0-accent)] px-4 py-2.5 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
              >
                {isId ? "Pilih Paket Kembali" : "Choose a Plan Again"}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/schedule"
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
              >
                {isId ? "Lanjut ke Jadwal Gratis" : "Continue to Free Schedule"}
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function PaymentReturnPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-[72vh] max-w-2xl items-center justify-center px-4 py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
        </main>
      }
    >
      <PaymentReturnContent />
    </Suspense>
  );
}
