import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateUlid } from "@/lib/ulid";
import {
  chargeQrisViaGateway,
  computePriceIdr,
  expireStalePendingOrders,
  loadPaymentGatewayConfig,
  resolvePublicCallbackOrigin,
} from "@/lib/payment-gateway";

const CheckoutSchema = z.object({
  planTier: z.enum(["basic", "pro"]),
  billingCycle: z.enum(["monthly", "annual"]).default("monthly"),
});

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu untuk upgrade paket." }, { status: 401 });
  }

  const parsed = CheckoutSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Pilihan paket tidak valid." }, { status: 400 });
  }

  const db = getServiceClient();
  if (!db) {
    return NextResponse.json({ error: "Database server belum siap." }, { status: 500 });
  }

  // Anti-Hold-Forever: expire any stale overdue pending orders for this user first
  await expireStalePendingOrders(user.id);

  const cfg = await loadPaymentGatewayConfig();
  const { planTier, billingCycle } = parsed.data;
  const amountIdr = computePriceIdr(cfg, planTier, billingCycle);
  const orderId = generateUlid();
  const orderCode = `NPRO-SCH-${orderId.slice(-10)}`;

  const appOrigin = resolvePublicCallbackOrigin({
    envCallbackOrigin: process.env.PAYMENT_CALLBACK_ORIGIN,
    forwardedHost: request.headers.get("x-forwarded-host"),
    requestOrigin: request.nextUrl.origin,
    envPublicAppUrl: process.env.NEXT_PUBLIC_APP_URL,
  });
  const callbackUrl = `${appOrigin}/api/webhooks/neriahpro-midtrans`;

  const customerName =
    String(
      user.user_metadata?.full_name ||
        user.user_metadata?.user_name ||
        user.email.split("@")[0] ||
        "Member"
    ).slice(0, 60);

  const charge = await chargeQrisViaGateway({
    cfg,
    orderCode,
    amountIdr,
    planTier,
    billingCycle,
    customerEmail: user.email,
    customerName,
    callbackUrl,
  });

  // Never create a zombie `pending` order if the gateway failed to issue a payable QRIS/checkout
  const initialStatus = charge.connected ? "pending" : "failed";
  const nowIso = new Date().toISOString();
  const effectiveCallbackUrl = charge.callbackUrlUsed || callbackUrl;

  const { error: insertErr } = await db.from("saas_payment_orders").insert({
    id: orderId,
    order_code: orderCode,
    user_id: user.id,
    user_email: user.email.toLowerCase(),
    plan_tier: planTier,
    billing_cycle: billingCycle,
    amount_idr: amountIdr,
    currency: "IDR",
    payment_method: "qris_neriahpro",
    merchant_display_name: cfg.merchantDisplayName || "Neriah Pro",
    status: initialStatus,
    proxy_provider: charge.proxyProvider,
    proxy_transaction_id: charge.proxyTransactionId,
    qris_image_url: charge.qrisImageUrl,
    qris_string: charge.qrisString,
    checkout_url: charge.checkoutUrl,
    expires_at: charge.expiresAt,
    metadata: {
      customerName,
      callbackUrl: effectiveCallbackUrl,
      connected: charge.connected,
      ...(charge.upstreamExpirySkewed ? { upstreamExpirySkewed: true } : {}),
      ...(charge.warning ? { warning: charge.warning } : {}),
    },
    created_at: nowIso,
    updated_at: nowIso,
  });

  if (insertErr) {
    return NextResponse.json(
      { error: `Gagal mencatat order: ${insertErr.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    orderId,
    orderCode,
    planTier,
    billingCycle,
    amountIdr,
    merchantDisplayName: cfg.merchantDisplayName || "Neriah Pro",
    status: initialStatus,
    connected: charge.connected,
    qrisImageUrl: charge.qrisImageUrl,
    qrisString: charge.qrisString,
    checkoutUrl: charge.checkoutUrl,
    expiresAt: charge.expiresAt,
    serverNowIso: nowIso,
    warning: charge.warning || null,
  });
}
