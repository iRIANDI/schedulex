import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateUlid } from "@/lib/ulid";
import { getCurrentLeagueWeek, resolveLeagueTierFromXp } from "@/lib/quiz-bank-engine";

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const SubmitQuizSchema = z.object({
  skillSlug: z.string().trim().min(2).max(100),
  profileId: z.string().max(40).optional(),
  mode: z.enum(["arena_timed", "solo_mastery"]),
  educationStage: z.enum(["tk", "sd_awal", "sd_atas", "smp", "sma", "kuliah", "kerja"]),
  difficultyLevel: z.number().int().min(1).max(10),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(10).max(40),
        selectedIndex: z.number().int().min(-1).max(3),
        responseMs: z.number().int().min(0).max(300_000).default(5000),
      })
    )
    .min(1)
    .max(30),
});

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const parsed = SubmitQuizSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Data jawaban tidak valid." }, { status: 400 });
  }

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const qIds = parsed.data.answers.map((a) => a.questionId);
  const { data: dbQuestions, error: qErr } = await db
    .from("skill_quiz_questions")
    .select("id, correct_index, time_limit_sec, points_base, explanation")
    .in("id", qIds);

  if (qErr || !dbQuestions || dbQuestions.length === 0) {
    return NextResponse.json({ error: "Soal tidak ditemukan." }, { status: 404 });
  }

  const qMap = new Map(dbQuestions.map((q) => [q.id, q]));
  let correctCount = 0;
  let totalScore = 0;
  let currentStreak = 0;
  let maxStreak = 0;
  let totalMs = 0;

  const review: Array<{
    questionId: string;
    correct: boolean;
    correctIndex: number;
    pointsEarned: number;
    explanation: string;
  }> = [];

  for (const ans of parsed.data.answers) {
    const q = qMap.get(ans.questionId);
    if (!q) continue;
    const isCorrect = ans.selectedIndex === q.correct_index;
    const clampedMs = Math.max(600, Math.min(ans.responseMs, q.time_limit_sec * 1000));
    totalMs += clampedMs;

    let earned = 0;
    if (isCorrect) {
      correctCount += 1;
      currentStreak += 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;

      if (parsed.data.mode === "arena_timed") {
        // Kahoot-inspired speed-weighted formula + streak bonus
        const limitMs = Math.max(5000, q.time_limit_sec * 1000);
        const speedRatio = Math.max(0, 1 - clampedMs / limitMs);
        const speedBonus = Math.round(q.points_base * 0.5 * speedRatio);
        const streakBonus = Math.min(currentStreak - 1, 5) * 120;
        earned = Math.round(q.points_base * 0.5) + speedBonus + streakBonus;
      } else {
        // Solo Mastery untimed accuracy formula
        earned = 200 + parsed.data.difficultyLevel * 40;
      }
      totalScore += earned;
    } else {
      currentStreak = 0;
    }

    review.push({
      questionId: q.id,
      correct: isCorrect,
      correctIndex: q.correct_index,
      pointsEarned: earned,
      explanation: q.explanation || "",
    });
  }

  const totalQuestions = review.length;
  const avgResponseMs = totalQuestions > 0 ? Math.round(totalMs / totalQuestions) : 0;
  const accuracyPct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const xpEarned =
    parsed.data.mode === "arena_timed"
      ? Math.max(15, Math.round(totalScore / 18))
      : Math.max(10, correctCount * (20 + parsed.data.difficultyLevel * 5));

  const leagueWeek = getCurrentLeagueWeek();
  let leagueTier = "bronze";
  let weeklyXp = xpEarned;

  if (user) {
    const displayName = String(
      user.user_metadata?.full_name ||
        user.user_metadata?.user_name ||
        user.email?.split("@")[0] ||
        "Learner"
    ).slice(0, 60);
    const avatarUrl = String(user.user_metadata?.avatar_url || "").slice(0, 300);

    // Record ULID attempt
    await db.from("quiz_attempts").insert({
      id: generateUlid(),
      user_id: user.id,
      user_display_name: displayName,
      profile_id: parsed.data.profileId || null,
      skill_slug: parsed.data.skillSlug,
      mode: parsed.data.mode,
      education_stage: parsed.data.educationStage,
      difficulty_level: parsed.data.difficultyLevel,
      total_questions: totalQuestions,
      correct_count: correctCount,
      score: totalScore,
      xp_earned: xpEarned,
      max_streak: maxStreak,
      avg_response_ms: avgResponseMs,
      league_week: leagueWeek,
    });

    // Upsert Weekly Competitive League Standing
    const { data: existingLeague } = await db
      .from("league_standings")
      .select("id, weekly_xp, arena_wins, quizzes_completed, best_streak")
      .eq("league_week", leagueWeek)
      .eq("user_id", user.id)
      .maybeSingle();

    weeklyXp = (existingLeague?.weekly_xp ?? 0) + xpEarned;
    leagueTier = resolveLeagueTierFromXp(weeklyXp);
    const arenaWinInc = parsed.data.mode === "arena_timed" && accuracyPct >= 80 ? 1 : 0;

    await db.from("league_standings").upsert(
      {
        id: existingLeague?.id || generateUlid(),
        league_week: leagueWeek,
        league_tier: leagueTier,
        user_id: user.id,
        display_name: displayName,
        avatar_url: avatarUrl,
        weekly_xp: weeklyXp,
        arena_wins: (existingLeague?.arena_wins ?? 0) + arenaWinInc,
        quizzes_completed: (existingLeague?.quizzes_completed ?? 0) + 1,
        best_streak: Math.max(existingLeague?.best_streak ?? 0, maxStreak),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "league_week,user_id" }
    );
  }

  return NextResponse.json({
    ok: true,
    totalQuestions,
    correctCount,
    accuracyPct,
    score: totalScore,
    xpEarned,
    maxStreak,
    avgResponseMs,
    leagueWeek,
    leagueTier,
    weeklyXp,
    review,
  });
}
