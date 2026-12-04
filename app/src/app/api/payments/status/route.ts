import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  broadcastOrderStatusUpdate,
  loadPaymentGatewayConfig,
  settleOrderAndUpgradeUser,
} from "@/lib/payment-gateway";
import {
  evaluateUpstreamStatusCooldown,
  type UpstreamCheckMode,
} from "@/lib/payment-sync";

const MAX_COOLDOWN_ENTRIES = 2000;
const upstreamCheckCache = new Map<string, number>();

function recordUpstreamCheck(orderCode: string, nowMs: number) {
  if (upstreamCheckCache.size >= MAX_COOLDOWN_ENTRIES) {
    const oldestKey = upstreamCheckCache.keys().next().value;
    if (oldestKey) upstreamCheckCache.delete(oldestKey);
  }
  upstreamCheckCache.set(orderCode, nowMs);
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(request: NextRequest) {
  const orderCode = (request.nextUrl.searchParams.get("orderCode") || "").trim();
  const forceUpstream = request.nextUrl.searchParams.get("force") === "1";
  const isExpiryReconcile = request.nextUrl.searchParams.get("reconcile") === "1";
  const checkMode: UpstreamCheckMode = forceUpstream
    ? "manual"
    : isExpiryReconcile
      ? "expiry_reconcile"
      : "passive";
  if (!orderCode) {
    return NextResponse.json({ error: "orderCode required" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });

  const { data: order } = await db
    .from("saas_payment_orders")
    .select("*")
    .eq("order_code", orderCode)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Anti-Hold-Forever: automatically expire overdue pending orders right on status check
  // (when `reconcile=1` is NOT set; if `reconcile=1`, allow one final upstream settlement check first!)
  if (order.status === "pending" && order.expires_at && !isExpiryReconcile) {
    const expMs = Date.parse(String(order.expires_at));
    if (Number.isFinite(expMs) && nowMs >= expMs) {
      await db
        .from("saas_payment_orders")
        .update({ status: "expired", updated_at: nowIso })
        .eq("id", order.id)
        .eq("status", "pending");
      void broadcastOrderStatusUpdate({
        orderCode: order.order_code,
        status: "expired",
        planTier: order.plan_tier,
      });
      return NextResponse.json({
        ok: true,
        orderCode: order.order_code,
        status: "expired",
        planTier: order.plan_tier,
        amountIdr: order.amount_idr,
        merchantDisplayName: order.merchant_display_name,
        paidAt: order.paid_at,
        expiresAt: order.expires_at,
        serverNowIso: nowIso,
        upstreamChecked: false,
        retryAfterMs: 0,
      });
    }
  }

  // Million-user scale invariant:
  // - Passive background checks NEVER call `neriahpro.com` or Midtrans (O(1) local Postgres read only!).
  // - Upstream reconcile runs ONLY on explicit manual click (`?force=1`, >= 5s distributed cooldown)
  //   or single end-of-window reconciliation (`?reconcile=1`, >= 15s distributed cooldown),
  //   coordinated across all stateless serverless instances via `metadata.lastUpstreamCheckAt`.
  let upstreamChecked = false;
  let retryAfterMs = 0;

  if (order.status === "pending") {
    const meta =
      order.metadata && typeof order.metadata === "object"
        ? (order.metadata as Record<string, unknown>)
        : {};
    const memLastMs = upstreamCheckCache.get(orderCode) ?? 0;
    const metaLastMs =
      typeof meta.lastUpstreamCheckAt === "string"
        ? Date.parse(meta.lastUpstreamCheckAt)
        : 0;
    const lastCheckedAtMs = Math.max(
      memLastMs,
      Number.isFinite(metaLastMs) ? metaLastMs : 0
    );
    const cooldown = evaluateUpstreamStatusCooldown({
      mode: checkMode,
      lastCheckedAtMs: lastCheckedAtMs > 0 ? lastCheckedAtMs : null,
      nowMs,
    });
    retryAfterMs = cooldown.retryAfterMs;

    if (cooldown.shouldQuery) {
      const cfg = await loadPaymentGatewayConfig();
      const persistDistributedCooldown = async () => {
        recordUpstreamCheck(orderCode, nowMs);
        await db
          .from("saas_payment_orders")
          .update({
            metadata: { ...meta, lastUpstreamCheckAt: nowIso },
            updated_at: nowIso,
          })
          .eq("id", order.id)
          .eq("status", "pending");
      };

      if (cfg.mode === "neriahpro_proxy" && cfg.neriahproStatusUrl && cfg.neriahproApiKey) {
        await persistDistributedCooldown();
        upstreamChecked = true;
        try {
          const sep = cfg.neriahproStatusUrl.includes("?") ? "&" : "?";
          const res = await fetch(
            `${cfg.neriahproStatusUrl}${sep}order_code=${encodeURIComponent(orderCode)}`,
            {
              headers: {
                Authorization: `Bearer ${cfg.neriahproApiKey}`,
                Accept: "application/json",
              },
              signal: AbortSignal.timeout(4500),
            }
          );
          if (res.ok) {
            const json = (await res.json()) as {
              status?: string;
              transaction_status?: string;
              transaction_id?: string;
            };
            const upstream = String(json.transaction_status || json.status || "").toLowerCase();
            if (upstream === "settlement" || upstream === "capture" || upstream === "paid") {
              await settleOrderAndUpgradeUser({
                orderCode,
                proxyTransactionId: json.transaction_id || null,
                verifiedBy: "neriahpro_status_poll",
              });
              return NextResponse.json({
                ok: true,
                orderCode,
                status: "paid",
                planTier: order.plan_tier,
                paidAt: nowIso,
                serverNowIso: nowIso,
                upstreamChecked: true,
                retryAfterMs: 0,
              });
            }
            if (upstream === "expire" || upstream === "expired" || upstream === "cancel" || upstream === "cancelled" || upstream === "deny") {
              const isExpireSignal = upstream === "expire" || upstream === "expired";
              const orderCreatedMs = order.created_at ? Date.parse(String(order.created_at)) : 0;
              const orderAgeMs =
                Number.isFinite(orderCreatedMs) && orderCreatedMs > 0 ? nowMs - orderCreatedMs : 0;
              const localExpMs = order.expires_at ? Date.parse(String(order.expires_at)) : 0;
              const localStillActive = Number.isFinite(localExpMs) && nowMs < localExpMs;

              // Guard against upstream proxy clock/timezone skew (e.g. Neriah Pro saving expires_at -8h in UTC
              // and immediately reporting "expired" 1 second after creation while Midtrans Snap is still live!).
              const ignoreFalseUpstreamExpiry =
                isExpireSignal &&
                localStillActive &&
                (Boolean(meta.upstreamExpirySkewed) || orderAgeMs < 2 * 60 * 1000);

              if (!ignoreFalseUpstreamExpiry) {
                const mapped = isExpireSignal
                  ? "expired"
                  : upstream === "cancel" || upstream === "cancelled"
                    ? "cancelled"
                    : "failed";
                await db
                  .from("saas_payment_orders")
                  .update({ status: mapped, updated_at: nowIso })
                  .eq("id", order.id)
                  .eq("status", "pending");
                return NextResponse.json({
                  ok: true,
                  orderCode,
                  status: mapped,
                  planTier: order.plan_tier,
                  expiresAt: order.expires_at,
                  serverNowIso: nowIso,
                  upstreamChecked: true,
                  retryAfterMs: 0,
                });
              }
            }
          }
        } catch {
          // Neriah Pro status endpoint is optional; webhook still handles instant settlement
        }
      } else if (cfg.mode === "midtrans_direct" && cfg.midtransServerKey) {
        await persistDistributedCooldown();
        upstreamChecked = true;
        try {
          const statusBase = cfg.midtransIsProduction
            ? "https://api.midtrans.com/v2"
            : "https://api.sandbox.midtrans.com/v2";
          const authHeader = Buffer.from(`${cfg.midtransServerKey}:`).toString("base64");
          const res = await fetch(`${statusBase}/${encodeURIComponent(orderCode)}/status`, {
            headers: { Authorization: `Basic ${authHeader}`, Accept: "application/json" },
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              transaction_status?: string;
              transaction_id?: string;
            };
            if (json.transaction_status === "settlement" || json.transaction_status === "capture") {
              await settleOrderAndUpgradeUser({
                orderCode,
                proxyTransactionId: json.transaction_id || null,
                verifiedBy: "midtrans_status_poll",
              });
              return NextResponse.json({
                ok: true,
                orderCode,
                status: "paid",
                planTier: order.plan_tier,
                paidAt: nowIso,
                serverNowIso: nowIso,
                upstreamChecked: true,
                retryAfterMs: 0,
              });
            }
            if (
              json.transaction_status === "expire" ||
              json.transaction_status === "cancel" ||
              json.transaction_status === "deny"
            ) {
              const mapped =
                json.transaction_status === "expire"
                  ? "expired"
                  : json.transaction_status === "cancel"
                    ? "cancelled"
                    : "failed";
              await db
                .from("saas_payment_orders")
                .update({ status: mapped, updated_at: nowIso })
                .eq("id", order.id)
                .eq("status", "pending");
              return NextResponse.json({
                ok: true,
                orderCode,
                status: mapped,
                planTier: order.plan_tier,
                expiresAt: order.expires_at,
                serverNowIso: nowIso,
                upstreamChecked: true,
                retryAfterMs: 0,
              });
            }
          }
        } catch {
          // Ignore transient poll errors
        }
      }
    }
    // If expiry reconciliation ran and order is still unpaid past expires_at, close cleanly now
    if (isExpiryReconcile && order.expires_at) {
      const expMs = Date.parse(String(order.expires_at));
      if (Number.isFinite(expMs) && nowMs >= expMs) {
        await db
          .from("saas_payment_orders")
          .update({ status: "expired", updated_at: nowIso })
          .eq("id", order.id)
          .eq("status", "pending");
        void broadcastOrderStatusUpdate({
          orderCode: order.order_code,
          status: "expired",
          planTier: order.plan_tier,
        });
        return NextResponse.json({
          ok: true,
          orderCode: order.order_code,
          status: "expired",
          planTier: order.plan_tier,
          amountIdr: order.amount_idr,
          merchantDisplayName: order.merchant_display_name,
          paidAt: order.paid_at,
          expiresAt: order.expires_at,
          serverNowIso: nowIso,
          upstreamChecked,
          retryAfterMs: 0,
        });
      }
    }
  }

  return NextResponse.json({
    ok: true,
    orderCode: order.order_code,
    status: order.status,
    planTier: order.plan_tier,
    amountIdr: order.amount_idr,
    merchantDisplayName: order.merchant_display_name,
    paidAt: order.paid_at,
    expiresAt: order.expires_at,
    serverNowIso: nowIso,
    upstreamChecked,
    retryAfterMs,
  });
}
