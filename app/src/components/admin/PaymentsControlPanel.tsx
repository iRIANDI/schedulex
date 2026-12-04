"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/components/ui/toast";
import {
  CreditCard,
  QrCode,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Loader2,
  Code2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { formatIdr } from "@/lib/rbac";
import type { PaymentGatewayMode, SanitizedPaymentGatewayConfig } from "@/lib/payment-gateway";

interface OrderRow {
  id: string;
  order_code: string;
  user_email: string;
  plan_tier: string;
  billing_cycle: string;
  amount_idr: number;
  merchant_display_name: string;
  status: string;
  proxy_provider: string;
  created_at: string;
  paid_at: string | null;
}

export function PaymentsControlPanel({ locale }: { locale: string }) {
  const isId = locale === "id";
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const tt = useTranslations("toast");
  // Errors stay inline near the form and are announced as Ledger Toasts; successes are toasts only
  const [feedback, setFeedbackState] = useState<{ ok: boolean; msg: string } | null>(null);
  const setFeedback = useCallback((f: { ok: boolean; msg: string } | null) => {
    if (!f || f.ok) {
      setFeedbackState(null);
      if (f?.ok) notify.updated(f.msg);
      return;
    }
    setFeedbackState(f);
    notify.error(f.msg, { id: "payments-error" });
  }, []);

  const [mode, setMode] = useState<PaymentGatewayMode>("neriahpro_proxy");
  const [merchantDisplayName, setMerchantDisplayName] = useState("Neriah Pro");
  const [neriahproProxyUrl, setNeriahproProxyUrl] = useState(
    "https://neriahpro.com/api/midtrans/proxy/qris"
  );
  const [neriahproStatusUrl, setNeriahproStatusUrl] = useState(
    "https://neriahpro.com/api/midtrans/proxy/status"
  );
  const [neriahproApiKey, setNeriahproApiKey] = useState("");
  const [neriahproWebhookSecret, setNeriahproWebhookSecret] = useState("");
  const [midtransIsProduction, setMidtransIsProduction] = useState(true);
  const [midtransServerKey, setMidtransServerKey] = useState("");
  const [midtransClientKey, setMidtransClientKey] = useState("");
  const [basicMonthlyIdr, setBasicMonthlyIdr] = useState(49000);
  const [basicAnnualIdr, setBasicAnnualIdr] = useState(470000);
  const [proMonthlyIdr, setProMonthlyIdr] = useState(129000);
  const [proAnnualIdr, setProAnnualIdr] = useState(1190000);
  const [configMeta, setConfigMeta] = useState<SanitizedPaymentGatewayConfig | null>(null);

  const [stats, setStats] = useState({ totalRevenueIdr: 0, paidCount: 0, pendingCount: 0 });
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [laravelSnippet, setLaravelSnippet] = useState("");
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [showSnippet, setShowSnippet] = useState(false);
  const [actionOrderCode, setActionOrderCode] = useState<string | null>(null);

  const loadData = useCallback(async (cursor?: string) => {
    if (!cursor) setLoading(true);
    try {
      const url = cursor
        ? `/api/admin/payments?cursor=${encodeURIComponent(cursor)}&limit=20`
        : "/api/admin/payments?limit=20";
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json()) as {
        ok?: boolean;
        config?: SanitizedPaymentGatewayConfig;
        stats?: { totalRevenueIdr: number; paidCount: number; pendingCount: number };
        orders?: { items: OrderRow[]; hasMore: boolean; nextCursor: string | null };
        laravelSnippet?: string;
      };
      if (res.ok && json.ok) {
        if (!cursor && json.config) {
          setConfigMeta(json.config);
          setMode(json.config.mode);
          setMerchantDisplayName(json.config.merchantDisplayName);
          setNeriahproProxyUrl(json.config.neriahproProxyUrl);
          setNeriahproStatusUrl(json.config.neriahproStatusUrl);
          setMidtransIsProduction(json.config.midtransIsProduction);
          setMidtransClientKey(json.config.midtransClientKey);
          setBasicMonthlyIdr(json.config.basicMonthlyIdr);
          setBasicAnnualIdr(json.config.basicAnnualIdr);
          setProMonthlyIdr(json.config.proMonthlyIdr);
          setProAnnualIdr(json.config.proAnnualIdr);
        }
        if (json.stats) setStats(json.stats);
        if (json.orders) {
          setOrders((prev) => (cursor ? [...prev, ...json.orders!.items] : json.orders!.items));
          setHasMore(json.orders.hasMore);
          setNextCursor(json.orders.nextCursor);
        }
        if (json.laravelSnippet) setLaravelSnippet(json.laravelSnippet);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          merchantDisplayName,
          neriahproProxyUrl,
          neriahproStatusUrl,
          ...(neriahproApiKey.trim() ? { neriahproApiKey: neriahproApiKey.trim() } : {}),
          ...(neriahproWebhookSecret.trim()
            ? { neriahproWebhookSecret: neriahproWebhookSecret.trim() }
            : {}),
          midtransIsProduction,
          ...(midtransServerKey.trim() ? { midtransServerKey: midtransServerKey.trim() } : {}),
          midtransClientKey,
          basicMonthlyIdr,
          basicAnnualIdr,
          proMonthlyIdr,
          proAnnualIdr,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        config?: SanitizedPaymentGatewayConfig;
      };
      if (!res.ok || !json.config) {
        setFeedback({ ok: false, msg: json.error || "Gagal menyimpan konfigurasi pembayaran." });
        return;
      }
      setConfigMeta(json.config);
      setNeriahproApiKey("");
      setNeriahproWebhookSecret("");
      setMidtransServerKey("");
      setFeedback(null);
      notify.updated(tt("adminSaved", { section: "Midtrans Neriah Pro" }), {
        id: "payments-saved",
        description: merchantDisplayName,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleOrderAction = async (orderCode: string, action: "verify_paid" | "cancel") => {
    setActionOrderCode(orderCode);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderCode, action }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({ ok: false, msg: json.error || "Gagal memproses order." });
        return;
      }
      if (action === "verify_paid") {
        notify.created(tt("orderVerified", { code: orderCode }), {
          description: tt("paymentConfirmedDesc"),
        });
      } else {
        notify.deleted(tt("orderCancelled", { code: orderCode }));
      }
      await loadData();
    } finally {
      setActionOrderCode(null);
    }
  };

  const handleCopySnippet = async () => {
    if (!laravelSnippet) return;
    await navigator.clipboard.writeText(laravelSnippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] py-14 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--phase-2-accent)]" />
        <span>{isId ? "Memuat SaaS & Pembayaran Midtrans Neriah Pro..." : "Loading SaaS Payments..."}</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Header */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-[12px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/45 p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {isId ? "Total Pendapatan Terverifikasi" : "Verified SaaS Revenue"}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--phase-2-accent)] tabular-nums">
            {formatIdr(stats.totalRevenueIdr)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {stats.paidCount} {isId ? "transaksi lunas tercatat di sistem ini" : "paid orders recorded locally"}
          </p>
        </div>
        <div className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {isId ? "Menunggu Pembayaran (Kartu / QRIS / VA)" : "Pending Orders (Card / QRIS / VA)"}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-foreground tabular-nums">
            {stats.pendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {isId ? "Merchant aktif:" : "Active merchant:"} <strong>{merchantDisplayName}</strong>
          </p>
        </div>
        <div className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {isId ? "Status Proxy Midtrans" : "Midtrans Gateway Status"}
          </p>
          <p className="mt-1 text-sm font-bold text-foreground">
            {mode === "neriahpro_proxy"
              ? configMeta?.proxyReady
                ? "Neriah Pro Proxy · Siap"
                : "Neriah Pro Proxy · Perlu API Key"
              : configMeta?.directReady
                ? "Midtrans Direct · Siap"
                : "Midtrans Direct · Perlu Server Key"}
          </p>
          <p className="mt-1 font-mono text-[10.5px] text-muted-foreground truncate">
            Webhook: /api/webhooks/neriahpro-midtrans
          </p>
        </div>
      </div>

      {/* Main Config Card */}
      <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                {isId
                  ? "Pembayaran SaaS QRIS via Proxy Midtrans Neriah Pro"
                  : "SaaS QRIS Payments via Neriah Pro Midtrans Proxy"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isId
                  ? "Order dicatat penuh di tabel ULID sistem ini, sementara pembuatan QRIS & settlement menggunakan akun produksi resmi Midtrans di neriahpro.com (nama merchant QRIS: Neriah Pro)."
                  : "Orders are logged locally in this app's ULID ledger while QRIS issuance & settlement run via neriahpro.com's official Midtrans production merchant."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSnippet((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-3 py-2 text-xs font-semibold text-[var(--phase-1-accent)]"
            >
              <Code2 className="h-3.5 w-3.5" />
              {isId ? "Kode Proxy untuk neriahpro.com" : "neriahpro.com Proxy Code"}
            </button>
            <ActionButton
              onClick={handleSave}
              loading={saving}
              icon={<Save className="h-3.5 w-3.5" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {isId ? "Simpan Gateway & Harga" : "Save Gateway & Pricing"}
            </ActionButton>
          </div>
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-[9px] border px-3.5 py-2.5 text-xs font-medium ${
              feedback.ok
                ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                : "border-destructive/40 bg-destructive/10 text-destructive"
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{feedback.msg}</span>
          </div>
        )}

        {showSnippet && (
          <div className="space-y-2 rounded-[10px] border border-[var(--phase-1-border)] bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground">
                {isId
                  ? "Controller Laravel 1-File untuk dipasang di neriahpro.com (Midtrans Production Proxy)"
                  : "1-File Laravel Controller for neriahpro.com (Midtrans Production Proxy)"}
              </p>
              <button
                type="button"
                onClick={() => void handleCopySnippet()}
                className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
              >
                {copiedSnippet ? <Check className="h-3.5 w-3.5 text-[var(--phase-2-accent)]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedSnippet ? "Tersalin!" : "Salin Kode PHP"}
              </button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-[8px] border border-border bg-secondary/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
              {laravelSnippet}
            </pre>
          </div>
        )}

        {/* Mode Switcher */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode("neriahpro_proxy")}
            className={`flex items-start gap-2.5 rounded-[10px] border p-3.5 text-left transition-colors ${
              mode === "neriahpro_proxy"
                ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)]/50"
                : "border-border bg-background hover:bg-accent/50"
            }`}
          >
            <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-2-accent)]" />
            <div>
              <p className="text-xs font-bold text-foreground">
                Proxy Midtrans via neriahpro.com (Rekomendasi)
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Memakai Midtrans Production resmi di neriahpro.com → QRIS muncul atas nama Neriah Pro.
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMode("midtrans_direct")}
            className={`flex items-start gap-2.5 rounded-[10px] border p-3.5 text-left transition-colors ${
              mode === "midtrans_direct"
                ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/50"
                : "border-border bg-background hover:bg-accent/50"
            }`}
          >
            <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-0-accent)]" />
            <div>
              <p className="text-xs font-bold text-foreground">
                Midtrans Core API Langsung (Alternatif)
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Input Midtrans Production Server Key milik Neriah Pro langsung di server ini (QRIS juga atas nama Neriah Pro).
              </p>
            </div>
          </button>
        </div>

        {/* Gateway Credentials */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-foreground">Nama Merchant QRIS</span>
            <input
              type="text"
              value={merchantDisplayName}
              onChange={(e) => setMerchantDisplayName(e.target.value)}
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </label>

          {mode === "neriahpro_proxy" ? (
            <>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-foreground">URL Endpoint Proxy QRIS neriahpro.com</span>
                <input
                  type="url"
                  value={neriahproProxyUrl}
                  onChange={(e) => setNeriahproProxyUrl(e.target.value)}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-foreground">
                  Neriah Pro Proxy API Key{" "}
                  {configMeta?.hasNeriahproApiKey && (
                    <span className="font-mono text-[10px] text-[var(--phase-2-accent)]">
                      (Tersimpan: {configMeta.maskedNeriahproApiKey})
                    </span>
                  )}
                </span>
                <input
                  type="password"
                  value={neriahproApiKey}
                  onChange={(e) => setNeriahproApiKey(e.target.value)}
                  placeholder="Kosongkan jika tidak mengubah key tersimpan"
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-foreground">
                  Webhook HMAC Secret{" "}
                  {configMeta?.hasNeriahproWebhookSecret && (
                    <span className="font-mono text-[10px] text-[var(--phase-2-accent)]">(Aktif)</span>
                  )}
                </span>
                <input
                  type="password"
                  value={neriahproWebhookSecret}
                  onChange={(e) => setNeriahproWebhookSecret(e.target.value)}
                  placeholder="Shared secret untuk verifikasi webhook settlement"
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
                />
              </label>
            </>
          ) : (
            <>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-foreground">
                  Midtrans Server Key{" "}
                  {configMeta?.hasMidtransServerKey && (
                    <span className="font-mono text-[10px] text-[var(--phase-2-accent)]">
                      ({configMeta.maskedMidtransServerKey})
                    </span>
                  )}
                </span>
                <input
                  type="password"
                  value={midtransServerKey}
                  onChange={(e) => setMidtransServerKey(e.target.value)}
                  placeholder="Mid-server-..."
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-foreground">Midtrans Client Key</span>
                <input
                  type="text"
                  value={midtransClientKey}
                  onChange={(e) => setMidtransClientKey(e.target.value)}
                  placeholder="Mid-client-..."
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
                />
              </label>
              <label className="flex items-center gap-2 pt-4 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={midtransIsProduction}
                  onChange={(e) => setMidtransIsProduction(e.target.checked)}
                />
                Mode Production Resmi Midtrans (Neriah Pro)
              </label>
            </>
          )}
        </div>

        {/* Editable IDR SaaS Pricing */}
        <div className="border-t border-border pt-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {isId ? "Harga Paket SaaS (Rupiah / IDR)" : "SaaS Tier Pricing (IDR)"}
          </h3>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Scholar Bulanan</span>
              <input
                type="number"
                min={1000}
                step={1000}
                value={basicMonthlyIdr}
                onChange={(e) => setBasicMonthlyIdr(Number(e.target.value))}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Scholar Tahunan</span>
              <input
                type="number"
                min={1000}
                step={5000}
                value={basicAnnualIdr}
                onChange={(e) => setBasicAnnualIdr(Number(e.target.value))}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Mastery Pro Bulanan</span>
              <input
                type="number"
                min={1000}
                step={1000}
                value={proMonthlyIdr}
                onChange={(e) => setProMonthlyIdr(Number(e.target.value))}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-foreground">Mastery Pro Tahunan</span>
              <input
                type="number"
                min={1000}
                step={5000}
                value={proAnnualIdr}
                onChange={(e) => setProAnnualIdr(Number(e.target.value))}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums"
              />
            </label>
          </div>
        </div>
      </div>

      {/* O(1) Cursor Payment Ledger */}
      <div className="space-y-3 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              {isId ? "Buku Besar Transaksi Pembayaran (ULID · O(1) Cursor)" : "Payment Order Ledger (ULID · O(1) Cursor)"}
            </h3>
            <p className="text-xs text-muted-foreground">
              {isId
                ? "Semua pembayaran QRIS Neriah Pro tercatat otomatis di sini. Anda juga bisa memverifikasi manual jika dibutuhkan."
                : "Every Neriah Pro QRIS order is recorded here with optional manual admin verification."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-[8px] border border-border bg-secondary p-2 text-muted-foreground hover:text-foreground"
            aria-label="Refresh orders"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-[9px] border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
            {isId
              ? "Belum ada transaksi pembayaran masuk. Order akan tampil real-time saat pengguna membuka QRIS Neriah Pro."
              : "No payment orders yet."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-[11px] text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Order Code</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Paket</th>
                  <th className="py-2 pr-3">Nominal</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Aksi Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-accent/35">
                    <td className="py-2.5 pr-3 font-mono text-[11px] font-semibold text-foreground">
                      {o.order_code}
                    </td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{o.user_email}</td>
                    <td className="py-2.5 pr-3">
                      <span className="rounded-[5px] border border-border bg-secondary px-1.5 py-0.5 font-semibold uppercase">
                        {o.plan_tier} · {o.billing_cycle}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-foreground tabular-nums">
                      {formatIdr(o.amount_idr)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-flex rounded-[5px] px-2 py-0.5 text-[10.5px] font-semibold uppercase ${
                          o.status === "paid"
                            ? "bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                            : o.status === "pending"
                              ? "bg-[var(--phase-3-tint)] text-[var(--phase-3-accent)]"
                              : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {o.status === "pending" ? (
                        <div className="inline-flex items-center gap-1.5">
                          <ActionButton
                            loading={actionOrderCode === o.order_code}
                            onClick={() => handleOrderAction(o.order_code, "verify_paid")}
                            icon={<ShieldCheck className="h-3 w-3" />}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2 py-1 text-[11px] font-semibold text-[var(--phase-2-accent)]"
                          >
                            Verifikasi Lunas
                          </ActionButton>
                          <button
                            type="button"
                            onClick={() => void handleOrderAction(o.order_code, "cancel")}
                            className="rounded-[6px] border border-border p-1 text-muted-foreground hover:text-destructive"
                            title="Batalkan"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono text-[10.5px] text-muted-foreground">
                          {o.paid_at ? new Date(o.paid_at).toLocaleDateString() : "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {hasMore && nextCursor && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => void loadData(nextCursor)}
              className="rounded-[8px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              {isId ? "Muat Transaksi Berikutnya (O(1) Cursor)" : "Load More Orders (O(1) Cursor)"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
