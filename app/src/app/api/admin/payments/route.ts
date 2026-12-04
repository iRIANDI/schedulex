import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getServiceSupabaseClient as getServiceClient,
  verifyAdminRequest,
} from "@/lib/admin-auth";
import { isValidUlid } from "@/lib/ulid";
import {
  expireStalePendingOrders,
  loadPaymentGatewayConfig,
  NERIAHPRO_LARAVEL_PROXY_SNIPPET,
  sanitizePaymentGatewayConfig,
  savePaymentGatewayConfig,
  settleOrderAndUpgradeUser,
} from "@/lib/payment-gateway";

const verifyPaymentsAdmin = () =>
  verifyAdminRequest("admin:payments", "Payments Admin access required");

const SaveGatewaySchema = z.object({
  mode: z.enum(["neriahpro_proxy", "midtrans_direct"]),
  merchantDisplayName: z.string().trim().min(2).max(80),
  neriahproProxyUrl: z.string().trim().max(300).default(""),
  neriahproStatusUrl: z.string().trim().max(300).default(""),
  neriahproApiKey: z.string().max(300).optional(),
  neriahproWebhookSecret: z.string().max(300).optional(),
  midtransIsProduction: z.boolean().default(true),
  midtransServerKey: z.string().max(300).optional(),
  midtransClientKey: z.string().max(300).default(""),
  basicMonthlyIdr: z.number().int().min(1000).max(50_000_000),
  basicAnnualIdr: z.number().int().min(1000).max(100_000_000),
  proMonthlyIdr: z.number().int().min(1000).max(50_000_000),
  proAnnualIdr: z.number().int().min(1000).max(100_000_000),
});

const AdminOrderActionSchema = z.object({
  action: z.enum(["verify_paid", "cancel"]),
  orderCode: z.string().trim().min(3).max(80),
});

export async function GET(request: NextRequest) {
  const auth = await verifyPaymentsAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Service role missing" }, { status: 500 });

  const cursor = request.nextUrl.searchParams.get("cursor");
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") || 20), 1), 100);

  // Sweep overdue pending orders before reading stats so Admin never sees ghost pending holds
  await expireStalePendingOrders();

  const [cfg, ordersRes, paidCountRes, paidSumRes, pendingRes] = await Promise.all([
    loadPaymentGatewayConfig(true),
    (() => {
      // O(1) keyset cursor pagination on saas_payment_orders (id desc — ULID is monotonically time-ordered!)
      let q = db
        .from("saas_payment_orders")
        .select("*")
        .order("id", { ascending: false })
        .limit(limit + 1);
      if (cursor && isValidUlid(cursor)) {
        q = q.lt("id", cursor);
      }
      return q;
    })(),
    db
      .from("saas_payment_orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "paid"),
    // Safe O(1) SQL aggregate when PostgREST aggregates are enabled, bounded fallback otherwise (never OOMs on 1M rows!)
    (async () => {
      const agg = await db
        .from("saas_payment_orders")
        .select("total:amount_idr.sum()")
        .eq("status", "paid")
        .maybeSingle();
      if (!agg.error && agg.data && typeof (agg.data as { total?: unknown }).total === "number") {
        return Number((agg.data as { total: number }).total);
      }
      const bounded = await db
        .from("saas_payment_orders")
        .select("amount_idr")
        .eq("status", "paid")
        .order("id", { ascending: false })
        .limit(5000);
      return ((bounded.data ?? []) as Array<{ amount_idr: number }>).reduce(
        (acc, r) => acc + Number(r.amount_idr || 0),
        0
      );
    })(),
    db
      .from("saas_payment_orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
  ]);

  const rows = ordersRes.data ?? [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const totalRevenueIdr = paidSumRes;

  return NextResponse.json({
    ok: true,
    config: sanitizePaymentGatewayConfig(cfg),
    stats: {
      totalRevenueIdr,
      paidCount: paidCountRes.count ?? 0,
      pendingCount: pendingRes.count ?? 0,
    },
    orders: {
      items: page,
      hasMore,
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    },
    laravelSnippet: NERIAHPRO_LARAVEL_PROXY_SNIPPET,
  });
}

export async function PUT(request: NextRequest) {
  const auth = await verifyPaymentsAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = SaveGatewaySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payment config payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const config = await savePaymentGatewayConfig(parsed.data, auth.user.email || "admin");
    return NextResponse.json({ ok: true, config });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving payment settings" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await verifyPaymentsAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = AdminOrderActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action payload" }, { status: 400 });
  }

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Service role missing" }, { status: 500 });

  if (parsed.data.action === "verify_paid") {
    const res = await settleOrderAndUpgradeUser({
      orderCode: parsed.data.orderCode,
      verifiedBy: `admin_manual:${auth.user.email || "admin"}`,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 404 });
    return NextResponse.json({ ok: true, status: "paid", orderCode: parsed.data.orderCode });
  }

  const { error } = await db
    .from("saas_payment_orders")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("order_code", parsed.data.orderCode);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, status: "cancelled", orderCode: parsed.data.orderCode });
}
