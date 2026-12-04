/**
 * SaaS Payment Gateway Engine — Neriah Pro Midtrans Production Proxy + Direct Midtrans Core QRIS.
 * All orders are recorded locally in `public.saas_payment_orders` (ULID PK, O(1) cursor)
 * while actual QRIS settlement runs through `neriahpro.com` (Midtrans Official Production Merchant: "Neriah Pro").
 */

import crypto from "node:crypto";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { generateUlid } from "./ulid";
import {
  getPaymentBroadcastChannelName,
  PAYMENT_BROADCAST_EVENT,
  resolveEnabledMidtransPayments,
  type PaymentMethodPreference,
} from "./payment-sync";

export type PaymentGatewayMode = "neriahpro_proxy" | "midtrans_direct";

export interface PaymentGatewayConfig {
  id: string | null;
  mode: PaymentGatewayMode;
  merchantDisplayName: string;
  neriahproProxyUrl: string;
  neriahproStatusUrl: string;
  neriahproApiKey: string;
  neriahproWebhookSecret: string;
  midtransIsProduction: boolean;
  midtransServerKey: string;
  midtransClientKey: string;
  basicMonthlyIdr: number;
  basicAnnualIdr: number;
  proMonthlyIdr: number;
  proAnnualIdr: number;
  updatedByEmail: string | null;
  updatedAt: string | null;
}

export interface SanitizedPaymentGatewayConfig
  extends Omit<
    PaymentGatewayConfig,
    "neriahproApiKey" | "neriahproWebhookSecret" | "midtransServerKey"
  > {
  hasNeriahproApiKey: boolean;
  hasNeriahproWebhookSecret: boolean;
  hasMidtransServerKey: boolean;
  maskedNeriahproApiKey: string;
  maskedMidtransServerKey: string;
  proxyReady: boolean;
  directReady: boolean;
}

export const DEFAULT_PAYMENT_GATEWAY_CONFIG: PaymentGatewayConfig = {
  id: null,
  mode: "neriahpro_proxy",
  merchantDisplayName: "Neriah Pro",
  neriahproProxyUrl:
    process.env.NERIAHPRO_PAYMENT_PROXY_URL ||
    "https://neriahpro.com/api/midtrans/proxy/qris",
  neriahproStatusUrl:
    process.env.NERIAHPRO_PAYMENT_STATUS_URL ||
    "https://neriahpro.com/api/midtrans/proxy/status",
  neriahproApiKey: process.env.NERIAHPRO_PAYMENT_API_KEY || "",
  neriahproWebhookSecret: process.env.NERIAHPRO_WEBHOOK_SECRET || "",
  midtransIsProduction: process.env.MIDTRANS_IS_PRODUCTION !== "false",
  midtransServerKey: process.env.MIDTRANS_SERVER_KEY || "",
  midtransClientKey: process.env.MIDTRANS_CLIENT_KEY || "",
  basicMonthlyIdr: 49000,
  basicAnnualIdr: 470000,
  proMonthlyIdr: 129000,
  proAnnualIdr: 1190000,
  updatedByEmail: null,
  updatedAt: null,
};

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function maskSecret(val: string): string {
  const s = val.trim();
  if (!s) return "";
  if (s.length <= 8) return "••••••••";
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

let cachedGateway: { value: PaymentGatewayConfig; expiresAt: number } | null = null;
const CACHE_TTL_MS = 45_000;

export function clearPaymentGatewayCache() {
  cachedGateway = null;
}

export async function loadPaymentGatewayConfig(
  bypassCache = false
): Promise<PaymentGatewayConfig> {
  if (!bypassCache && cachedGateway && Date.now() < cachedGateway.expiresAt) {
    return cachedGateway.value;
  }
  const db = getServiceClient();
  if (!db) return DEFAULT_PAYMENT_GATEWAY_CONFIG;

  try {
    const { data, error } = await db
      .from("payment_gateway_settings")
      .select("*")
      .eq("config_key", "default")
      .maybeSingle();

    if (error || !data) {
      cachedGateway = {
        value: DEFAULT_PAYMENT_GATEWAY_CONFIG,
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      return DEFAULT_PAYMENT_GATEWAY_CONFIG;
    }

    const row = data as Record<string, unknown>;
    const cfg: PaymentGatewayConfig = {
      id: typeof row.id === "string" ? row.id : null,
      mode: row.mode === "midtrans_direct" ? "midtrans_direct" : "neriahpro_proxy",
      merchantDisplayName:
        String(row.merchant_display_name || "Neriah Pro").trim() || "Neriah Pro",
      neriahproProxyUrl:
        String(row.neriahpro_proxy_url || DEFAULT_PAYMENT_GATEWAY_CONFIG.neriahproProxyUrl).trim(),
      neriahproStatusUrl:
        String(row.neriahpro_status_url || DEFAULT_PAYMENT_GATEWAY_CONFIG.neriahproStatusUrl).trim(),
      neriahproApiKey:
        String(row.neriahpro_api_key || "").trim() ||
        process.env.NERIAHPRO_PAYMENT_API_KEY ||
        "",
      neriahproWebhookSecret:
        String(row.neriahpro_webhook_secret || "").trim() ||
        process.env.NERIAHPRO_WEBHOOK_SECRET ||
        "",
      midtransIsProduction: row.midtrans_is_production !== false,
      midtransServerKey:
        String(row.midtrans_server_key || "").trim() || process.env.MIDTRANS_SERVER_KEY || "",
      midtransClientKey:
        String(row.midtrans_client_key || "").trim() || process.env.MIDTRANS_CLIENT_KEY || "",
      basicMonthlyIdr: Math.max(1000, Number(row.basic_monthly_idr || 49000)),
      basicAnnualIdr: Math.max(1000, Number(row.basic_annual_idr || 470000)),
      proMonthlyIdr: Math.max(1000, Number(row.pro_monthly_idr || 129000)),
      proAnnualIdr: Math.max(1000, Number(row.pro_annual_idr || 1190000)),
      updatedByEmail: typeof row.updated_by_email === "string" ? row.updated_by_email : null,
      updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
    };
    cachedGateway = { value: cfg, expiresAt: Date.now() + CACHE_TTL_MS };
    return cfg;
  } catch {
    return DEFAULT_PAYMENT_GATEWAY_CONFIG;
  }
}

export function sanitizePaymentGatewayConfig(
  cfg: PaymentGatewayConfig
): SanitizedPaymentGatewayConfig {
  return {
    id: cfg.id,
    mode: cfg.mode,
    merchantDisplayName: cfg.merchantDisplayName,
    neriahproProxyUrl: cfg.neriahproProxyUrl,
    neriahproStatusUrl: cfg.neriahproStatusUrl,
    midtransIsProduction: cfg.midtransIsProduction,
    midtransClientKey: cfg.midtransClientKey,
    basicMonthlyIdr: cfg.basicMonthlyIdr,
    basicAnnualIdr: cfg.basicAnnualIdr,
    proMonthlyIdr: cfg.proMonthlyIdr,
    proAnnualIdr: cfg.proAnnualIdr,
    updatedByEmail: cfg.updatedByEmail,
    updatedAt: cfg.updatedAt,
    hasNeriahproApiKey: Boolean(cfg.neriahproApiKey),
    hasNeriahproWebhookSecret: Boolean(cfg.neriahproWebhookSecret),
    hasMidtransServerKey: Boolean(cfg.midtransServerKey),
    maskedNeriahproApiKey: maskSecret(cfg.neriahproApiKey),
    maskedMidtransServerKey: maskSecret(cfg.midtransServerKey),
    proxyReady: Boolean(cfg.neriahproProxyUrl && cfg.neriahproApiKey),
    directReady: Boolean(cfg.midtransServerKey),
  };
}

export async function savePaymentGatewayConfig(
  patch: Partial<PaymentGatewayConfig>,
  updatedByEmail: string
): Promise<SanitizedPaymentGatewayConfig> {
  const db = getServiceClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing on server");

  const current = await loadPaymentGatewayConfig(true);
  const { data: existing } = await db
    .from("payment_gateway_settings")
    .select("id")
    .eq("config_key", "default")
    .maybeSingle();

  const rowId = (existing?.id as string | undefined) || generateUlid();
  const next: PaymentGatewayConfig = {
    ...current,
    mode: patch.mode ?? current.mode,
    merchantDisplayName: (patch.merchantDisplayName ?? current.merchantDisplayName).trim() || "Neriah Pro",
    neriahproProxyUrl: (patch.neriahproProxyUrl ?? current.neriahproProxyUrl).trim(),
    neriahproStatusUrl: (patch.neriahproStatusUrl ?? current.neriahproStatusUrl).trim(),
    neriahproApiKey:
      patch.neriahproApiKey !== undefined && patch.neriahproApiKey.trim() !== ""
        ? patch.neriahproApiKey.trim()
        : current.neriahproApiKey,
    neriahproWebhookSecret:
      patch.neriahproWebhookSecret !== undefined && patch.neriahproWebhookSecret.trim() !== ""
        ? patch.neriahproWebhookSecret.trim()
        : current.neriahproWebhookSecret,
    midtransIsProduction: patch.midtransIsProduction ?? current.midtransIsProduction,
    midtransServerKey:
      patch.midtransServerKey !== undefined && patch.midtransServerKey.trim() !== ""
        ? patch.midtransServerKey.trim()
        : current.midtransServerKey,
    midtransClientKey: (patch.midtransClientKey ?? current.midtransClientKey).trim(),
    basicMonthlyIdr: Math.max(1000, Math.round(patch.basicMonthlyIdr ?? current.basicMonthlyIdr)),
    basicAnnualIdr: Math.max(1000, Math.round(patch.basicAnnualIdr ?? current.basicAnnualIdr)),
    proMonthlyIdr: Math.max(1000, Math.round(patch.proMonthlyIdr ?? current.proMonthlyIdr)),
    proAnnualIdr: Math.max(1000, Math.round(patch.proAnnualIdr ?? current.proAnnualIdr)),
    updatedByEmail,
    updatedAt: new Date().toISOString(),
  };

  const { error } = await db.from("payment_gateway_settings").upsert(
    {
      id: rowId,
      config_key: "default",
      mode: next.mode,
      merchant_display_name: next.merchantDisplayName,
      neriahpro_proxy_url: next.neriahproProxyUrl,
      neriahpro_status_url: next.neriahproStatusUrl,
      neriahpro_api_key: next.neriahproApiKey,
      neriahpro_webhook_secret: next.neriahproWebhookSecret,
      midtrans_is_production: next.midtransIsProduction,
      midtrans_server_key: next.midtransServerKey,
      midtrans_client_key: next.midtransClientKey,
      basic_monthly_idr: next.basicMonthlyIdr,
      basic_annual_idr: next.basicAnnualIdr,
      pro_monthly_idr: next.proMonthlyIdr,
      pro_annual_idr: next.proAnnualIdr,
      updated_by_email: updatedByEmail,
      updated_at: next.updatedAt,
    },
    { onConflict: "config_key" }
  );

  if (error) throw new Error(error.message);
  clearPaymentGatewayCache();
  return sanitizePaymentGatewayConfig(await loadPaymentGatewayConfig(true));
}

export function computePriceIdr(
  cfg: PaymentGatewayConfig,
  planTier: "basic" | "pro",
  billingCycle: "monthly" | "annual"
): number {
  if (planTier === "basic") {
    return billingCycle === "annual" ? cfg.basicAnnualIdr : cfg.basicMonthlyIdr;
  }
  return billingCycle === "annual" ? cfg.proAnnualIdr : cfg.proMonthlyIdr;
}

export function signHmacSha256(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function timingSafeHexEquals(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (!cleanA || cleanA.length !== cleanB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(cleanA, "utf8"), Buffer.from(cleanB, "utf8"));
  } catch {
    return false;
  }
}

export function verifyMidtransDirectSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string,
  providedSignature: string
): boolean {
  if (!serverKey || !providedSignature) return false;
  const expected = crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest("hex");
  return timingSafeHexEquals(expected, providedSignature);
}

export interface ChargeQrisResult {
  connected: boolean;
  proxyProvider: string;
  proxyTransactionId: string | null;
  qrisImageUrl: string | null;
  qrisString: string | null;
  checkoutUrl: string | null;
  expiresAt: string;
  availableChannels?: string[];
  upstreamExpirySkewed?: boolean;
  callbackUrlUsed?: string;
  warning?: string;
}

export const CANONICAL_PRODUCTION_ORIGIN = "https://schedulex-seven.vercel.app";
export const DEFAULT_QRIS_TTL_MS = 15 * 60 * 1000;

const RETRYABLE_GATEWAY_STATUSES = new Set([502, 503, 504, 520, 521, 522, 523, 524]);

export function isRetryableGatewayStatus(status: number): boolean {
  return RETRYABLE_GATEWAY_STATUSES.has(status);
}

/**
 * Sanitizes raw upstream HTTP error responses (especially Cloudflare HTML 502/503/504 pages
 * or Cloudflare RFC 9457 JSON problem payloads) into a crisp, customer-safe diagnostic string.
 * Never leaks raw `<!DOCTYPE html>` or IE conditional comments into checkout UI or logs.
 */
export function formatUpstreamGatewayError(params: {
  status: number;
  rawBody: string;
  contentType?: string | null;
  cfRay?: string | null;
  callbackUrl?: string;
}): string {
  const { status, rawBody, contentType, cfRay, callbackUrl } = params;
  const trimmed = (rawBody || "").trim();
  const raySuffix = cfRay ? ` [CF-Ray: ${cfRay.trim()}]` : "";

  let callbackHost = "";
  if (callbackUrl) {
    try {
      callbackHost = new URL(callbackUrl).hostname;
    } catch {
      callbackHost = callbackUrl;
    }
  }

  // 1. Try structured JSON (Laravel validation / Cloudflare Problem JSON)
  const looksJson =
    Boolean(contentType && /json/i.test(contentType)) ||
    (trimmed.startsWith("{") && trimmed.endsWith("}"));
  if (looksJson && trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as {
        type?: string;
        error?: string;
        message?: string;
        title?: string;
        detail?: string;
        error_name?: string;
        instance?: string;
        errors?: Record<string, string[] | string>;
      };

      // Cloudflare JSON 5xx (e.g., error_name: "origin_bad_gateway")
      if (
        parsed.error_name === "origin_bad_gateway" ||
        (status >= 502 && status <= 526 && /cloudflare|origin/i.test(`${parsed.type ?? ""}${parsed.detail ?? ""}`))
      ) {
        const ray = cfRay || parsed.instance || "";
        const rayTag = ray ? ` [CF-Ray: ${ray}]` : "";
        return `Server proxy pembayaran Neriah Pro merespons HTTP ${status} (Bad Gateway — server origin neriahpro.com gagal membalas Cloudflare setelah validasi). Tidak ada saldo terpotong. Cek log container Coolify neriahpro.com (PHP-FPM / Midtrans charge) atau aktifkan Midtrans Server Key fallback di /admin.${rayTag}`;
      }

      if (status === 422 && parsed.errors) {
        const flatErrors = Object.entries(parsed.errors)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
          .join("; ");
        const allowlistHint =
          /callback_url|allowlist/i.test(flatErrors) && callbackHost
            ? ` Host callback yang dikirim adalah "${callbackHost}". Pastikan di Coolify neriahpro.com variabel SCHEDULEX_ALLOWED_CALLBACK_HOSTS berisi "${callbackHost}" lalu Redeploy.`
            : "";
        return `Neriah Pro Proxy merespons HTTP 422 (${flatErrors || parsed.error || "Validation failed"}).${allowlistHint}`;
      }

      if (status === 401 || status === 403) {
        const msg = parsed.error || parsed.message || "Unauthorized proxy token";
        return `Autentikasi Proxy Neriah Pro ditolak (HTTP ${status}: ${msg}). Periksa kesesuaian API Key & Webhook Secret di /admin -> SaaS & Pembayaran dengan Coolify neriahpro.com.`;
      }

      const summary = parsed.detail || parsed.message || parsed.error || parsed.title;
      if (summary) {
        return `Neriah Pro Proxy merespons HTTP ${status}: ${String(summary).slice(0, 220)}${raySuffix}`;
      }
    } catch {
      // Fall through to HTML / plain text handling
    }
  }

  // 2. Detect HTML error pages (Cloudflare 502/503/504, Nginx, Coolify Traefik) — NEVER leak HTML tags!
  const looksHtml =
    Boolean(contentType && /text\/html/i.test(contentType)) ||
    /^\s*(<!doctype\s+html|<html[\s>]|<!--)/i.test(trimmed);
  if (looksHtml) {
    const titleMatch = trimmed.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim().slice(0, 90) : "";
    if (status >= 502 && status <= 526) {
      return `Server proxy pembayaran Neriah Pro sedang gangguan upstream (HTTP ${status}${title ? ` — ${title}` : " Bad Gateway"}). Server origin neriahpro.com gagal membalas Cloudflare; tidak ada saldo terpotong. Cek log container Coolify neriahpro.com (PHP-FPM / Midtrans charge) lalu klik Coba Lagi.${raySuffix}`;
    }
    return `Server proxy pembayaran Neriah Pro merespons halaman error HTTP ${status}${title ? ` (${title})` : ""}. Silakan coba lagi sebentar lagi.${raySuffix}`;
  }

  // 3. Plain-text error fallback (strip any stray tags & collapse whitespace)
  const cleanPlain = trimmed.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 220);
  if (status >= 502 && status <= 526) {
    return `Server proxy pembayaran Neriah Pro merespons HTTP ${status} (Bad Gateway)${cleanPlain ? `: ${cleanPlain}` : ""}. Cek log container Coolify neriahpro.com lalu klik Coba Lagi.${raySuffix}`;
  }
  return `Neriah Pro Proxy merespons HTTP ${status}${cleanPlain ? `: ${cleanPlain}` : ""}${raySuffix}`;
}

function normalizePublicHttpsOrigin(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local")
    ) {
      return null;
    }
    return u.origin.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Resolves a guaranteed public HTTPS callback origin for payment webhooks.
 * Never leaks `http://localhost:3000` (e.g. from local `.env.local` NEXT_PUBLIC_APP_URL)
 * into Neriah Pro's SSRF-allowlisted callback_url field.
 */
export function resolvePublicCallbackOrigin(params: {
  requestOrigin?: string | null;
  forwardedHost?: string | null;
  envCallbackOrigin?: string | null;
  envPublicAppUrl?: string | null;
  canonicalOrigin?: string;
}): string {
  const candidates = [
    params.envCallbackOrigin,
    params.forwardedHost ? `https://${params.forwardedHost.split(",")[0].trim()}` : null,
    params.requestOrigin,
    params.envPublicAppUrl,
    params.canonicalOrigin ?? CANONICAL_PRODUCTION_ORIGIN,
  ];
  for (const cand of candidates) {
    const valid = normalizePublicHttpsOrigin(cand);
    if (valid) return valid;
  }
  return CANONICAL_PRODUCTION_ORIGIN;
}

/**
 * Detects whether an upstream `expires_at` timestamp is already in the past,
 * e.g. when an upstream Laravel server accidentally subtracts a +08:00 timezone offset twice.
 */
export function isUpstreamExpirySkewed(
  rawExpiry?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!rawExpiry) return false;
  const parsed = Date.parse(rawExpiry);
  if (!Number.isFinite(parsed)) return true;
  return parsed <= nowMs;
}

/**
 * Clamps gateway expiry timestamps to a safe finite window (2 min .. 30 min)
 * so an unpaid QRIS/Snap order can never hold indefinitely AND never expires prematurely
 * when an upstream proxy sends a timezone-skewed past `expires_at`.
 */
export function clampOrderExpiryIso(rawExpiry?: string | null, nowMs: number = Date.now()): string {
  const fallbackMs = nowMs + DEFAULT_QRIS_TTL_MS;
  if (!rawExpiry) return new Date(fallbackMs).toISOString();
  const parsed = Date.parse(rawExpiry);
  if (!Number.isFinite(parsed) || parsed <= nowMs) {
    return new Date(fallbackMs).toISOString();
  }
  const minMs = nowMs + 2 * 60 * 1000;
  const maxMs = nowMs + 30 * 60 * 1000;
  return new Date(Math.max(minMs, Math.min(maxMs, parsed))).toISOString();
}

/**
 * Anti-Hold-Forever sweeper: marks overdue `pending` orders as `expired` in Supabase.
 */
export async function expireStalePendingOrders(userId?: string): Promise<void> {
  const db = getServiceClient();
  if (!db) return;
  const nowIso = new Date().toISOString();
  try {
    let q = db
      .from("saas_payment_orders")
      .update({ status: "expired", updated_at: nowIso })
      .eq("status", "pending")
      .lt("expires_at", nowIso);
    if (userId) {
      q = q.eq("user_id", userId);
    }
    await q;
  } catch {
    // Non-fatal sweeper
  }
}

/**
 * Best-effort remote cancellation for Midtrans Direct orders when a user cancels checkout.
 */
export async function cancelGatewayOrder(params: {
  cfg: PaymentGatewayConfig;
  orderCode: string;
}): Promise<void> {
  const { cfg, orderCode } = params;
  if (cfg.mode !== "midtrans_direct" || !cfg.midtransServerKey) return;
  try {
    const base = cfg.midtransIsProduction
      ? "https://api.midtrans.com/v2"
      : "https://api.sandbox.midtrans.com/v2";
    const authHeader = Buffer.from(`${cfg.midtransServerKey}:`).toString("base64");
    await fetch(`${base}/${encodeURIComponent(orderCode)}/cancel`, {
      method: "POST",
      headers: { Authorization: `Basic ${authHeader}`, Accept: "application/json" },
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Best-effort remote cancel
  }
}

/**
 * Inspects a live Midtrans Snap redirection URL to discover which payment channels
 * (e.g. `credit_card`, `bca_va`, `gopay`, `qris`) the merchant's Snap session actually enabled.
 * Fast, read-only, non-fatal (returns undefined on timeout/network failure).
 */
async function probeMidtransSnapChannels(checkoutUrl: string | null): Promise<string[] | undefined> {
  if (!checkoutUrl) return undefined;
  const match = checkoutUrl.match(
    /^https:\/\/app\.(?:sandbox\.)?midtrans\.com\/snap\/v\d+\/redirection\/([A-Za-z0-9_-]+)/i
  );
  if (!match?.[1]) return undefined;
  const isSandbox = /app\.sandbox\.midtrans\.com/i.test(checkoutUrl);
  const apiBase = isSandbox ? "https://app.sandbox.midtrans.com" : "https://app.midtrans.com";
  try {
    const res = await fetch(
      `${apiBase}/snap/v1/transactions/${encodeURIComponent(match[1])}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(1_800),
      }
    );
    if (!res.ok) return undefined;
    const json = (await res.json()) as {
      enabled_payments?: Array<{ type?: string } | string>;
    };
    if (!Array.isArray(json.enabled_payments)) return undefined;
    const channels = json.enabled_payments
      .map((item) => (typeof item === "string" ? item : item?.type || ""))
      .filter(Boolean);
    return channels.length > 0 ? Array.from(new Set(channels)) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Initiates multi-method payment (Credit/Debit Card 3DS, QRIS, GoPay, ShopeePay, Bank Virtual Account)
 * via Neriah Pro Midtrans Production Proxy (preferred) or Midtrans Direct Snap API (with Core QRIS fallback).
 */
export async function chargeQrisViaGateway(params: {
  cfg: PaymentGatewayConfig;
  orderCode: string;
  amountIdr: number;
  planTier: "basic" | "pro";
  billingCycle: "monthly" | "annual";
  customerEmail: string;
  customerName: string;
  callbackUrl: string;
  returnUrl?: string;
  paymentMethod?: PaymentMethodPreference;
}): Promise<ChargeQrisResult> {
  const {
    cfg,
    orderCode,
    amountIdr,
    planTier,
    billingCycle,
    customerEmail,
    customerName,
    callbackUrl,
    returnUrl,
    paymentMethod = "all",
  } = params;
  const enabledPayments = resolveEnabledMidtransPayments(paymentMethod);
  const defaultExpiry = new Date(Date.now() + DEFAULT_QRIS_TTL_MS).toISOString();

  // Mode 1: Neriah Pro Official Midtrans Production Proxy
  let proxyFailureWarning: string | null = null;
  let proxyCallbackUsed = callbackUrl;

  if (cfg.mode === "neriahpro_proxy" && cfg.neriahproProxyUrl && cfg.neriahproApiKey) {
    const invokeNeriahProxy = async (targetCallbackUrl: string) => {
      const bodyObj = {
        order_code: orderCode,
        gross_amount: amountIdr,
        currency: "IDR",
        // Keep `payment_type: "qris"` for backwards compatibility with strict proxy validators,
        // while passing full multi-method Snap channels (`credit_card`, VAs, QRIS, e-wallets) + 3DS.
        payment_type: "qris",
        payment_channel: paymentMethod,
        enabled_payments: enabledPayments,
        credit_card: { secure: true },
        merchant_name: cfg.merchantDisplayName || "Neriah Pro",
        source_app: "schedulex",
        plan_tier: planTier,
        billing_cycle: billingCycle,
        customer: { email: customerEmail, name: customerName },
        callback_url: targetCallbackUrl,
        ...(returnUrl
          ? {
              return_url: returnUrl,
              finish_url: returnUrl,
              callbacks: {
                finish: returnUrl,
                unfinish: returnUrl,
                error: returnUrl,
              },
            }
          : {}),
      };
      const rawBody = JSON.stringify(bodyObj);
      const signature = cfg.neriahproWebhookSecret
        ? signHmacSha256(rawBody, cfg.neriahproWebhookSecret)
        : "";

      const res = await fetch(cfg.neriahproProxyUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${cfg.neriahproApiKey}`,
          ...(signature ? { "X-NeriahPro-Signature": signature } : {}),
        },
        body: rawBody,
        signal: AbortSignal.timeout(15_000),
      });
      return { res, targetCallbackUrl };
    };

    try {
      let attempt = await invokeNeriahProxy(callbackUrl);
      let errBodyText = "";

      // Transient 502/503/504/52x self-healing retry (1 quick retry after 700ms for rolling restarts/blips)
      if (!attempt.res.ok && isRetryableGatewayStatus(attempt.res.status)) {
        await attempt.res.text().catch(() => "");
        await new Promise((resolve) => setTimeout(resolve, 700));
        attempt = await invokeNeriahProxy(callbackUrl);
      }

      // Self-healing fallback: if a preview/local callback host was rejected by Neriah Pro's SSRF allowlist,
      // automatically retry ONCE with the canonical production webhook URL.
      const canonicalCallback = `${CANONICAL_PRODUCTION_ORIGIN}/api/webhooks/neriahpro-midtrans`;
      if (!attempt.res.ok) {
        errBodyText = await attempt.res.text().catch(() => "");
        const isCallbackAllowlistErr =
          attempt.res.status === 422 &&
          /callback_url|allowlist/i.test(errBodyText) &&
          callbackUrl !== canonicalCallback;
        if (isCallbackAllowlistErr) {
          attempt = await invokeNeriahProxy(canonicalCallback);
          errBodyText = "";
        }
      }

      proxyCallbackUsed = attempt.targetCallbackUrl;

      if (attempt.res.ok) {
        const json = (await attempt.res.json()) as {
          ok?: boolean;
          error?: string;
          message?: string;
          status_message?: string;
          transaction_id?: string;
          snap_token?: string;
          token?: string;
          qris_image_url?: string;
          qris_url?: string;
          qr_string?: string;
          qris_string?: string;
          checkout_url?: string;
          redirect_url?: string;
          expires_at?: string;
          actions?: Array<{ name?: string; url?: string }>;
          data?: {
            transaction_id?: string;
            snap_token?: string;
            token?: string;
            qris_image_url?: string;
            qris_url?: string;
            qr_string?: string;
            qris_string?: string;
            checkout_url?: string;
            redirect_url?: string;
            expires_at?: string;
            actions?: Array<{ name?: string; url?: string }>;
          };
        };

        const payload = json.data && typeof json.data === "object" ? { ...json, ...json.data } : json;
        const qrAction = payload.actions?.find((a) => a.name === "generate-qr-code")?.url;
        const snapToken = payload.snap_token || payload.token || null;
        const qrisImageUrl = payload.qris_image_url || payload.qris_url || qrAction || null;
        const qrisString = payload.qris_string || payload.qr_string || null;
        const checkoutUrl =
          payload.checkout_url ||
          payload.redirect_url ||
          (snapToken
            ? `${cfg.midtransIsProduction ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com"}/snap/v4/redirection/${encodeURIComponent(snapToken)}`
            : null);

        const hasPayableArtifact = Boolean(qrisImageUrl || qrisString || checkoutUrl);
        if (json.ok === false || !hasPayableArtifact) {
          return {
            connected: false,
            proxyProvider: "neriahpro_midtrans",
            proxyTransactionId: null,
            qrisImageUrl: null,
            qrisString: null,
            checkoutUrl: null,
            expiresAt: defaultExpiry,
            callbackUrlUsed: attempt.targetCallbackUrl,
            warning:
              json.error ||
              json.status_message ||
              json.message ||
              "Proxy Neriah Pro merespons HTTP 200 namun belum menyertakan tautan Midtrans Snap maupun kode QRIS.",
          };
        }

        const nowMs = Date.now();
        const availableChannels = await probeMidtransSnapChannels(checkoutUrl);
        return {
          connected: true,
          proxyProvider: "neriahpro_midtrans",
          proxyTransactionId: payload.transaction_id || snapToken || orderCode,
          qrisImageUrl,
          qrisString,
          checkoutUrl,
          expiresAt: clampOrderExpiryIso(payload.expires_at, nowMs),
          availableChannels,
          upstreamExpirySkewed: isUpstreamExpirySkewed(payload.expires_at, nowMs),
          callbackUrlUsed: attempt.targetCallbackUrl,
        };
      }

      const finalBody = errBodyText || (await attempt.res.text().catch(() => ""));
      proxyFailureWarning = formatUpstreamGatewayError({
        status: attempt.res.status,
        rawBody: finalBody,
        contentType: attempt.res.headers.get("content-type"),
        cfRay: attempt.res.headers.get("cf-ray"),
        callbackUrl: attempt.targetCallbackUrl,
      });

      // Only fail over to Midtrans Direct on upstream 5xx outage when a backup Midtrans Server Key exists;
      // for 4xx config/validation errors, surface the proxy diagnostic directly.
      if (!(attempt.res.status >= 500 && cfg.midtransServerKey)) {
        return {
          connected: false,
          proxyProvider: "neriahpro_midtrans",
          proxyTransactionId: null,
          qrisImageUrl: null,
          qrisString: null,
          checkoutUrl: null,
          expiresAt: defaultExpiry,
          callbackUrlUsed: attempt.targetCallbackUrl,
          warning: proxyFailureWarning,
        };
      }
    } catch (err) {
      proxyFailureWarning = `Gagal menghubungi Neriah Pro Proxy (${err instanceof Error ? err.message : "network error"}).`;
      if (!cfg.midtransServerKey) {
        return {
          connected: false,
          proxyProvider: "neriahpro_midtrans",
          proxyTransactionId: null,
          qrisImageUrl: null,
          qrisString: null,
          checkoutUrl: null,
          expiresAt: defaultExpiry,
          callbackUrlUsed: callbackUrl,
          warning: proxyFailureWarning,
        };
      }
    }
  }

  // Mode 2: Direct Midtrans Snap API (Credit/Debit Card 3DS, QRIS, GoPay, Virtual Account)
  // Falls back to Core API QRIS only if Snap is unavailable and user requested QRIS.
  if (cfg.midtransServerKey) {
    const authHeader = Buffer.from(`${cfg.midtransServerKey}:`).toString("base64");
    try {
      const snapEndpoint = cfg.midtransIsProduction
        ? "https://app.midtrans.com/snap/v1/transactions"
        : "https://app.sandbox.midtrans.com/snap/v1/transactions";
      const snapRes = await fetch(snapEndpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${authHeader}`,
          "X-Override-Notification": callbackUrl,
        },
        body: JSON.stringify({
          transaction_details: {
            order_id: orderCode,
            gross_amount: amountIdr,
          },
          enabled_payments: enabledPayments,
          credit_card: { secure: true },
          customer_details: {
            first_name: customerName,
            email: customerEmail,
          },
          item_details: [
            {
              id: `${planTier}-${billingCycle}`,
              price: amountIdr,
              quantity: 1,
              name: `ScheduleX ${planTier.toUpperCase()} (${billingCycle})`,
            },
          ],
          ...(returnUrl
            ? {
                callbacks: {
                  finish: returnUrl,
                  unfinish: returnUrl,
                  error: returnUrl,
                },
              }
            : {}),
          expiry: {
            unit: "minutes",
            duration: 15,
          },
        }),
        signal: AbortSignal.timeout(12_000),
      });

      const snapJson = (await snapRes.json().catch(() => ({}))) as {
        token?: string;
        redirect_url?: string;
        error_messages?: string[];
      };

      const directCheckoutUrl =
        snapJson.redirect_url ||
        (snapJson.token
          ? `${cfg.midtransIsProduction ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com"}/snap/v4/redirection/${encodeURIComponent(snapJson.token)}`
          : null);

      if (snapRes.ok && directCheckoutUrl) {
        const availableChannels =
          (await probeMidtransSnapChannels(directCheckoutUrl)) ?? enabledPayments;
        return {
          connected: true,
          proxyProvider: cfg.midtransIsProduction
            ? "midtrans_prod_snap"
            : "midtrans_sandbox_snap",
          proxyTransactionId: snapJson.token || orderCode,
          qrisImageUrl: null,
          qrisString: null,
          checkoutUrl: directCheckoutUrl,
          expiresAt: defaultExpiry,
          availableChannels,
          callbackUrlUsed: proxyCallbackUsed,
        };
      }
    } catch {
      // Fall through to Core QRIS fallback below
    }

    try {
      const baseUrl = cfg.midtransIsProduction
        ? "https://api.midtrans.com/v2/charge"
        : "https://api.sandbox.midtrans.com/v2/charge";
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${authHeader}`,
          "X-Override-Notification": callbackUrl,
        },
        body: JSON.stringify({
          payment_type: "qris",
          transaction_details: {
            order_id: orderCode,
            gross_amount: amountIdr,
          },
          qris: { acquirer: "gopay" },
          customer_details: {
            first_name: customerName,
            email: customerEmail,
          },
          item_details: [
            {
              id: `${planTier}-${billingCycle}`,
              price: amountIdr,
              quantity: 1,
              name: `ScheduleX ${planTier.toUpperCase()} (${billingCycle})`,
            },
          ],
        }),
        signal: AbortSignal.timeout(12_000),
      });

      const json = (await res.json()) as {
        status_code?: string;
        status_message?: string;
        transaction_id?: string;
        qr_string?: string;
        expiry_time?: string;
        actions?: Array<{ name?: string; url?: string }>;
      };

      const qrUrl = json.actions?.find((a) => a.name === "generate-qr-code")?.url || null;
      if (res.ok && (qrUrl || json.qr_string)) {
        return {
          connected: true,
          proxyProvider: cfg.midtransIsProduction ? "midtrans_prod_direct" : "midtrans_sandbox_direct",
          proxyTransactionId: json.transaction_id || orderCode,
          qrisImageUrl: qrUrl,
          qrisString: json.qr_string || null,
          checkoutUrl: null,
          expiresAt: clampOrderExpiryIso(json.expiry_time),
          callbackUrlUsed: proxyCallbackUsed,
        };
      }
      const directErr = json.status_message || `Midtrans HTTP ${res.status}`;
      return {
        connected: false,
        proxyProvider: "midtrans_direct",
        proxyTransactionId: null,
        qrisImageUrl: null,
        qrisString: null,
        checkoutUrl: null,
        expiresAt: defaultExpiry,
        callbackUrlUsed: proxyCallbackUsed,
        warning: proxyFailureWarning ? `${proxyFailureWarning} (Fallback Midtrans: ${directErr})` : directErr,
      };
    } catch (err) {
      const directErr = err instanceof Error ? err.message : "Midtrans error";
      return {
        connected: false,
        proxyProvider: "midtrans_direct",
        proxyTransactionId: null,
        qrisImageUrl: null,
        qrisString: null,
        checkoutUrl: null,
        expiresAt: defaultExpiry,
        callbackUrlUsed: proxyCallbackUsed,
        warning: proxyFailureWarning ? `${proxyFailureWarning} (Fallback Midtrans: ${directErr})` : directErr,
      };
    }
  }

  return {
    connected: false,
    proxyProvider: "neriahpro_midtrans",
    proxyTransactionId: null,
    qrisImageUrl: null,
    qrisString: null,
    checkoutUrl: null,
    expiresAt: defaultExpiry,
    warning:
      "API Key Proxy Neriah Pro (atau Midtrans Server Key) belum diisi di /admin -> SaaS & Pembayaran. Order tetap tercatat di database admin.",
  };
}

/**
 * Pushes an instant status transition directly to connected checkout browsers via
 * Supabase Realtime REST Broadcast (Zero Postgres WAL / RLS fan-out overhead;
 * scales to 100,000+ concurrent checkouts on Phoenix pub-sub).
 */
export async function broadcastOrderStatusUpdate(params: {
  orderCode: string;
  status: "paid" | "expired" | "cancelled" | "failed";
  planTier?: string | null;
  paidAt?: string | null;
}): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || !params.orderCode) return;

  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: getPaymentBroadcastChannelName(params.orderCode),
            event: PAYMENT_BROADCAST_EVENT,
            payload: {
              orderCode: params.orderCode,
              status: params.status,
              planTier: params.planTier ?? null,
              paidAt: params.paidAt ?? null,
              emittedAt: new Date().toISOString(),
            },
          },
        ],
      }),
      signal: AbortSignal.timeout(2_500),
    });
  } catch {
    // Best-effort push; jittered DB-only fallback still guarantees eventual consistency
  }
}

/**
 * Atomically & idempotently marks an order PAID, upgrades the buyer's Supabase profile plan,
 * and pushes a Zero-WAL Realtime Broadcast notification to the buyer's browser.
 * Safe under duplicate concurrent Midtrans/Neriah Pro webhook deliveries.
 */
export async function settleOrderAndUpgradeUser(params: {
  orderCode: string;
  proxyTransactionId?: string | null;
  verifiedBy: string;
  rawPayload?: Record<string, unknown>;
}): Promise<{ ok: boolean; alreadySettled?: boolean; order?: Record<string, unknown>; error?: string }> {
  const db = getServiceClient();
  if (!db) return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY missing" };

  const { data: order, error: fetchErr } = await db
    .from("saas_payment_orders")
    .select("*")
    .eq("order_code", params.orderCode)
    .maybeSingle();

  if (fetchErr || !order) {
    return { ok: false, error: "Order not found" };
  }

  // Fast-path idempotency: if already settled by an earlier webhook, skip duplicate profile writes
  if (order.status === "paid") {
    void broadcastOrderStatusUpdate({
      orderCode: params.orderCode,
      status: "paid",
      planTier: order.plan_tier,
      paidAt: order.paid_at,
    });
    return { ok: true, alreadySettled: true, order };
  }

  const nowIso = new Date().toISOString();
  const billingCycle = order.billing_cycle === "annual" ? "annual" : "monthly";
  const planTier = order.plan_tier === "pro" ? "pro" : "basic";
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + (billingCycle === "annual" ? 366 : 31));

  const nextMeta = {
    ...(typeof order.metadata === "object" && order.metadata ? order.metadata : {}),
    verifiedBy: params.verifiedBy,
    settledAt: nowIso,
    ...(params.rawPayload ? { webhookPayload: params.rawPayload } : {}),
  };

  // Atomic conditional guard (`.neq("status", "paid")`): only ONE concurrent webhook wins the upgrade!
  const { data: claimed } = await db
    .from("saas_payment_orders")
    .update({
      status: "paid",
      paid_at: order.paid_at || nowIso,
      proxy_transaction_id: params.proxyTransactionId || order.proxy_transaction_id,
      metadata: nextMeta,
      updated_at: nowIso,
    })
    .eq("id", order.id)
    .neq("status", "paid")
    .select("id")
    .maybeSingle();

  if (!claimed) {
    return { ok: true, alreadySettled: true, order: { ...order, status: "paid" } };
  }

  // Upgrade user's SaaS tier in `profiles`
  if (order.user_id) {
    await db
      .from("profiles")
      .update({
        plan: planTier,
        plan_expires_at: expiresAt.toISOString(),
      })
      .eq("id", order.user_id);
  } else if (order.user_email) {
    await db
      .from("profiles")
      .update({
        plan: planTier,
        plan_expires_at: expiresAt.toISOString(),
      })
      .eq("email", order.user_email);
  }

  await broadcastOrderStatusUpdate({
    orderCode: params.orderCode,
    status: "paid",
    planTier,
    paidAt: order.paid_at || nowIso,
  });

  return {
    ok: true,
    alreadySettled: false,
    order: { ...order, status: "paid", paid_at: order.paid_at || nowIso },
  };
}

export const NERIAHPRO_LARAVEL_PROXY_SNIPPET = `<?php
// Letakkan di neriahpro.com -> app/Http/Controllers/Api/MidtransProxyController.php
// Route (routes/api.php):
// Route::post('/midtrans/proxy/qris', [MidtransProxyController::class, 'createQris']);
// Pastikan APP_DEBUG=false di .env produksi neriahpro.com & aktifkan channel
// Kartu Kredit/Debit (Visa/Mastercard/JCB), Virtual Account, QRIS, GoPay di Midtrans Production Dashboard!
// Di webhook Midtrans neriahpro.com: bila order_id diawali "NPRO-SCH-", forward ke callback_url ScheduleX
// via Redis Queue + header X-NeriahPro-Signature (HMAC-SHA256).

namespace App\\Http\\Controllers\\Api;

use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\Http;
use App\\Http\\Controllers\\Controller;

class MidtransProxyController extends Controller
{
    public function createQris(Request $request)
    {
        $expectedKey = (string) config('services.schedulex.proxy_api_key', env('SCHEDULEX_PROXY_API_KEY'));
        $token = (string) $request->bearerToken();
        if (!$expectedKey || !$token || !hash_equals($expectedKey, $token)) {
            return response()->json(['error' => 'Unauthorized proxy token'], 401);
        }

        // Verifikasi HMAC-SHA256 dari X-NeriahPro-Signature
        $webhookSecret = (string) config('services.schedulex.webhook_secret', env('SCHEDULEX_WEBHOOK_SECRET'));
        $sig = (string) $request->header('X-NeriahPro-Signature', '');
        if ($webhookSecret !== '') {
            $expectedSig = hash_hmac('sha256', $request->getContent(), $webhookSecret);
            if (!$sig || !hash_equals($expectedSig, $sig)) {
                return response()->json(['error' => 'Invalid HMAC signature'], 401);
            }
        }

        $data = $request->validate([
            'order_code'        => 'required|string|max:64',
            'gross_amount'      => 'required|integer|min:1000',
            'plan_tier'         => 'required|in:basic,pro',
            'customer'          => 'required|array',
            'callback_url'      => 'required|url',
            'return_url'        => 'nullable|url',
            'enabled_payments'  => 'nullable|array',
            'enabled_payments.*'=> 'string|in:credit_card,gopay,other_qris,shopeepay,bca_va,bni_va,bri_va,echannel,permata_va,cimb_va',
        ]);

        // Memakai Midtrans Production Server Key resmi milik neriahpro.com (Merchant: "Neriah Pro")
        $serverKey = (string) config('services.midtrans.server_key', env('MIDTRANS_SERVER_KEY', ''));
        if ($serverKey === '') {
            return response()->json(['ok' => false, 'error' => 'MIDTRANS_SERVER_KEY belum terkonfigurasi di neriahpro.com'], 503);
        }
        $isProd = (bool) config('services.midtrans.is_production', env('MIDTRANS_IS_PRODUCTION', true));
        $snapEndpoint = $isProd
            ? 'https://app.midtrans.com/snap/v1/transactions'
            : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

        // Multi-metode default: Kartu Kredit/Debit (3DS), QRIS, GoPay, ShopeePay, Virtual Account Bank
        $enabledPayments = !empty($data['enabled_payments'])
            ? array_values($data['enabled_payments'])
            : ['credit_card', 'gopay', 'other_qris', 'shopeepay', 'bca_va', 'bni_va', 'bri_va', 'echannel', 'permata_va', 'cimb_va'];

        $payload = [
            'transaction_details' => [
                'order_id' => $data['order_code'],
                'gross_amount' => $data['gross_amount'],
            ],
            'enabled_payments' => $enabledPayments,
            'credit_card' => ['secure' => true],
            'customer_details' => [
                'first_name' => $data['customer']['name'] ?? 'ScheduleX Member',
                'email' => $data['customer']['email'] ?? '',
            ],
            'expiry' => ['unit' => 'minutes', 'duration' => 15],
        ];

        // Arahkan kembali ke halaman return ScheduleX setelah pembayaran selesai di Midtrans Snap
        if (!empty($data['return_url'])) {
            $payload['callbacks'] = [
                'finish'   => $data['return_url'],
                'unfinish' => $data['return_url'],
                'error'    => $data['return_url'],
            ];
        }

        try {
            $resp = Http::timeout(10)
                ->acceptJson()
                ->withBasicAuth($serverKey, '')
                ->withHeaders(['X-Override-Notification' => $data['callback_url']])
                ->post($snapEndpoint, $payload);
        } catch (\\Throwable $e) {
            return response()->json([
                'ok' => false,
                'error' => 'Upstream Midtrans connection error: ' . $e->getMessage(),
            ], 502);
        }

        $json = $resp->json() ?? [];
        $httpStatus = $resp->status();
        $safeStatus = ($httpStatus >= 200 && $httpStatus < 600) ? $httpStatus : 502;

        return response()->json([
            'ok' => $resp->successful() && !empty($json['redirect_url']),
            'transaction_id' => $json['token'] ?? $data['order_code'],
            'order_code' => $data['order_code'],
            'snap_token' => $json['token'] ?? null,
            'checkout_url' => $json['redirect_url'] ?? null,
            'qris_image_url' => null,
            'qris_string' => null,
            // Selalu kirim UTC ISO-8601 (gmdate / now('UTC')) agar bebas selisih timezone -8 jam!
            'expires_at' => now('UTC')->addMinutes(15)->toIso8601String(),
        ], $safeStatus);
    }
}
`;
