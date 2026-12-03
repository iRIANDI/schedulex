import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { cancelGatewayOrder, loadPaymentGatewayConfig } from "@/lib/payment-gateway";

const CancelSchema = z.object({
  orderCode: z.string().trim().min(3).max(80),
});

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * User-initiated Anti-Hold-Forever cancellation endpoint.
 * Safely transitions a user's own `pending` order to `cancelled` so no payment stays held indefinitely.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = CancelSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "orderCode tidak valid." }, { status: 400 });
  }

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });

  const { data: order } = await db
    .from("saas_payment_orders")
    .select("*")
    .eq("order_code", parsed.data.orderCode)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Order tidak ditemukan." }, { status: 404 });
  }

  if (order.status === "paid") {
    return NextResponse.json(
      { error: "Order sudah lunas dan tidak dapat dibatalkan." },
      { status: 409 }
    );
  }

  if (order.status === "cancelled" || order.status === "expired" || order.status === "failed") {
    return NextResponse.json({
      ok: true,
      orderCode: order.order_code,
      status: order.status,
    });
  }

  const nowIso = new Date().toISOString();
  const nextMeta = {
    ...(typeof order.metadata === "object" && order.metadata ? order.metadata : {}),
    cancelledBy: "user",
    cancelledAt: nowIso,
  };

  const { error: updErr } = await db
    .from("saas_payment_orders")
    .update({
      status: "cancelled",
      metadata: nextMeta,
      updated_at: nowIso,
    })
    .eq("id", order.id)
    .eq("status", "pending");

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  const cfg = await loadPaymentGatewayConfig();
  await cancelGatewayOrder({ cfg, orderCode: order.order_code });

  return NextResponse.json({
    ok: true,
    orderCode: order.order_code,
    status: "cancelled",
  });
}
