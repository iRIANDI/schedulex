import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isValidUlid } from "@/lib/ulid";
import {
  getMaxQuizLevelForPlan,
  getRequiredPlanForLevel,
  normalizePlanTier,
  normalizeRbacRole,
} from "@/lib/rbac";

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

export async function GET(request: NextRequest) {
  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const skillSlug = (request.nextUrl.searchParams.get("skillSlug") || "").trim();
  const stage = (request.nextUrl.searchParams.get("stage") || "sd_atas").trim();
  const level = Math.min(Math.max(Number(request.nextUrl.searchParams.get("level") || 1), 1), 10);
  const locale = request.nextUrl.searchParams.get("locale") === "en" ? "en" : "id";
  const mode = request.nextUrl.searchParams.get("mode") === "arena_timed" ? "arena_timed" : "solo_mastery";
  const cursor = request.nextUrl.searchParams.get("cursor");
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") || 10), 1), 30);

  // Determine user's active tier & RBAC role
  let plan = normalizePlanTier("free");
  let role = normalizeRbacRole("member", "free", false);
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const isEnvAdmin = getAdminEmails().includes((user.email || "").toLowerCase());
      const { data: prof } = await supabase
        .from("profiles")
        .select("plan, plan_expires_at, rbac_role")
        .eq("id", user.id)
        .maybeSingle();
      plan = normalizePlanTier(prof?.plan);
      if (
        plan !== "free" &&
        plan !== "admin" &&
        prof?.plan_expires_at &&
        new Date(prof.plan_expires_at) < new Date()
      ) {
        plan = "free";
      }
      role = normalizeRbacRole(prof?.rbac_role, plan, isEnvAdmin);
    }
  } catch {
    // Guest defaults to free tier
  }

  const maxUnlockedLevel = getMaxQuizLevelForPlan(plan, role);
  const requiredPlan = getRequiredPlanForLevel(level);

  // In Solo Mastery mode, levels above the user's tier are gracefully gated with clear paywall metadata.
  // Arena Countdown Level 1-2 is always open to everyone to compete!
  if (level > maxUnlockedLevel && !(mode === "arena_timed" && level <= 2)) {
    return NextResponse.json({
      ok: true,
      locked: true,
      requiredPlan,
      currentPlan: plan,
      maxUnlockedLevel,
      questions: [],
      hasMore: false,
      nextCursor: null,
    });
  }

  // O(1) keyset cursor query on indexed (skill_slug, education_stage, difficulty_level, id asc)
  let q = db
    .from("skill_quiz_questions")
    .select(
      "id, skill_slug, category, education_stage, min_age, max_age, difficulty_level, required_plan, locale, question_text, options, correct_index, explanation, time_limit_sec, points_base, curriculum_tag, source"
    )
    .eq("is_active", true)
    .eq("locale", locale)
    .order("id", { ascending: true })
    .limit(limit + 1);

  if (skillSlug) q = q.eq("skill_slug", skillSlug);
  if (stage) q = q.eq("education_stage", stage);
  q = q.eq("difficulty_level", level);
  if (cursor && isValidUlid(cursor)) q = q.gt("id", cursor);

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  return NextResponse.json({
    ok: true,
    locked: false,
    currentPlan: plan,
    maxUnlockedLevel,
    questions: page.map((r) => ({
      id: r.id,
      skillSlug: r.skill_slug,
      category: r.category,
      educationStage: r.education_stage,
      difficultyLevel: r.difficulty_level,
      requiredPlan: r.required_plan,
      locale: r.locale,
      questionText: r.question_text,
      options: Array.isArray(r.options) ? r.options : [],
      correctIndex: r.correct_index,
      explanation: r.explanation,
      timeLimitSec: r.time_limit_sec,
      pointsBase: r.points_base,
      curriculumTag: r.curriculum_tag,
      source: r.source,
    })),
    hasMore,
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
  });
}
