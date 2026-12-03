import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getServiceSupabaseClient as getServiceClient,
  verifyAdminRequest,
} from "@/lib/admin-auth";
import { generateUlid, isValidUlid } from "@/lib/ulid";
import { getRequiredPlanForLevel } from "@/lib/rbac";

const verifyQuizBankAdmin = () =>
  verifyAdminRequest("admin:quiz_bank", "Quiz Bank Admin/Mentor access required");

const CreateQuestionSchema = z.object({
  skillSlug: z.string().trim().min(2).max(100),
  category: z.string().trim().max(40).default("learning_meta"),
  educationStage: z.enum(["tk", "sd_awal", "sd_atas", "smp", "sma", "kuliah", "kerja"]),
  difficultyLevel: z.number().int().min(1).max(10).default(1),
  locale: z.enum(["id", "en"]).default("id"),
  questionText: z.string().trim().min(6).max(600),
  options: z.array(z.string().trim().min(1).max(220)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().max(500).default(""),
  timeLimitSec: z.number().int().min(10).max(90).default(20),
  curriculumTag: z.string().trim().max(60).default(""),
});

export async function GET(request: NextRequest) {
  const auth = await verifyQuizBankAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Service role missing" }, { status: 500 });

  const skillSlug = (request.nextUrl.searchParams.get("skillSlug") || "").trim();
  const stage = (request.nextUrl.searchParams.get("stage") || "").trim();
  const levelParam = request.nextUrl.searchParams.get("level");
  const cursor = request.nextUrl.searchParams.get("cursor");
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") || 25), 1), 100);

  let q = db
    .from("skill_quiz_questions")
    .select("*")
    .eq("is_active", true)
    .order("id", { ascending: false })
    .limit(limit + 1);

  if (skillSlug) q = q.eq("skill_slug", skillSlug);
  if (stage) q = q.eq("education_stage", stage);
  if (levelParam && Number(levelParam) >= 1 && Number(levelParam) <= 10) {
    q = q.eq("difficulty_level", Number(levelParam));
  }
  if (cursor && isValidUlid(cursor)) q = q.lt("id", cursor);

  const [rowsRes, countRes] = await Promise.all([
    q,
    db.from("skill_quiz_questions").select("id", { count: "exact", head: true }).eq("is_active", true),
  ]);

  const rows = rowsRes.data ?? [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  return NextResponse.json({
    ok: true,
    totalCount: countRes.count ?? 0,
    items: page,
    hasMore,
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
  });
}

export async function POST(request: NextRequest) {
  const auth = await verifyQuizBankAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = CreateQuestionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Data soal tidak valid", issues: parsed.error.issues }, { status: 400 });
  }

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Service role missing" }, { status: 500 });

  const d = parsed.data;
  const id = generateUlid();
  const nowIso = new Date().toISOString();

  const { error } = await db.from("skill_quiz_questions").insert({
    id,
    skill_slug: d.skillSlug,
    category: d.category,
    education_stage: d.educationStage,
    difficulty_level: d.difficultyLevel,
    required_plan: getRequiredPlanForLevel(d.difficultyLevel),
    locale: d.locale,
    question_text: d.questionText,
    options: d.options,
    correct_index: d.correctIndex,
    explanation: d.explanation,
    time_limit_sec: d.timeLimitSec,
    points_base: 800 + d.difficultyLevel * 100,
    curriculum_tag: d.curriculumTag || d.educationStage,
    source: "admin",
    is_active: true,
    created_by: auth.user.email || auth.user.id,
    created_at: nowIso,
    updated_at: nowIso,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id });
}

export async function DELETE(request: NextRequest) {
  const auth = await verifyQuizBankAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const id = request.nextUrl.searchParams.get("id") || "";
  if (!isValidUlid(id)) {
    return NextResponse.json({ error: "Invalid ULID" }, { status: 400 });
  }

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Service role missing" }, { status: 500 });

  const { error } = await db
    .from("skill_quiz_questions")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id });
}
