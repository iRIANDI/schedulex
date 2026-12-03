import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isMfaSatisfied, MFA_REQUIRED_ERROR } from "@/lib/supabase/mfa-guard";
import { generateUlid, isValidUlid } from "@/lib/ulid";
import { tokenizeSearchText } from "@/lib/catalog-builder";
import { getSanitizedAiSystemConfig } from "@/lib/ai-provider-router";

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
  if (!(await isMfaSatisfied(supabase, user))) {
    return { ok: false as const, status: 403, error: MFA_REQUIRED_ERROR };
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
  plan: z.enum(["free", "basic", "pro", "admin"]).optional(),
  rbacRole: z.enum(["member", "mentor", "moderator", "super_admin"]).optional(),
});

const VALID_CATEGORIES = [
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
] as const;

const CreateGlobalCatalogSchema = z
  .object({
    title: z.string().trim().max(140).optional(),
    titleId: z.string().trim().max(140).optional(),
    titleEn: z.string().trim().max(140).optional(),
    summary: z.string().trim().max(500).default(""),
    category: z.enum(VALID_CATEGORIES),
    phase: z.number().int().min(0).max(6).default(6),
    minAge: z.number().int().min(4).max(99).default(6),
    maxAge: z.number().int().min(4).max(99).default(99),
    defaultDurationMin: z.number().int().min(10).max(240).default(60),
    sabbathAllowed: z.boolean().optional(),
    tags: z.array(z.string()).default([]),
  })
  .refine(
    (d) => {
      const candidate = d.titleId || d.titleEn || d.title || "";
      return candidate.trim().length >= 2;
    },
    { message: "Title (Indonesian or English) must be at least 2 characters" }
  );

function sanitizeIlikeTerm(raw: string): string {
  return raw.replace(/[%_,()]/g, " ").trim().slice(0, 80);
}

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
  const catalogCursor = request.nextUrl.searchParams.get("catalogCursor");
  const catalogSearch = sanitizeIlikeTerm(request.nextUrl.searchParams.get("catalogSearch") || "");
  const catalogCategoryRaw = request.nextUrl.searchParams.get("catalogCategory") || "";
  const catalogCategory = (VALID_CATEGORIES as readonly string[]).includes(catalogCategoryRaw)
    ? catalogCategoryRaw
    : "";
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
      .select("id, username, email, avatar_url, plan, rbac_role, plan_expires_at, created_at, last_active_at")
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

    // O(1) Keyset Cursor Pagination for Global ULID Catalog Objects (id asc — ZERO OFFSET!)
    let catalogQuery = adminDb
      .from("schedule_catalog_objects")
      .select(
        "id, catalog_key, slug, title, summary, category, phase, object_kind, min_age, max_age, default_duration_min, sabbath_allowed, tags, search_keywords, updated_at"
      )
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .limit(limit + 1);
    if (catalogCategory) {
      catalogQuery = catalogQuery.eq("category", catalogCategory);
    }
    if (catalogSearch) {
      catalogQuery = catalogQuery.or(
        `title.ilike.%${catalogSearch}%,search_keywords.ilike.%${catalogSearch}%,summary.ilike.%${catalogSearch}%`
      );
    }
    if (catalogCursor && isValidUlid(catalogCursor)) {
      catalogQuery = catalogQuery.gt("id", catalogCursor);
    }

    const [usersRes, learnersRes, catalogRes, aiConfig] = await Promise.all([
      usersQuery,
      learnersQuery,
      catalogQuery,
      getSanitizedAiSystemConfig(),
    ]);

    const userRows = usersRes.data ?? [];
    const usersHasMore = userRows.length > limit;
    const usersPage = usersHasMore ? userRows.slice(0, limit) : userRows;

    const learnerRows = learnersRes.data ?? [];
    const learnersHasMore = learnerRows.length > limit;
    const learnersPage = learnersHasMore ? learnerRows.slice(0, limit) : learnerRows;

    const catalogRows = catalogRes.data ?? [];
    const catalogHasMore = catalogRows.length > limit;
    const catalogPage = catalogHasMore ? catalogRows.slice(0, limit) : catalogRows;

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
        llmConfigured: aiConfig.readyCount > 0,
        readyAiProviders: aiConfig.readyCount,
        activePrimaryProvider: aiConfig.primaryProvider,
        activePrimaryModel: aiConfig.providers[aiConfig.primaryProvider]?.modelId ?? "",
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
      catalog: {
        items: catalogPage,
        hasMore: catalogHasMore,
        nextCursor: catalogHasMore ? catalogPage[catalogPage.length - 1]?.id ?? null : null,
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

  const patchPayload: Record<string, string> = {};
  if (parsed.data.plan) patchPayload.plan = parsed.data.plan;
  if (parsed.data.rbacRole) patchPayload.rbac_role = parsed.data.rbacRole;
  if (parsed.data.plan === "admin" && !parsed.data.rbacRole) {
    patchPayload.rbac_role = "super_admin";
  }
  if (parsed.data.rbacRole === "super_admin" && !parsed.data.plan) {
    patchPayload.plan = "admin";
  }
  if (Object.keys(patchPayload).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const { error } = await adminDb
    .from("profiles")
    .update(patchPayload)
    .eq("id", parsed.data.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    userId: parsed.data.userId,
    plan: patchPayload.plan,
    rbacRole: patchPayload.rbac_role,
  });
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
  const titleId = (c.titleId || c.title || c.titleEn || "").trim();
  const titleEn = (c.titleEn || c.title || c.titleId || "").trim();
  const primaryTitle = titleId || titleEn;
  const id = generateUlid();
  const slugBase = (titleEn || titleId)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const slug = `global-${slugBase || "activity"}-${id.slice(-4).toLowerCase()}`;

  const mergedKeywords = Array.from(
    new Set(
      [titleId, titleEn, c.category, ...c.tags]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  const searchKeywords = mergedKeywords.join(" ");
  const tokens = tokenizeSearchText(`${titleId} ${titleEn} ${c.summary} ${searchKeywords}`);
  const ageGuidance = {
    "6-9": `${titleId} (${titleEn}): Eksplorasi dasar dan kebiasaan rutin 25–45m.`,
    "10-12": `${titleId} (${titleEn}): Teknik terstruktur, proyek mini mingguan, dan latihan mandiri.`,
    "13-15": `${titleId} (${titleEn}): Pendalaman terukur, konsistensi latihan, dan portofolio.`,
    "16-18": `${titleId} (${titleEn}): Standar performa tinggi, sertifikasi, dan penerapan nyata.`,
    "19+": `${titleId} (${titleEn}): Penguasaan lanjutan, spesialisasi mandiri, dan kontribusi.`,
  };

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
      title: primaryTitle,
      summary: c.summary,
      category: c.category,
      min_age: Math.min(c.minAge, c.maxAge),
      max_age: Math.max(c.minAge, c.maxAge),
      age_band_key: "all",
      default_duration_min: c.defaultDurationMin,
      sabbath_allowed:
        c.sabbathAllowed ?? (c.category === "sabbath" || c.category === "rest"),
      tags: Array.from(new Set(["global", c.category, ...c.tags])),
      search_keywords: searchKeywords,
      tokens,
      age_guidance: ageGuidance,
      version: 1,
      updated_at: new Date().toISOString(),
    })
    .select(
      "id, catalog_key, slug, title, summary, category, phase, object_kind, min_age, max_age, default_duration_min, sabbath_allowed, tags, search_keywords, updated_at"
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, item: data, i18nTitles: { id: titleId, en: titleEn } });
}

export async function DELETE(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const adminDb = getServiceClient();
  if (!adminDb) {
    return NextResponse.json({ error: "Service role missing" }, { status: 500 });
  }

  const catalogId = request.nextUrl.searchParams.get("catalogId") || "";
  if (!isValidUlid(catalogId)) {
    return NextResponse.json({ error: "Valid 26-character ULID catalogId required" }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  const { error } = await adminDb
    .from("schedule_catalog_objects")
    .update({ deleted_at: nowIso, updated_at: nowIso })
    .eq("id", catalogId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deletedId: catalogId });
}
