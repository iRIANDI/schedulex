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
import {
  isReusablePendingOrder,
  type PaymentMethodPreference,
} from "@/lib/payment-sync";

const CheckoutSchema = z.object({
  planTier: z.enum(["basic", "pro"]),
  billingCycle: z.enum(["monthly", "annual"]).default("monthly"),
  paymentMethod: z.enum(["all", "credit_card", "qris", "bank_transfer"]).default("all"),
  locale: z.enum(["id", "en"]).default("id"),
  forceNew: z.boolean().default(false),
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
  const { planTier, billingCycle, paymentMethod, locale, forceNew } = parsed.data;
  const amountIdr = computePriceIdr(cfg, planTier, billingCycle);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Million-user idempotency guard: reuse an active pending order (>= 3 min left) for the same
  // user/plan/cycle/amount/paymentMethod instead of creating duplicate Midtrans Snap transactions.
  if (!forceNew) {
    const { data: existingPending } = await db
      .from("saas_payment_orders")
      .select(
        "id, order_code, plan_tier, billing_cycle, amount_idr, payment_method, merchant_display_name, status, qris_image_url, qris_string, checkout_url, expires_at, metadata"
      )
      .eq("user_id", user.id)
      .eq("status", "pending")
      .eq("plan_tier", planTier)
      .eq("billing_cycle", billingCycle)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (
      existingPending &&
      isReusablePendingOrder({
        order: existingPending,
        planTier,
        billingCycle,
        amountIdr,
        paymentMethod,
        nowMs,
      })
    ) {
      const existingMeta =
        existingPending.metadata && typeof existingPending.metadata === "object"
          ? (existingPending.metadata as { availableChannels?: string[] })
          : {};
      return NextResponse.json({
        ok: true,
        reused: true,
        orderId: existingPending.id,
        orderCode: existingPending.order_code,
        planTier: existingPending.plan_tier,
        billingCycle: existingPending.billing_cycle,
        paymentMethod: paymentMethod as PaymentMethodPreference,
        availableChannels: existingMeta.availableChannels ?? null,
        amountIdr: existingPending.amount_idr,
        merchantDisplayName: existingPending.merchant_display_name || cfg.merchantDisplayName || "Neriah Pro",
        status: existingPending.status,
        connected: true,
        qrisImageUrl: existingPending.qris_image_url,
        qrisString: existingPending.qris_string,
        checkoutUrl: existingPending.checkout_url,
        expiresAt: existingPending.expires_at,
        serverNowIso: nowIso,
        warning: null,
      });
    }
  }

  const orderId = generateUlid();
  const orderCode = `NPRO-SCH-${orderId.slice(-10)}`;

  const appOrigin = resolvePublicCallbackOrigin({
    envCallbackOrigin: process.env.PAYMENT_CALLBACK_ORIGIN,
    forwardedHost: request.headers.get("x-forwarded-host"),
    requestOrigin: request.nextUrl.origin,
    envPublicAppUrl: process.env.NEXT_PUBLIC_APP_URL,
  });
  const callbackUrl = `${appOrigin}/api/webhooks/neriahpro-midtrans`;
  const returnUrl = `${appOrigin}/${locale}/payment/return?order_code=${encodeURIComponent(orderCode)}`;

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
    returnUrl,
    paymentMethod,
  });

  // Never create a zombie `pending` order if the gateway failed to issue a payable QRIS/checkout
  const initialStatus = charge.connected ? "pending" : "failed";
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
    payment_method: `midtrans_${paymentMethod}`,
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
      locale,
      paymentMethod,
      ...(charge.availableChannels ? { availableChannels: charge.availableChannels } : {}),
      callbackUrl: effectiveCallbackUrl,
      returnUrl,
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
    paymentMethod,
    availableChannels: charge.availableChannels ?? null,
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
