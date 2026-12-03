import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  generateCurriculumQuestionsWithAi,
  type EducationStage,
} from "@/lib/quiz-bank-engine";
import {
  getMaxQuizLevelForPlan,
  getRequiredPlanForLevel,
  normalizePlanTier,
  normalizeRbacRole,
} from "@/lib/rbac";
import {
  extractClientIp,
  inspectTextSecurity,
  loadSecuritySettings,
  recordSecurityThreatAsync,
} from "@/lib/ai-security-guard";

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

const GenerateQuizSchema = z.object({
  skillSlug: z.string().trim().min(2).max(100),
  activityTitle: z.string().trim().max(140).optional(),
  category: z.string().trim().max(40).optional(),
  educationStage: z.enum(["tk", "sd_awal", "sd_atas", "smp", "sma", "kuliah", "kerja"]),
  difficultyLevel: z.number().int().min(1).max(10).default(1),
  count: z.number().int().min(3).max(10).default(5),
  locale: z.enum(["id", "en"]).default("id"),
});

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Login terlebih dahulu untuk membuat soal otomatis dengan AI." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = GenerateQuizSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Parameter generator soal tidak valid." }, { status: 400 });
  }

  // Malware & Prompt Injection guard
  const secSettings = await loadSecuritySettings();
  const secVerdict = inspectTextSecurity(
    `${parsed.data.skillSlug} ${parsed.data.activityTitle || ""}`,
    secSettings,
    "chat"
  );
  if (secVerdict.action === "blocked") {
    recordSecurityThreatAsync({
      severity: secVerdict.severity === "none" ? "medium" : secVerdict.severity,
      category: secVerdict.category || "prompt_injection",
      actionTaken: "blocked",
      route: "/api/quiz/generate",
      ip: extractClientIp(request),
      snippet: `${parsed.data.skillSlug} ${parsed.data.activityTitle || ""}`,
      matchedRules: secVerdict.matchedRules,
    });
    return NextResponse.json(
      { error: "Permintaan diblokir oleh AI Shield." },
      { status: 403 }
    );
  }

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const isEnvAdmin = getAdminEmails().includes((user.email || "").toLowerCase());
  const { data: prof } = await supabase
    .from("profiles")
    .select("plan, plan_expires_at, rbac_role")
    .eq("id", user.id)
    .maybeSingle();

  let plan = normalizePlanTier(prof?.plan);
  if (
    plan !== "free" &&
    plan !== "admin" &&
    prof?.plan_expires_at &&
    new Date(prof.plan_expires_at) < new Date()
  ) {
    plan = "free";
  }
  const role = normalizeRbacRole(prof?.rbac_role, plan, isEnvAdmin);
  const maxLevel = getMaxQuizLevelForPlan(plan, role);

  if (parsed.data.difficultyLevel > maxLevel) {
    return NextResponse.json(
      {
        error: `Level ${parsed.data.difficultyLevel} membutuhkan paket ${getRequiredPlanForLevel(parsed.data.difficultyLevel).toUpperCase()}.`,
        locked: true,
        requiredPlan: getRequiredPlanForLevel(parsed.data.difficultyLevel),
      },
      { status: 403 }
    );
  }

  try {
    const generated = await generateCurriculumQuestionsWithAi({
      skillSlug: parsed.data.skillSlug,
      activityTitle: parsed.data.activityTitle,
      category: parsed.data.category,
      educationStage: parsed.data.educationStage as EducationStage,
      difficultyLevel: parsed.data.difficultyLevel,
      count: parsed.data.count,
      locale: parsed.data.locale,
    });

    const nowIso = new Date().toISOString();
    const rowsToInsert = generated.questions.map((q) => ({
      id: q.id,
      skill_slug: q.skillSlug,
      category: q.category,
      education_stage: q.educationStage,
      min_age: q.minAge,
      max_age: q.maxAge,
      difficulty_level: q.difficultyLevel,
      required_plan: q.requiredPlan,
      locale: q.locale,
      question_text: q.questionText,
      options: q.options,
      correct_index: q.correctIndex,
      explanation: q.explanation,
      time_limit_sec: q.timeLimitSec,
      points_base: q.pointsBase,
      curriculum_tag: q.curriculumTag,
      source: "ai",
      is_active: true,
      created_by: user.email || user.id,
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const { error: insertErr } = await db.from("skill_quiz_questions").insert(rowsToInsert);
    if (insertErr) {
      return NextResponse.json(
        { error: `Gagal menyimpan bank soal: ${insertErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      providerUsed: generated.providerUsed,
      modelUsed: generated.modelUsed,
      count: generated.questions.length,
      questions: generated.questions,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "AI gagal menghasilkan soal. Periksa konfigurasi provider di /admin.",
      },
      { status: 500 }
    );
  }
}
