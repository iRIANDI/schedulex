"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "next-intl";
import {
  Check,
  QrCode,
  Sparkles,
  ShieldCheck,
  X,
  Clock,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Copy,
  AlertTriangle,
} from "lucide-react";
import { useAuth } from "./auth/auth-provider";
import { triggerLoginModal } from "./auth/login-button";
import { SAAS_TIERS, formatIdr } from "@/lib/rbac";
import { ActionButton } from "@/components/ui/action-button";
import { animateSurfaceEntrance } from "@/lib/motion";
import { notify } from "@/components/ui/toast";
import { useTranslations } from "next-intl";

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
  amountIdr: number;
  merchantDisplayName: string;
  status: "pending" | "paid" | "expired" | "failed";
  connected: boolean;
  qrisImageUrl: string | null;
  qrisString: string | null;
  checkoutUrl: string | null;
  expiresAt: string;
  warning: string | null;
}

interface PricingModalProps {
  onClose: () => void;
  highlightTier?: "basic" | "pro";
  contextReason?: string;
}

export function QrisCheckoutView({
  order,
  isId,
  onPaid,
  onBack,
}: {
  order: QrisOrderState;
  isId: boolean;
  onPaid: () => void;
  onBack: () => void;
}) {
  const [status, setStatus] = useState(order.status);
  const tt = useTranslations("toast");
  const [copiedCode, setCopiedCode] = useState(false);
  const [checking, setChecking] = useState(false);

  const pollStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch(`/api/payments/status?orderCode=${encodeURIComponent(order.orderCode)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { status?: QrisOrderState["status"] };
        if (json.status) {
          setStatus(json.status);
          if (json.status === "paid") {
            notify.reward(tt("paymentConfirmed"), {
              id: `pay-${order.orderCode}`,
              description: tt("paymentConfirmedDesc"),
            });
            onPaid();
          }
        }
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (status === "paid") return;
    const timer = setInterval(() => {
      void pollStatus();
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.orderCode, status]);

  const qrRenderUrl =
    order.qrisImageUrl ||
    (order.qrisString
      ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(order.qrisString)}`
      : null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/55 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <QrCode className="h-5 w-5 text-[var(--phase-2-accent)]" />
          <div>
            <p className="text-xs font-bold text-foreground">
              QRIS Resmi · Merchant: {order.merchantDisplayName}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Midtrans Production Gateway · GoPay, OVO, DANA, ShopeePay, BCA, Mandiri, BRI, BNI
            </p>
          </div>
        </div>
        <span className="font-mono text-sm font-bold text-[var(--phase-2-accent)] tabular-nums">
          {formatIdr(order.amountIdr)}
        </span>
      </div>

      {status === "paid" ? (
        <div className="space-y-3 rounded-[12px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] p-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[var(--phase-2-accent)]" />
          <h3 className="text-lg font-bold text-foreground">
            {isId ? "Pembayaran Berhasil! Paket Aktif." : "Payment Confirmed! Plan Upgraded."}
          </h3>
          <p className="text-xs text-muted-foreground">
            Order <span className="font-mono font-semibold">{order.orderCode}</span> telah terverifikasi otomatis.
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-[12px] border border-[var(--node-border)] bg-background p-5 text-center">
          {qrRenderUrl ? (
            <div className="rounded-[12px] border border-border bg-white p-3 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element -- dynamic Midtrans/QRIS image URL */}
              <img
                src={qrRenderUrl}
                alt={`QRIS ${order.merchantDisplayName}`}
                className="h-56 w-56 object-contain"
              />
              <p className="mt-2 text-[11px] font-bold tracking-wide text-zinc-900">
                NMID · {order.merchantDisplayName.toUpperCase()}
              </p>
            </div>
          ) : (
            <div className="w-full space-y-2 rounded-[10px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/60 p-4 text-left text-xs">
              <div className="flex items-start gap-2 font-semibold text-[var(--phase-3-accent)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {isId
                    ? "Order sudah tercatat di Backend Admin (Menunggu koneksi kunci Proxy Neriah Pro)"
                    : "Order logged in Admin Backend (Awaiting Neriah Pro Proxy Key setup)"}
                </span>
              </div>
              {order.warning && <p className="text-[11px] text-muted-foreground">{order.warning}</p>}
            </div>
          )}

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
              className="inline-flex items-center gap-1 rounded-[6px] border border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {copiedCode ? <Check className="h-3 w-3 text-[var(--phase-2-accent)]" /> : <Copy className="h-3 w-3" />}
              {copiedCode ? "Tersalin" : "Salin Kode"}
            </button>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Clock className="h-3 w-3" />
              {isId ? "Cek status otomatis tiap 5 detik" : "Auto-checking every 5s"}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {order.checkoutUrl && (
              <a
                href={order.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {isId ? "Buka Halaman Pembayaran Neriah Pro" : "Open Neriah Pro Checkout"}
              </a>
            )}
            <ActionButton
              loading={checking}
              onClick={pollStatus}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-4 py-2 text-xs font-semibold text-[var(--phase-2-accent)]"
            >
              {isId ? "Saya Sudah Bayar · Cek Status" : "I've Paid · Check Status"}
            </ActionButton>
            <button
              type="button"
              onClick={onBack}
              className="rounded-[8px] border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
            >
              {isId ? "Ganti Paket" : "Change Plan"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PricingModalContent({ onClose, highlightTier, contextReason }: PricingModalProps) {
  const { user, planInfo, refreshPlan } = useAuth();
  const locale = useLocale();
  const isId = locale === "id";
  const tt = useTranslations("toast");
  const surfaceRef = useRef<HTMLDivElement>(null);

  const [cycle, setCycle] = useState<"monthly" | "annual">("annual");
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
    fetch("/api/payments/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.prices) setPrices(j.prices);
        if (j?.merchantDisplayName) setMerchantName(j.merchantDisplayName);
      })
      .catch(() => {});
  }, []);

  const handleStartCheckout = async (tier: "basic" | "pro") => {
    if (!user) {
      onClose();
      triggerLoginModal();
      return;
    }
    setCheckoutBusy(tier);
    setErrMsg(null);
    try {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTier: tier, billingCycle: cycle }),
      });
      const json = (await res.json()) as QrisOrderState & { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        const msg = json.error || tt("saveFailed");
        setErrMsg(msg);
        notify.error(msg, { onRetry: () => handleStartCheckout(tier) });
        return;
      }
      setActiveOrder(json);
      notify.created(tt("checkoutReady"), {
        id: `pay-${json.orderCode}`,
        description: tt("checkoutReadyDesc", { code: json.orderCode, merchant: json.merchantDisplayName }),
      });
    } catch {
      setErrMsg(tt("networkError"));
      notify.error(tt("networkError"), { onRetry: () => handleStartCheckout(tier) });
    } finally {
      setCheckoutBusy(null);
    }
  };

  const currentPlan = planInfo?.plan || "free";

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={surfaceRef}
        className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-[16px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 shadow-2xl sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="absolute right-4 top-4 rounded-[8px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5 pr-8">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1 text-[11px] font-semibold text-[var(--phase-0-accent)]">
            <Sparkles className="h-3.5 w-3.5" />
            {isId ? "Paket SaaS Era AI · Pembayaran QRIS via " : "AI-Era SaaS Plans · QRIS via "}
            {merchantName}
          </div>
          <h2 className="mt-2 text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">
            {isId
              ? "Upgrade Skill & Jadwal Lebih Cepat untuk Anak, Remaja & Dewasa Muda"
              : "Accelerate Mastery & Dynamic Schedules for Kids, Teens & Young Adults"}
          </h2>
          {contextReason && (
            <p className="mt-1.5 rounded-[8px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/60 px-3 py-1.5 text-xs font-medium text-[var(--phase-3-accent)]">
              {contextReason}
            </p>
          )}
        </div>

        {activeOrder ? (
          <QrisCheckoutView
            order={activeOrder}
            isId={isId}
            onPaid={() => {
              void refreshPlan();
            }}
            onBack={() => setActiveOrder(null)}
          />
        ) : (
          <>
            {/* Billing Cycle Switcher */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-[10px] border border-border bg-secondary/50 p-1">
                <button
                  type="button"
                  onClick={() => setCycle("monthly")}
                  className={`rounded-[7px] px-3.5 py-1.5 text-xs font-semibold transition-colors ${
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
                  className={`inline-flex items-center gap-1.5 rounded-[7px] px-3.5 py-1.5 text-xs font-semibold transition-colors ${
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
                <ShieldCheck className="h-4 w-4 text-[var(--phase-2-accent)]" />
                {isId
                  ? `QRIS Resmi Midtrans (${merchantName}) · Aktif Instan`
                  : `Official Midtrans QRIS (${merchantName}) · Instant Activation`}
              </span>
            </div>

            {errMsg && (
              <div className="mb-4 rounded-[9px] border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive">
                {errMsg}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {SAAS_TIERS.map((tier) => {
                const isPopular = highlightTier ? tier.id === highlightTier : Boolean(tier.popular);
                const isCurrent = currentPlan === tier.id;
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
                      isPopular
                        ? "border-2 border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/25"
                        : "border-border bg-background/70"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-foreground">
                          {isId ? tier.nameId : tier.nameEn}
                        </h3>
                        {isPopular && (
                          <span className="rounded-full bg-[var(--phase-0-accent)] px-2 py-0.5 text-[10px] font-bold text-[var(--phase-on-accent)]">
                            {isId ? "PALING LARIS" : "MOST POPULAR"}
                          </span>
                        )}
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
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]" />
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
                          className="w-full rounded-[9px] border border-border bg-secondary px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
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
                            : isId
                              ? `Bayar QRIS (${merchantName})`
                              : `Pay via QRIS (${merchantName})`}
                        </ActionButton>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="mt-4 text-center text-[11px] text-muted-foreground">
              {isId
                ? "Bisa batal kapan saja · Tanpa perpanjangan paksa · Lanjutkan gratis jika belum siap upgrade."
                : "No lock-in · Transparent IDR pricing · Continue free anytime."}
            </p>
          </>
        )}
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
