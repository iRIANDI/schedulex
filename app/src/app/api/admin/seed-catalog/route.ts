import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isMfaSatisfied, MFA_REQUIRED_ERROR } from "@/lib/supabase/mfa-guard";
import { scheduleCatalogSeed } from "@/lib/schedule-catalog-seed";
import { ultimateGlobalCatalogSeed } from "@/lib/ultimate-global-catalog-seed";
import type { ScheduleCatalogObject } from "@/types/schedule";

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

const SeedRequestSchema = z.object({
  mode: z.enum(["ultimate", "core_skill_tree", "all"]).default("ultimate"),
  categories: z
    .array(
      z.enum([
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
      ])
    )
    .optional(),
});

function toDbRow(item: ScheduleCatalogObject) {
  return {
    id: item.id,
    catalog_key: item.catalogKey ?? `${item.objectKind}:${item.slug}`,
    owner_user_id: null,
    slug: item.slug,
    parent_skill_slug: item.parentSkillSlug,
    phase: item.phase,
    object_kind: item.objectKind,
    title: item.title,
    summary: item.summary,
    category: item.category,
    min_age: item.minAge,
    max_age: item.maxAge,
    age_band_key: item.ageBandKey,
    default_duration_min: item.defaultDurationMin,
    sabbath_allowed: item.sabbathAllowed,
    tags: item.tags,
    search_keywords: item.searchKeywords ?? "",
    tokens: item.tokens,
    age_guidance: item.ageGuidance ?? null,
    version: item.version ?? 1,
    deleted_at: null,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Superadmin 1-Click Ultimate Global ULID Seeder API.
 * 100% Idempotent UPSERT on `catalog_key` with deterministic Crockford Base32 ULID primary keys.
 */
export async function POST(request: NextRequest) {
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

  const parsed = SeedRequestSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid seed request" }, { status: 400 });
  }

  const { mode, categories } = parsed.data;
  const t0 = Date.now();

  let sourceItems: ScheduleCatalogObject[] =
    mode === "all"
      ? [...scheduleCatalogSeed, ...ultimateGlobalCatalogSeed]
      : mode === "core_skill_tree"
        ? scheduleCatalogSeed
        : ultimateGlobalCatalogSeed;

  if (categories && categories.length > 0) {
    const catSet = new Set(categories);
    sourceItems = sourceItems.filter((item) => catSet.has(item.category));
  }

  const breakdownByCategory: Record<string, number> = {};
  for (const item of sourceItems) {
    breakdownByCategory[item.category] = (breakdownByCategory[item.category] ?? 0) + 1;
  }

  // Idempotent chunked upsert (100 rows per batch)
  const chunkSize = 100;
  let upserted = 0;

  for (let i = 0; i < sourceItems.length; i += chunkSize) {
    const batch = sourceItems.slice(i, i + chunkSize).map(toDbRow);
    const { error } = await adminDb
      .from("schedule_catalog_objects")
      .upsert(batch, { onConflict: "catalog_key" });

    if (error) {
      return NextResponse.json(
        { error: `Upsert failed at batch ${i}: ${error.message}` },
        { status: 500 }
      );
    }
    upserted += batch.length;
  }

  const { count: totalCatalogInDb } = await adminDb
    .from("schedule_catalog_objects")
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null);

  return NextResponse.json({
    ok: true,
    mode,
    upserted,
    totalCatalogInDb: totalCatalogInDb ?? upserted,
    breakdownByCategory,
    durationMs: Date.now() - t0,
  });
}
