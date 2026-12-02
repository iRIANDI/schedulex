import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateUlid, isValidUlid } from "@/lib/ulid";
import { tokenizeSearchText } from "@/lib/catalog-builder";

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

async function verifySuperAdmin() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { ok: false as const, status: 503, error: "Supabase not configured" };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false as const, status: 401, error: "Authentication required" };
  }
  const email = (user.email || "").toLowerCase();
  const isListedAdmin = getAdminEmails().includes(email);

  let isDbAdmin = false;
  if (!isListedAdmin) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("plan")
      .eq("id", user.id)
      .maybeSingle();
    isDbAdmin = prof?.plan === "admin";
  }

  if (!isListedAdmin && !isDbAdmin) {
    return { ok: false as const, status: 403, error: "Superadmin access required" };
  }
  return { ok: true as const, user };
}

const UpdatePlanSchema = z.object({
  userId: z.string().uuid(),
  plan: z.enum(["free", "basic", "pro", "admin"]),
});

const CreateGlobalCatalogSchema = z.object({
  title: z.string().trim().min(2).max(140),
  summary: z.string().trim().max(500).default(""),
  category: z.enum([
    "math",
    "music",
    "sports",
    "ai_tech",
    "finance_biz",
    "communication",
    "learning_meta",
    "wellness",
    "school",
    "sabbath",
    "play",
    "rest",
  ]),
  phase: z.number().int().min(0).max(6).default(6),
  minAge: z.number().int().min(4).max(99).default(6),
  maxAge: z.number().int().min(4).max(99).default(99),
  defaultDurationMin: z.number().int().min(10).max(240).default(30),
  tags: z.array(z.string()).default([]),
});

export async function GET(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is missing on server" },
      { status: 500 }
    );
  }

  const userCursor = request.nextUrl.searchParams.get("userCursor");
  const learnerCursor = request.nextUrl.searchParams.get("learnerCursor");
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") || 25), 1), 100);

  try {
    const [
      usersCountRes,
      learnersCountRes,
      blocksCountRes,
      catalogCountRes,
      syllabusCountRes,
    ] = await Promise.all([
      adminDb.from("profiles").select("id", { count: "exact", head: true }),
      adminDb.from("learner_profiles").select("id", { count: "exact", head: true }),
      adminDb
        .from("schedule_blocks")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null),
      adminDb
        .from("schedule_catalog_objects")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null),
      adminDb.from("schedule_syllabus_progress").select("id", { count: "exact", head: true }),
    ]);

    // O(1) Keyset Cursor Pagination for Accounts (id asc — ZERO OFFSET!)
    let usersQuery = adminDb
      .from("profiles")
      .select("id, username, email, avatar_url, plan, plan_expires_at, created_at, last_active_at")
      .order("id", { ascending: true })
      .limit(limit + 1);
    if (userCursor) {
      usersQuery = usersQuery.gt("id", userCursor);
    }

    // O(1) Keyset Cursor Pagination for ULID Learner Profiles (id asc — ZERO OFFSET!)
    let learnersQuery = adminDb
      .from("learner_profiles")
      .select("id, user_id, display_name, birth_date, grade_label, city_name, sabbath_enabled, target_sleep_hours, updated_at")
      .order("id", { ascending: true })
      .limit(limit + 1);
    if (learnerCursor && isValidUlid(learnerCursor)) {
      learnersQuery = learnersQuery.gt("id", learnerCursor);
    }

    const [usersRes, learnersRes] = await Promise.all([usersQuery, learnersQuery]);

    const userRows = usersRes.data ?? [];
    const usersHasMore = userRows.length > limit;
    const usersPage = usersHasMore ? userRows.slice(0, limit) : userRows;

    const learnerRows = learnersRes.data ?? [];
    const learnersHasMore = learnerRows.length > limit;
    const learnersPage = learnersHasMore ? learnerRows.slice(0, limit) : learnerRows;

    return NextResponse.json({
      adminEmail: auth.user.email,
      stats: {
        accounts: usersCountRes.count ?? 0,
        learnerProfiles: learnersCountRes.count ?? 0,
        activeScheduleBlocks: blocksCountRes.count ?? 0,
        catalogObjects: catalogCountRes.count ?? 0,
        syllabusProgressRows: syllabusCountRes.count ?? 0,
      },
      health: {
        supabaseConnected: true,
        serviceRoleConfigured: true,
        llmConfigured: Boolean(
          process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.startsWith("sk-...")
        ),
        appUrl: process.env.NEXT_PUBLIC_APP_URL || "",
        syncSecretConfigured: Boolean(process.env.SCHEDULE_SYNC_SECRET),
      },
      users: {
        items: usersPage,
        hasMore: usersHasMore,
        nextCursor: usersHasMore ? usersPage[usersPage.length - 1]?.id ?? null : null,
      },
      learners: {
        items: learnersPage,
        hasMore: learnersHasMore,
        nextCursor: learnersHasMore ? learnersPage[learnersPage.length - 1]?.id ?? null : null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Admin overview error" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const adminDb = getServiceClient();
  if (!adminDb) {
    return NextResponse.json({ error: "Service role missing" }, { status: 500 });
  }

  const parsed = UpdatePlanSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const { error } = await adminDb
    .from("profiles")
    .update({ plan: parsed.data.plan })
    .eq("id", parsed.data.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, userId: parsed.data.userId, plan: parsed.data.plan });
}

export async function POST(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const adminDb = getServiceClient();
  if (!adminDb) {
    return NextResponse.json({ error: "Service role missing" }, { status: 500 });
  }

  const parsed = CreateGlobalCatalogSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid catalog payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const c = parsed.data;
  const id = generateUlid();
  const slug = `global-${c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}-${id.slice(-4).toLowerCase()}`;
  const tokens = tokenizeSearchText(`${c.title} ${c.summary} ${c.tags.join(" ")}`);

  const { data, error } = await adminDb
    .from("schedule_catalog_objects")
    .insert({
      id,
      catalog_key: `global:${slug}`,
      owner_user_id: null,
      slug,
      parent_skill_slug: "custom",
      phase: c.phase,
      object_kind: "custom",
      title: c.title,
      summary: c.summary,
      category: c.category,
      min_age: Math.min(c.minAge, c.maxAge),
      max_age: Math.max(c.minAge, c.maxAge),
      age_band_key: "all",
      default_duration_min: c.defaultDurationMin,
      sabbath_allowed: c.category === "sabbath" || c.category === "rest",
      tags: c.tags,
      search_keywords: c.tags.join(" "),
      tokens,
      version: 1,
      updated_at: new Date().toISOString(),
    })
    .select("id, title, category, default_duration_min")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, item: data });
}
