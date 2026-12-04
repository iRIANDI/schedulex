import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  broadcastOrderStatusUpdate,
  loadPaymentGatewayConfig,
  settleOrderAndUpgradeUser,
  signHmacSha256,
  timingSafeHexEquals,
  verifyMidtransDirectSignature,
} from "@/lib/payment-gateway";

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Unified Webhook Receiver for BOTH:
 * 1) Neriah Pro Midtrans Proxy (`X-NeriahPro-Signature` HMAC-SHA256)
 * 2) Direct Midtrans Core API Notification (`signature_key` SHA-512)
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const cfg = await loadPaymentGatewayConfig(true);
  const orderCode = String(body.order_id || body.order_code || "").trim();
  const txStatus = String(body.transaction_status || body.status || "").toLowerCase();
  const statusCode = String(body.status_code || "200");
  const grossAmount = String(body.gross_amount || body.amount_idr || "");
  const txId = String(body.transaction_id || body.proxy_transaction_id || "");

  if (!orderCode) {
    return NextResponse.json({ error: "Missing order_id/order_code" }, { status: 400 });
  }

  // Verify cryptographic signature (HMAC-SHA256 from Neriah Pro Proxy OR SHA-512 from Midtrans)
  const proxySig = request.headers.get("x-neriahpro-signature") || "";
  const midtransSig = String(body.signature_key || "");

  let signatureValid = false;
  if (proxySig && cfg.neriahproWebhookSecret) {
    const expected = signHmacSha256(rawBody, cfg.neriahproWebhookSecret);
    signatureValid = timingSafeHexEquals(expected, proxySig);
  }
  if (!signatureValid && midtransSig && cfg.midtransServerKey) {
    signatureValid = verifyMidtransDirectSignature(
      orderCode,
      statusCode,
      grossAmount,
      cfg.midtransServerKey,
      midtransSig
    );
  }

  if (!signatureValid) {
    return NextResponse.json(
      { error: "Invalid webhook signature (verify Neriah Pro Webhook Secret or Midtrans Server Key)" },
      { status: 401 }
    );
  }

  if (txStatus === "settlement" || txStatus === "capture" || txStatus === "paid") {
    const settled = await settleOrderAndUpgradeUser({
      orderCode,
      proxyTransactionId: txId || null,
      verifiedBy: proxySig ? "neriahpro_proxy_webhook" : "midtrans_direct_webhook",
      rawPayload: body,
    });
    if (!settled.ok) {
      return NextResponse.json({ error: settled.error }, { status: 404 });
    }
    return NextResponse.json({ ok: true, status: "paid", orderCode });
  }

  if (txStatus === "expire" || txStatus === "expired" || txStatus === "cancel" || txStatus === "deny") {
    const db = getServiceClient();
    if (db) {
      const mappedStatus =
        txStatus === "expire" || txStatus === "expired"
          ? "expired"
          : txStatus === "cancel"
            ? "cancelled"
            : "failed";
      await db
        .from("saas_payment_orders")
        .update({ status: mappedStatus, updated_at: new Date().toISOString() })
        .eq("order_code", orderCode)
        .eq("status", "pending");
      await broadcastOrderStatusUpdate({
        orderCode,
        status: mappedStatus,
      });
    }
    return NextResponse.json({ ok: true, status: txStatus, orderCode });
  }

  return NextResponse.json({ ok: true, ignored: true, status: txStatus });
}
