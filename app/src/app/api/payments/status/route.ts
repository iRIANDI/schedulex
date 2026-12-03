import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { loadPaymentGatewayConfig, settleOrderAndUpgradeUser } from "@/lib/payment-gateway";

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

  // If still pending and direct Midtrans server key exists, check live Midtrans status endpoint
  if (order.status === "pending") {
    const cfg = await loadPaymentGatewayConfig();
    if (cfg.mode === "midtrans_direct" && cfg.midtransServerKey) {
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
              paidAt: new Date().toISOString(),
            });
          }
        }
      } catch {
        // Ignore transient poll errors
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
  });
}
