import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getCurrentLeagueWeek, LEAGUE_DIVISIONS } from "@/lib/quiz-bank-engine";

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

  const leagueWeek = request.nextUrl.searchParams.get("week") || getCurrentLeagueWeek();
  const tierFilter = request.nextUrl.searchParams.get("tier") || "all";
  const skillSlug = (request.nextUrl.searchParams.get("skillSlug") || "").trim();

  let userId: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  } catch {
    // Public read allowed
  }

  let leagueQuery = db
    .from("league_standings")
    .select("*")
    .eq("league_week", leagueWeek)
    .order("weekly_xp", { ascending: false })
    .order("id", { ascending: true })
    .limit(50);

  if (tierFilter !== "all" && LEAGUE_DIVISIONS.some((d) => d.id === tierFilter)) {
    leagueQuery = leagueQuery.eq("league_tier", tierFilter);
  }

  const [standingsRes, myRes, skillScoresRes] = await Promise.all([
    leagueQuery,
    userId
      ? db
          .from("league_standings")
          .select("*")
          .eq("league_week", leagueWeek)
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    skillSlug
      ? db
          .from("quiz_attempts")
          .select("id, user_display_name, mode, difficulty_level, score, correct_count, total_questions, max_streak, created_at")
          .eq("skill_slug", skillSlug)
          .order("score", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] }),
  ]);

  return NextResponse.json({
    ok: true,
    leagueWeek,
    divisions: LEAGUE_DIVISIONS,
    standings: standingsRes.data ?? [],
    myStanding: myRes.data ?? null,
    skillScoreboard: skillScoresRes.data ?? [],
  });
}
