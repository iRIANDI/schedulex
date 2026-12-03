"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Zap,
  GraduationCap,
  Trophy,
  Flame,
  Clock,
  Sparkles,
  Lock,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  Loader2,
  Triangle,
  Diamond,
  Circle,
  Square,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { PricingModal } from "@/components/pricing-modal";
import { ActionButton } from "@/components/ui/action-button";
import {
  EDUCATION_STAGES,
  LEAGUE_DIVISIONS,
  inferEducationStageFromAge,
  resolveSkillSlugForScheduleBlock,
  type EducationStage,
} from "@/lib/quiz-bank-engine";
import { getRequiredPlanForLevel } from "@/lib/rbac";
import { animateTactilePop } from "@/lib/motion";
import { notify } from "@/components/ui/toast";
import { useTranslations } from "next-intl";
import type { ScheduleBlock } from "@/types/schedule";

interface QuizQuestionClient {
  id: string;
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  timeLimitSec: number;
  pointsBase: number;
  curriculumTag: string;
}

interface ScoreboardRow {
  id: string;
  user_display_name: string;
  mode: string;
  difficulty_level: number;
  score: number;
  correct_count: number;
  total_questions: number;
  max_streak: number;
}

interface QuizResultSummary {
  totalQuestions: number;
  correctCount: number;
  accuracyPct: number;
  score: number;
  xpEarned: number;
  maxStreak: number;
  avgResponseMs: number;
  leagueWeek: string;
  leagueTier: string;
  weeklyXp: number;
}

const OPTION_STYLES = [
  {
    key: "A",
    Icon: Triangle,
    idle: "border-[var(--phase-1-border)] bg-[var(--phase-1-tint)]/75 text-foreground hover:border-[var(--phase-1-accent)]",
    badge: "bg-[var(--phase-1-accent)] text-[var(--phase-on-accent)]",
  },
  {
    key: "B",
    Icon: Diamond,
    idle: "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/75 text-foreground hover:border-[var(--phase-2-accent)]",
    badge: "bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]",
  },
  {
    key: "C",
    Icon: Circle,
    idle: "border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/75 text-foreground hover:border-[var(--phase-3-accent)]",
    badge: "bg-[var(--phase-3-accent)] text-[var(--phase-on-accent)]",
  },
  {
    key: "D",
    Icon: Square,
    idle: "border-[var(--phase-5-border)] bg-[var(--phase-5-tint)]/75 text-foreground hover:border-[var(--phase-5-accent)]",
    badge: "bg-[var(--phase-5-accent)] text-[var(--phase-on-accent)]",
  },
] as const;

export function SkillQuizArenaPanel({
  block,
  activeAge,
  locale,
  profileId,
}: {
  block: ScheduleBlock;
  activeAge: number;
  locale: string;
  profileId: string;
}) {
  const isId = locale === "id";
  const tt = useTranslations("toast");
  const { user, planInfo } = useAuth();
  const skillSlug = useMemo(
    () => resolveSkillSlugForScheduleBlock(block.skillSlug, block.category, block.objectTitle),
    [block.skillSlug, block.category, block.objectTitle]
  );

  const [mode, setMode] = useState<"arena_timed" | "solo_mastery">("arena_timed");
  const [stage, setStage] = useState<EducationStage>(() => inferEducationStageFromAge(activeAge));
  const [level, setLevel] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedTier, setLockedTier] = useState<"basic" | "pro" | null>(null);
  const [showPaywall, setShowPaywall] = useState(false);
  const [questions, setQuestions] = useState<QuizQuestionClient[]>([]);
  const [scoreboard, setScoreboard] = useState<ScoreboardRow[]>([]);

  // Active gameplay state
  const [playing, setPlaying] = useState(false);
  const [qIdx, setQIdx] = useState(0);
  const [timeLeftMs, setTimeLeftMs] = useState(20000);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [liveScore, setLiveScore] = useState(0);
  const [answersLog, setAnswersLog] = useState<
    Array<{ questionId: string; selectedIndex: number; responseMs: number }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<QuizResultSummary | null>(null);
  const questionStartRef = useRef<number>(0);
  const cardRef = useRef<HTMLDivElement>(null);

  const maxUnlockedLevel = planInfo?.maxQuizLevel ?? 2;

  const loadQuestionsAndBoard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setLockedTier(null);
    try {
      const [qRes, lRes] = await Promise.all([
        fetch(
          `/api/quiz/questions?skillSlug=${encodeURIComponent(skillSlug)}&stage=${stage}&level=${level}&locale=${isId ? "id" : "en"}&mode=${mode}&limit=10`,
          { cache: "no-store" }
        ),
        fetch(`/api/quiz/leagues?skillSlug=${encodeURIComponent(skillSlug)}`, {
          cache: "no-store",
        }),
      ]);

      const qJson = await qRes.json();
      if (qRes.ok && qJson.ok) {
        if (qJson.locked) {
          setLockedTier(qJson.requiredPlan === "pro" ? "pro" : "basic");
          setQuestions([]);
        } else {
          setQuestions(qJson.questions ?? []);
        }
      } else {
        setErrorMsg(qJson.error || "Gagal memuat bank soal.");
      }

      if (lRes.ok) {
        const lJson = await lRes.json();
        setScoreboard(lJson.skillScoreboard ?? []);
      }
    } catch {
      setErrorMsg(isId ? "Gagal terhubung ke server bank soal." : "Failed loading quiz bank.");
    } finally {
      setLoading(false);
    }
  }, [skillSlug, stage, level, isId, mode]);

  useEffect(() => {
    if (!playing) {
      void loadQuestionsAndBoard();
    }
  }, [loadQuestionsAndBoard, playing]);

  const currentQuestion = questions[qIdx] ?? null;

  // Countdown tick in Arena Timed Mode
  useEffect(() => {
    if (!playing || mode !== "arena_timed" || !currentQuestion || selectedOpt !== null) return;
    const interval = setInterval(() => {
      setTimeLeftMs((prev) => {
        if (prev <= 100) {
          clearInterval(interval);
          return 0;
        }
        return prev - 100;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [playing, mode, currentQuestion, selectedOpt]);

  // Auto-mark timeout in Arena mode
  useEffect(() => {
    if (playing && mode === "arena_timed" && timeLeftMs === 0 && selectedOpt === null && currentQuestion) {
      handleSelectOption(-1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeftMs, playing, mode, selectedOpt]);

  const handleGenerateAiQuestions = async () => {
    if (!user) {
      triggerLoginModal();
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    notify.progress(tt("quizGenerating"), { id: "arena-gen", category: block.category });
    try {
      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillSlug,
          activityTitle: block.objectTitle,
          category: block.category,
          educationStage: stage,
          difficultyLevel: level,
          count: 5,
          locale: isId ? "id" : "en",
        }),
      });
      const json = await res.json();
      if (res.status === 403 && json.locked) {
        notify.dismiss("arena-gen");
        setLockedTier(json.requiredPlan === "pro" ? "pro" : "basic");
        setShowPaywall(true);
        return;
      }
      if (!res.ok || !json.ok) {
        const msg = json.error || tt("saveFailed");
        setErrorMsg(msg);
        notify.error(msg, { id: "arena-gen", onRetry: () => handleGenerateAiQuestions() });
        return;
      }
      setQuestions(json.questions ?? []);
      notify.created(tt("quizGenerated", { count: json.questions?.length ?? 0 }), {
        id: "arena-gen",
        description: tt("quizGeneratedDesc"),
        category: block.category,
      });
    } catch {
      setErrorMsg(tt("networkError"));
      notify.error(tt("networkError"), { id: "arena-gen", onRetry: () => handleGenerateAiQuestions() });
    } finally {
      setGenerating(false);
    }
  };

  const startSession = () => {
    if (questions.length === 0) return;
    setPlaying(true);
    setResult(null);
    setQIdx(0);
    setSelectedOpt(null);
    setStreak(0);
    setLiveScore(0);
    setAnswersLog([]);
    setTimeLeftMs((questions[0]?.timeLimitSec ?? 20) * 1000);
    questionStartRef.current = Date.now();
  };

  const handleSelectOption = (idx: number) => {
    if (!currentQuestion || selectedOpt !== null) return;
    const elapsed = Math.max(400, Date.now() - questionStartRef.current);
    setSelectedOpt(idx);

    const isCorrect = idx === currentQuestion.correctIndex;
    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      const limitMs = currentQuestion.timeLimitSec * 1000;
      const pts =
        mode === "arena_timed"
          ? Math.round(currentQuestion.pointsBase * (0.5 + 0.5 * Math.max(0, 1 - elapsed / limitMs))) +
            Math.min(nextStreak - 1, 5) * 120
          : 200 + level * 40;
      setLiveScore((s) => s + pts);
      animateTactilePop(cardRef.current);
    } else {
      setStreak(0);
    }

    setAnswersLog((prev) => [
      ...prev,
      { questionId: currentQuestion.id, selectedIndex: idx, responseMs: elapsed },
    ]);
  };

  const handleNextOrFinish = async () => {
    if (qIdx + 1 < questions.length) {
      const nextIdx = qIdx + 1;
      setQIdx(nextIdx);
      setSelectedOpt(null);
      setTimeLeftMs((questions[nextIdx]?.timeLimitSec ?? 20) * 1000);
      questionStartRef.current = Date.now();
      return;
    }

    // Submit authoritatively to server for XP + Weekly League Standing
    setSubmitting(true);
    try {
      const res = await fetch("/api/quiz/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillSlug,
          profileId,
          mode,
          educationStage: stage,
          difficultyLevel: level,
          answers: answersLog,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setResult(json);
        const div = LEAGUE_DIVISIONS.find((d) => d.id === json.leagueTier) || LEAGUE_DIVISIONS[0];
        notify.reward(tt("quizFinished"), {
          xp: json.xpEarned,
          description: tt("quizFinishedDesc", {
            correct: json.correctCount,
            total: json.totalQuestions,
            division: isId ? div.labelId : div.labelEn,
          }),
          category: block.category,
        });
      } else {
        const msg = json.error || tt("saveFailed");
        setErrorMsg(msg);
        notify.error(msg);
      }
    } catch {
      notify.error(tt("networkError"));
    } finally {
      setSubmitting(false);
      setPlaying(false);
      void loadQuestionsAndBoard();
    }
  };

  // Result Celebration Screen
  if (result) {
    const divMeta =
      LEAGUE_DIVISIONS.find((d) => d.id === result.leagueTier) || LEAGUE_DIVISIONS[0];
    return (
      <div className="space-y-4">
        <div className="rounded-[14px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/35 p-5 text-center">
          <Trophy className="mx-auto h-10 w-10 text-[var(--phase-3-accent)]" />
          <h3 className="mt-2 text-lg font-extrabold text-foreground">
            {result.accuracyPct >= 80
              ? isId
                ? "Luar Biasa! Penguasaan Sangat Kuat!"
                : "Outstanding Mastery!"
              : isId
                ? "Sesi Selesai · Terus Naik Level!"
                : "Session Complete · Keep Climbing!"}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {mode === "arena_timed"
              ? isId
                ? "Skor kecepatan & XP Liga Mingguan Anda sudah tercatat!"
                : "Speed score & Weekly League XP recorded!"
              : isId
                ? "Latihan mandiri tersimpan ke progres skill Anda."
                : "Solo mastery progress saved."}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[10px] border border-border bg-[var(--node-surface)] p-3">
              <p className="text-[10.5px] text-muted-foreground">Skor</p>
              <p className="font-mono text-lg font-extrabold text-foreground tabular-nums">
                {result.score.toLocaleString()}
              </p>
            </div>
            <div className="rounded-[10px] border border-border bg-[var(--node-surface)] p-3">
              <p className="text-[10.5px] text-muted-foreground">Akurasi</p>
              <p className="font-mono text-lg font-extrabold text-[var(--phase-2-accent)] tabular-nums">
                {result.correctCount}/{result.totalQuestions} ({result.accuracyPct}%)
              </p>
            </div>
            <div className="rounded-[10px] border border-border bg-[var(--node-surface)] p-3">
              <p className="text-[10.5px] text-muted-foreground">XP Liga</p>
              <p className="font-mono text-lg font-extrabold text-[var(--phase-0-accent)] tabular-nums">
                +{result.xpEarned} XP
              </p>
            </div>
            <div className="rounded-[10px] border border-border bg-[var(--node-surface)] p-3">
              <p className="text-[10.5px] text-muted-foreground">Divisi Liga</p>
              <p className="text-sm font-bold" style={{ color: divMeta.accentVar }}>
                {isId ? divMeta.labelId : divMeta.labelEn}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <ActionButton
              onClick={startSession}
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-bold text-[var(--phase-on-accent)]"
            >
              {isId ? "Main Lagi" : "Play Again"}
            </ActionButton>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="rounded-[9px] border border-border bg-[var(--node-surface)] px-4 py-2 text-xs font-semibold text-foreground hover:bg-accent"
            >
              {isId ? "Pilih Level / Buat Soal Baru" : "Switch Level / Generate New"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Live Interactive Quiz Gameplay (Kahoot-style Tactile 2x2 Grid)
  if (playing && currentQuestion) {
    const totalLimitMs = currentQuestion.timeLimitSec * 1000;
    const pctTime = Math.max(0, Math.min(100, (timeLeftMs / totalLimitMs) * 100));
    const urgent = mode === "arena_timed" && timeLeftMs <= 5000;

    return (
      <div ref={cardRef} className="space-y-4">
        {/* Top Live HUD */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-secondary/50 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-[6px] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono font-bold text-[var(--phase-0-accent)]">
              {qIdx + 1}/{questions.length}
            </span>
            <span className="font-mono font-bold text-foreground tabular-nums">
              {liveScore.toLocaleString()} pts
            </span>
            {streak >= 2 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--phase-3-tint)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--phase-3-accent)]">
                <Flame className="h-3 w-3" /> {streak}x Streak
              </span>
            )}
          </div>
          {mode === "arena_timed" ? (
            <span
              className={`inline-flex items-center gap-1 font-mono text-sm font-extrabold tabular-nums ${
                urgent ? "text-destructive" : "text-[var(--phase-1-accent)]"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {(timeLeftMs / 1000).toFixed(1)}s
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--phase-2-accent)]">
              <GraduationCap className="h-3.5 w-3.5" />
              {isId ? "Tanpa Batas Waktu · Fokus Paham" : "Untimed Mastery Mode"}
            </span>
          )}
        </div>

        {/* Countdown Progress Bar (Arena Mode) */}
        {mode === "arena_timed" && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full transition-[width] duration-100 ease-linear"
              style={{
                width: `${pctTime}%`,
                backgroundColor: urgent
                  ? "var(--destructive)"
                  : pctTime < 50
                    ? "var(--phase-3-accent)"
                    : "var(--phase-0-accent)",
              }}
            />
          </div>
        )}

        {/* Question Card */}
        <div className="rounded-[12px] border border-[var(--node-border)] bg-background p-4 sm:p-5">
          {currentQuestion.curriculumTag && (
            <span className="inline-block rounded-[5px] border border-border bg-secondary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {currentQuestion.curriculumTag} · Lv.{level}
            </span>
          )}
          <h3 className="mt-2.5 text-base font-bold leading-snug text-foreground sm:text-lg">
            {currentQuestion.questionText}
          </h3>
        </div>

        {/* 2x2 Tactile Geometric Option Grid */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {currentQuestion.options.map((opt, idx) => {
            const style = OPTION_STYLES[idx] || OPTION_STYLES[0];
            const ShapeIcon = style.Icon;
            const revealed = selectedOpt !== null;
            const isCorrectOpt = idx === currentQuestion.correctIndex;
            const isChosen = idx === selectedOpt;

            let stateClass: string = style.idle;
            if (revealed) {
              if (isCorrectOpt) {
                stateClass =
                  "border-2 border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)] text-foreground";
              } else if (isChosen) {
                stateClass =
                  "border-2 border-destructive bg-destructive/15 text-foreground opacity-95";
              } else {
                stateClass = "border border-border bg-secondary/30 text-muted-foreground opacity-55";
              }
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={revealed}
                onClick={() => handleSelectOption(idx)}
                className={`flex min-h-[60px] items-center gap-3 rounded-[11px] border p-3.5 text-left text-xs font-semibold transition-transform duration-150 ease-out active:scale-[0.98] sm:text-sm ${stateClass}`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${style.badge}`}
                >
                  <ShapeIcon className="h-4 w-4 fill-current" aria-hidden="true" />
                </span>
                <span className="flex-1 leading-snug">{opt}</span>
                {revealed && isCorrectOpt && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--phase-2-accent)]" />
                )}
                {revealed && isChosen && !isCorrectOpt && (
                  <XCircle className="h-5 w-5 shrink-0 text-destructive" />
                )}
              </button>
            );
          })}
        </div>

        {/* Instant Explanation & Next Step */}
        {selectedOpt !== null && (
          <div className="space-y-3 rounded-[11px] border border-border bg-secondary/45 p-4">
            <div className="flex items-start gap-2 text-xs">
              {selectedOpt === currentQuestion.correctIndex ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-2-accent)]" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              )}
              <div>
                <p className="font-bold text-foreground">
                  {selectedOpt === currentQuestion.correctIndex
                    ? isId
                      ? "Tepat Sekali!"
                      : "Spot On!"
                    : selectedOpt === -1
                      ? isId
                        ? "Waktu Habis!"
                        : "Time's Up!"
                      : isId
                        ? "Belum Tepat — Pelajari Konsepnya:"
                        : "Not Quite — Here's Why:"}
                </p>
                {currentQuestion.explanation && (
                  <p className="mt-1 leading-relaxed text-muted-foreground">
                    {currentQuestion.explanation}
                  </p>
                )}
              </div>
            </div>
            <ActionButton
              loading={submitting}
              onClick={handleNextOrFinish}
              icon={<ArrowRight className="h-3.5 w-3.5" />}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-[9px] bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground"
            >
              {qIdx + 1 < questions.length
                ? isId
                  ? "Soal Berikutnya"
                  : "Next Question"
                : isId
                  ? "Lihat Skor & Peringkat Liga"
                  : "Finish & View League Score"}
            </ActionButton>
          </div>
        )}
      </div>
    );
  }

  // Lobby & Config Screen
  return (
    <div className="space-y-4">
      {/* Mode Switcher: Arena Countdown vs Solo Mastery */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMode("arena_timed")}
          className={`flex items-start gap-2.5 rounded-[11px] border p-3.5 text-left transition-colors ${
            mode === "arena_timed"
              ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/55"
              : "border-border bg-background hover:bg-accent/50"
          }`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]">
            <Zap className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-foreground">
              {isId ? "1. Arena Kompetisi (Countdown)" : "1. Competitive Arena (Timed)"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {isId
                ? "Berlomba cepat tepat, kombo streak & naik divisi Liga Mingguan!"
                : "Speed-weighted Kahoot-style challenge & Weekly League climb!"}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode("solo_mastery")}
          className={`flex items-start gap-2.5 rounded-[11px] border p-3.5 text-left transition-colors ${
            mode === "solo_mastery"
              ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)]/55"
              : "border-border bg-background hover:bg-accent/50"
          }`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]">
            <GraduationCap className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-foreground">
              {isId ? "2. Upgrade Skill Pribadi (Tanpa Timer)" : "2. Solo Skill Mastery (Untimed)"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {isId
                ? "Belajar tenang per level: Lv 1–2 Gratis, Lv 3–5 Scholar, Lv 6–10 Pro."
                : "Calm mastery by level: Lv 1–2 Free, Lv 3–5 Scholar, Lv 6–10 Pro."}
            </p>
          </div>
        </button>
      </div>

      {/* Stage & Level Selector */}
      <div className="space-y-3 rounded-[11px] border border-border bg-secondary/35 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-foreground" htmlFor="quiz-stage-select">
            {isId ? "Jenjang Kurikulum (TK → Kerja)" : "Curriculum Stage (Pre-K → Career)"}
          </label>
          <select
            id="quiz-stage-select"
            value={stage}
            onChange={(e) => setStage(e.target.value as EducationStage)}
            className="rounded-[7px] border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground"
          >
            {EDUCATION_STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {isId ? s.labelId : s.labelEn}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-foreground">
              {isId ? "Pilih Level Kesulitan (1–10)" : "Difficulty Level (1–10)"}
            </span>
            <span className="text-muted-foreground">
              {isId ? `Terbuka s/d Lv.${maxUnlockedLevel}` : `Unlocked up to Lv.${maxUnlockedLevel}`}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => {
              const req = getRequiredPlanForLevel(lv);
              const isLocked = lv > maxUnlockedLevel && !(mode === "arena_timed" && lv <= 2);
              const active = level === lv;
              return (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevel(lv)}
                  className={`flex flex-col items-center justify-center rounded-[7px] border py-1.5 font-mono text-xs font-bold transition-colors ${
                    active
                      ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]"
                      : isLocked
                        ? "border-border bg-background/60 text-muted-foreground"
                        : "border-border bg-background text-foreground hover:bg-accent"
                  }`}
                  title={`Level ${lv} (${req.toUpperCase()})`}
                >
                  <span>{lv}</span>
                  {isLocked && <Lock className="mt-0.5 h-2.5 w-2.5 opacity-75" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-[9px] border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      {/* Paywall Gate Card if Level > User's Tier */}
      {lockedTier ? (
        <div className="space-y-3 rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/40 p-5 text-center">
          <Lock className="mx-auto h-7 w-7 text-[var(--phase-0-accent)]" />
          <h4 className="text-sm font-bold text-foreground">
            {isId
              ? `Level ${level} Tersedia di Paket ${lockedTier === "pro" ? "Mastery Pro" : "Scholar"}`
              : `Level ${level} Unlocks on ${lockedTier === "pro" ? "Mastery Pro" : "Scholar"}`}
          </h4>
          <p className="text-xs text-muted-foreground">
            {isId
              ? "Level 1–2 selalu gratis! Upgrade via QRIS Neriah Pro untuk membuka materi pendalaman, olimpiade & studi kasus era AI."
              : "Levels 1–2 are always free. Upgrade via Neriah Pro QRIS to unlock advanced curriculum mastery."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setShowPaywall(true)}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-bold text-[var(--phase-on-accent)] hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isId ? "Buka Level via QRIS Neriah Pro" : "Unlock via Neriah Pro QRIS"}
            </button>
            <button
              type="button"
              onClick={() => setLevel(1)}
              className="rounded-[9px] border border-border bg-background px-3.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {isId ? "Kembali ke Level Gratis" : "Back to Free Level"}
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--phase-0-accent)]" />
          <span>{isId ? "Memeriksa bank soal..." : "Checking question bank..."}</span>
        </div>
      ) : questions.length === 0 ? (
        <div className="space-y-3 rounded-[12px] border border-dashed border-[var(--node-border)] bg-background p-5 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-[var(--phase-0-accent)]" />
          <div>
            <p className="text-sm font-bold text-foreground">
              {isId
                ? `Bank Soal Lv.${level} Belum Diisi — Buat Instan dengan AI!`
                : `Level ${level} Bank Empty — Generate On-Demand with AI!`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {isId
                ? `AI akan menyusun 5 soal pilihan ganda kurikulum relevan untuk "${block.objectTitle}" dan langsung menyimpannya ke bank soal.`
                : `AI will craft 5 curriculum-aligned questions for "${block.objectTitle}" and cache them permanently.`}
            </p>
          </div>
          <ActionButton
            loading={generating}
            onClick={handleGenerateAiQuestions}
            icon={<Sparkles className="h-4 w-4" />}
            className="inline-flex items-center gap-2 rounded-[9px] bg-[var(--phase-0-accent)] px-5 py-2.5 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
          >
            {generating
              ? isId
                ? "AI Sedang Merancang Soal..."
                : "AI Generating Questions..."
              : isId
                ? "Buat 5 Soal Otomatis dengan AI"
                : "Generate 5 Questions with AI"}
          </ActionButton>
        </div>
      ) : (
        <div className="space-y-3 rounded-[12px] border border-[var(--node-border)] bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-foreground">
                {questions.length} {isId ? "Soal Siap Dimainkan" : "Questions Ready"} · Lv.{level}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {mode === "arena_timed"
                  ? isId
                    ? "Mode Countdown: semakin cepat & tepat, semakin besar bonus XP Liga!"
                    : "Countdown Mode: faster accurate answers boost Weekly League XP!"
                  : isId
                    ? "Mode Mandiri: baca penjelasan di setiap soal tanpa tekanan waktu."
                    : "Solo Mastery: read full explanations with zero timer stress."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ActionButton
                loading={generating}
                onClick={handleGenerateAiQuestions}
                icon={<Sparkles className="h-3.5 w-3.5" />}
                className="inline-flex items-center gap-1 rounded-[8px] border border-border bg-secondary px-2.5 py-2 text-[11px] font-semibold text-foreground hover:bg-accent"
              >
                {isId ? "+5 Soal AI" : "+5 AI"}
              </ActionButton>
              <ActionButton
                onClick={startSession}
                icon={<Zap className="h-4 w-4" />}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-bold text-[var(--phase-on-accent)] hover:opacity-90"
              >
                {isId ? "Mulai Sekarang" : "Start Now"}
              </ActionButton>
            </div>
          </div>
        </div>
      )}

      {/* Mini Live Scoreboard for this Skill */}
      {scoreboard.length > 0 && (
        <div className="space-y-2 rounded-[11px] border border-border bg-secondary/25 p-3.5">
          <div className="flex items-center justify-between text-xs font-bold text-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="h-3.5 w-3.5 text-[var(--phase-3-accent)]" />
              {isId ? "Papan Skor Top Skill Ini" : "Top Scoreboard for This Skill"}
            </span>
          </div>
          <div className="space-y-1.5">
            {scoreboard.slice(0, 5).map((row, idx) => (
              <div
                key={row.id}
                className="flex items-center justify-between rounded-[7px] border border-border/70 bg-background px-2.5 py-1.5 text-[11px]"
              >
                <span className="truncate font-medium text-foreground">
                  #{idx + 1} {row.user_display_name} · Lv.{row.difficulty_level}
                </span>
                <span className="shrink-0 font-mono font-bold text-[var(--phase-0-accent)] tabular-nums">
                  {row.score.toLocaleString()} pts ({row.correct_count}/{row.total_questions})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showPaywall && (
        <PricingModal
          onClose={() => setShowPaywall(false)}
          highlightTier={lockedTier || "pro"}
          contextReason={
            isId
              ? `Buka Bank Soal Level ${level} untuk "${block.objectTitle}" dengan paket ${lockedTier === "pro" ? "Mastery Pro" : "Scholar"}.`
              : `Unlock Level ${level} Question Bank for "${block.objectTitle}".`
          }
        />
      )}
    </div>
  );
}
