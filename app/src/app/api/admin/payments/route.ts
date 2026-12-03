import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isMfaSatisfied, MFA_REQUIRED_ERROR } from "@/lib/supabase/mfa-guard";
import { isValidUlid } from "@/lib/ulid";
import { hasPermission, normalizePlanTier, normalizeRbacRole } from "@/lib/rbac";
import {
  loadPaymentGatewayConfig,
  NERIAHPRO_LARAVEL_PROXY_SNIPPET,
  sanitizePaymentGatewayConfig,
  savePaymentGatewayConfig,
  settleOrderAndUpgradeUser,
} from "@/lib/payment-gateway";

function getAdminEmails(): string[] {
  return `${process.env.ADMIN_EMAILS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? ""}`
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function verifyPaymentsAdmin() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { ok: false as const, status: 503, error: "Supabase not configured" };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401, error: "Authentication required" };
  if (!(await isMfaSatisfied(supabase, user))) {
    return { ok: false as const, status: 403, error: MFA_REQUIRED_ERROR };
  }

  const email = (user.email || "").toLowerCase();
  const isEnvAdmin = getAdminEmails().includes(email);
  const { data: prof } = await supabase
    .from("profiles")
    .select("plan, rbac_role")
    .eq("id", user.id)
    .maybeSingle();

  const plan = normalizePlanTier(prof?.plan);
  const role = normalizeRbacRole(prof?.rbac_role, prof?.plan, isEnvAdmin);
  if (!hasPermission(role, plan, "admin:payments")) {
    return { ok: false as const, status: 403, error: "Payments Admin access required" };
  }
  return { ok: true as const, user };
}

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

  const [cfg, ordersRes, paidRes, pendingRes] = await Promise.all([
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
    db.from("saas_payment_orders").select("amount_idr").eq("status", "paid"),
    db
      .from("saas_payment_orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
  ]);

  const rows = ordersRes.data ?? [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const paidRows = (paidRes.data ?? []) as Array<{ amount_idr: number }>;
  const totalRevenueIdr = paidRows.reduce((acc, r) => acc + Number(r.amount_idr || 0), 0);

  return NextResponse.json({
    ok: true,
    config: sanitizePaymentGatewayConfig(cfg),
    stats: {
      totalRevenueIdr,
      paidCount: paidRows.length,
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
