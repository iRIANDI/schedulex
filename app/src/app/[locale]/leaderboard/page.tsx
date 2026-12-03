"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Trophy,
  Medal,
  Award,
  ArrowLeft,
  Flame,
  Zap,
  Shield,
  ArrowUpRight,
  CalendarDays,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { LEAGUE_DIVISIONS, type LeagueTier } from "@/lib/quiz-meta";
import { useStaggerEntrance } from "@/lib/motion";

type LeaderboardEntry = {
  id: string;
  username: string;
  avatar_url: string;
  xp: number;
  level: number;
  current_streak: number;
  longest_streak: number;
};

type LeagueStandingRow = {
  id: string;
  league_week: string;
  league_tier: LeagueTier;
  user_id: string;
  display_name: string;
  avatar_url: string;
  weekly_xp: number;
  arena_wins: number;
  quizzes_completed: number;
  best_streak: number;
};

export default function LeaderboardPage() {
  const locale = useLocale();
  const isId = locale === "id";
  const t = useTranslations("leaderboard");
  const { user } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<"league" | "global">("league");
  const [selectedTier, setSelectedTier] = useState<string>("all");
  const [leagueWeek, setLeagueWeek] = useState("");
  const [standings, setStandings] = useState<LeagueStandingRow[]>([]);
  const [myStanding, setMyStanding] = useState<LeagueStandingRow | null>(null);
  const [globalEntries, setGlobalEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useStaggerEntrance(rootRef, "[data-league-item]", [viewMode, selectedTier], {
    staggerMs: 32,
    duration: 380,
    y: 8,
  });

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      setLoading(true);
      try {
        const leagueRes = await fetch(
          `/api/quiz/leagues?tier=${encodeURIComponent(selectedTier)}`,
          { cache: "no-store" }
        );
        if (leagueRes.ok && active) {
          const json = await leagueRes.json();
          setLeagueWeek(json.leagueWeek || "");
          setStandings(json.standings ?? []);
          setMyStanding(json.myStanding ?? null);
        }

        const supabase = createClient();
        const result = await Promise.race([
          supabase.from("leaderboard").select("*").limit(50),
          new Promise<{ data: null }>((r) => setTimeout(() => r({ data: null }), 4000)),
        ]);
        if (active) {
          setGlobalEntries((result as { data: LeaderboardEntry[] | null }).data ?? []);
        }
      } catch {
        // Ignore offline errors cleanly
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadAll();
    return () => {
      active = false;
    };
  }, [selectedTier]);

  const myDivision =
    LEAGUE_DIVISIONS.find((d) => d.id === myStanding?.league_tier) || LEAGUE_DIVISIONS[0];
  const nextDivision = LEAGUE_DIVISIONS[myDivision.rankIndex + 1] ?? null;
  const pctToNext = nextDivision
    ? Math.min(
        100,
        Math.round(
          (((myStanding?.weekly_xp ?? 0) - myDivision.minWeeklyXp) /
            Math.max(1, nextDivision.minWeeklyXp - myDivision.minWeeklyXp)) *
            100
        )
      )
    : 100;

  return (
    <div ref={rootRef} className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-[-0.025em] text-foreground sm:text-3xl">
            {isId ? "Liga Arena Mingguan & Papan Peringkat" : "Weekly Arena Leagues & Leaderboard"}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            {isId
              ? `Musim ${leagueWeek || "Minggu Ini"} · Jawab Kuis Arena dari jadwal Anda, raih kombo kecepatan, dan promosi dari Perunggu hingga Grandmaster.`
              : `Season ${leagueWeek || "This Week"} · Compete in timed schedule quizzes and climb from Bronze to Grandmaster.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/schedule"
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-3.5 py-2 text-xs font-bold text-[var(--phase-on-accent)] hover:opacity-90"
          >
            <CalendarDays className="h-3.5 w-3.5" />
            {isId ? "Main Kuis dari Jadwal" : "Play Quiz in Schedule"}
          </Link>
          <Link
            href="/tree"
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-[var(--node-surface)] px-3 py-2 text-xs font-medium text-foreground hover:bg-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-muted-foreground" />
            {t("backToTree")}
          </Link>
        </div>
      </div>

      {/* Personal Division Command Card */}
      <div className="rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-[12px] border"
              style={{
                backgroundColor: myDivision.tintVar,
                borderColor: myDivision.borderVar,
                color: myDivision.accentVar,
              }}
            >
              <Shield className="h-6 w-6" />
            </span>
            <div>
              <p className="text-xs text-muted-foreground">
                {isId ? "Divisi Anda Minggu Ini" : "Your Division This Week"}
              </p>
              <p className="text-lg font-extrabold" style={{ color: myDivision.accentVar }}>
                {isId ? `Divisi ${myDivision.labelId}` : `${myDivision.labelEn} Division`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div>
              <p className="text-muted-foreground">XP Mingguan</p>
              <p className="font-mono text-base font-bold text-foreground tabular-nums">
                {(myStanding?.weekly_xp ?? 0).toLocaleString()} XP
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Menang Arena</p>
              <p className="font-mono text-base font-bold text-[var(--phase-2-accent)] tabular-nums">
                {myStanding?.arena_wins ?? 0}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Streak Terbaik</p>
              <p className="font-mono text-base font-bold text-[var(--phase-3-accent)] tabular-nums">
                {myStanding?.best_streak ?? 0}x
              </p>
            </div>
          </div>
        </div>

        {nextDivision && (
          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-muted-foreground">
                {isId
                  ? `Menuju promosi Divisi ${nextDivision.labelId} (${nextDivision.minWeeklyXp.toLocaleString()} XP)`
                  : `Promotion to ${nextDivision.labelEn} (${nextDivision.minWeeklyXp.toLocaleString()} XP)`}
              </span>
              <span className="font-mono font-bold text-foreground">{pctToNext}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${pctToNext}%`, backgroundColor: nextDivision.accentVar }}
              />
            </div>
          </div>
        )}
      </div>

      {/* View Switcher + 8-Division Ribbon */}
      <div className="space-y-3">
        <div className="inline-flex rounded-[10px] border border-border bg-secondary/50 p-1 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("league")}
            className={`inline-flex items-center gap-1.5 rounded-[7px] px-3.5 py-1.5 font-semibold transition-colors ${
              viewMode === "league"
                ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Zap className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" />
            {isId ? "Liga Arena Mingguan (8 Divisi)" : "Weekly Arena Leagues (8 Tiers)"}
          </button>
          <button
            type="button"
            onClick={() => setViewMode("global")}
            className={`inline-flex items-center gap-1.5 rounded-[7px] px-3.5 py-1.5 font-semibold transition-colors ${
              viewMode === "global"
                ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Trophy className="h-3.5 w-3.5 text-[var(--phase-3-accent)]" />
            {isId ? "Peringkat Total XP Global" : "All-Time Global XP"}
          </button>
        </div>

        {viewMode === "league" && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedTier("all")}
              className={`shrink-0 rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedTier === "all"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-[var(--node-surface)] text-muted-foreground hover:text-foreground"
              }`}
            >
              {isId ? "Semua Divisi" : "All Divisions"}
            </button>
            {LEAGUE_DIVISIONS.map((div) => {
              const active = selectedTier === div.id;
              return (
                <button
                  key={div.id}
                  type="button"
                  onClick={() => setSelectedTier(div.id)}
                  className="shrink-0 rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: div.tintVar,
                          borderColor: div.accentVar,
                          color: div.accentVar,
                        }
                      : undefined
                  }
                >
                  {isId ? div.labelId : div.labelEn}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Standings List */}
      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--phase-0-accent)] border-t-transparent" />
        </div>
      ) : viewMode === "league" ? (
        standings.length === 0 ? (
          <div className="space-y-3 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-8 text-center">
            <Trophy className="mx-auto h-9 w-9 text-muted-foreground/60" />
            <p className="text-sm font-bold text-foreground">
              {isId
                ? "Belum ada peserta di divisi minggu ini — jadilah peringkat #1!"
                : "No contenders in this division yet — claim #1 today!"}
            </p>
            <p className="text-xs text-muted-foreground">
              {isId
                ? "Buka salah satu aktivitas di halaman Jadwal Dinamis → klik tab Kuis & Arena → selesaikan 5 soal untuk masuk papan Liga!"
                : "Click any activity in your Schedule → open the Quiz & Arena tab → finish a round to enter the league!"}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {standings.map((row, idx) => {
              const isMe = user?.id === row.user_id;
              const inPromotionZone = idx < 3;
              const divMeta =
                LEAGUE_DIVISIONS.find((d) => d.id === row.league_tier) || LEAGUE_DIVISIONS[0];

              return (
                <div
                  key={row.id}
                  data-league-item
                  className={`flex items-center gap-3 rounded-[11px] border p-3.5 transition-colors ${
                    isMe
                      ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/55"
                      : "border-[var(--node-border)] bg-[var(--node-surface)] hover:bg-accent/40"
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center font-mono text-sm font-bold">
                    {idx === 0 ? (
                      <Trophy className="h-5 w-5 text-[var(--phase-3-accent)]" />
                    ) : idx === 1 ? (
                      <Medal className="h-5 w-5 text-[var(--phase-1-accent)]" />
                    ) : idx === 2 ? (
                      <Award className="h-5 w-5 text-[var(--phase-4-accent)]" />
                    ) : (
                      `#${idx + 1}`
                    )}
                  </div>

                  {row.avatar_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element -- external OAuth avatar URL */
                    <img
                      src={row.avatar_url}
                      alt={row.display_name}
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-sm font-bold text-[var(--phase-0-accent)]">
                      {(row.display_name || "L")[0].toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-foreground">
                        {row.display_name}
                      </span>
                      <span
                        className="rounded-[5px] border px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: divMeta.tintVar,
                          borderColor: divMeta.borderVar,
                          color: divMeta.accentVar,
                        }}
                      >
                        {isId ? divMeta.labelId : divMeta.labelEn}
                      </span>
                      {inPromotionZone && (
                        <span className="inline-flex items-center gap-0.5 rounded-[5px] bg-[var(--phase-2-tint)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--phase-2-accent)]">
                          <ArrowUpRight className="h-3 w-3" />
                          {isId ? "Zona Promosi" : "Promotion"}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      <span>{row.quizzes_completed} kuis</span>
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3 w-3 text-[var(--phase-3-accent)]" />
                        Streak {row.best_streak}x
                      </span>
                      <span>{row.arena_wins} Arena Win</span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-extrabold text-[var(--phase-0-accent)] tabular-nums">
                      {row.weekly_xp.toLocaleString()} XP
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : globalEntries.length === 0 ? (
        <div className="rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] p-8 text-center text-muted-foreground">
          <p className="text-base font-semibold text-foreground">{t("empty")}</p>
          <p className="mt-1 text-sm">{t("emptyHint")}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {globalEntries.map((entry, index) => {
            const isMe = user?.id === entry.id;
            return (
              <div
                key={entry.id}
                data-league-item
                className={`flex items-center gap-3 rounded-[10px] border p-3 transition-colors ${
                  isMe
                    ? "border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]"
                    : "border-[var(--node-border)] bg-[var(--node-surface)] hover:bg-accent/40"
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center font-mono text-sm font-bold text-muted-foreground">
                  #{index + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="truncate font-semibold text-foreground">
                    {entry.username || "Anonymous"}
                  </span>
                  <div className="text-xs text-muted-foreground">
                    Lv.{entry.level} · {t("streak")} {entry.current_streak} {t("days")}
                  </div>
                </div>
                <div className="font-mono text-sm font-bold text-[var(--phase-0-accent)] tabular-nums">
                  {entry.xp.toLocaleString()} XP
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
