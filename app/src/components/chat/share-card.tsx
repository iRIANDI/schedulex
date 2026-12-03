"use client";

import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import { Award, Flame } from "lucide-react";
import { getSkillProgress } from "@/lib/learning-tracker";
import { getStreakData } from "@/lib/learning-tracker";
import { getTutorByKey } from "@/lib/tutors";

export function ShareCard({
  skillSlug,
  skillTitle,
  tutorKey,
  onClose,
}: {
  skillSlug: string;
  skillTitle: string;
  tutorKey?: string;
  onClose: () => void;
}) {
  const t = useTranslations("share");
  const cardRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const progress = getSkillProgress(skillSlug);
  const streak = getStreakData();
  const tutor = tutorKey ? getTutorByKey(tutorKey) : undefined;
  const kpCount = progress.knowledgePoints.length;
  const mastery = progress.mastery;
  const rounds = progress.totalRounds;

  const handleCopyText = () => {
    const text = [
      `${t("title")}`,
      ``,
      `${t("skill")}: ${skillTitle}`,
      `${t("mastery")}: ${mastery}%`,
      `${t("knowledgePoints")}: ${kpCount}`,
      `${t("rounds")}: ${rounds}`,
      streak.currentStreak > 0 ? `${t("streak")}: ${streak.currentStreak} ${t("days")}` : "",
      tutor ? `${t("tutoredBy")}: ${tutor.emoji} ${tutor.name}` : "",
      ``,
      `${t("cta")}`,
      `https://github.com/24kchengYe/human-skill-tree`,
    ].filter(Boolean).join("\n");

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const masteryColor = mastery >= 80 ? "text-[var(--phase-2-accent)]" : mastery >= 50 ? "text-[var(--phase-1-accent)]" : mastery > 0 ? "text-[var(--phase-0-accent)]" : "text-muted-foreground";
  const masteryTintBg = mastery >= 80 ? "bg-[var(--phase-2-tint)]/35 border-[var(--phase-2-border)]" : mastery >= 50 ? "bg-[var(--phase-1-tint)]/35 border-[var(--phase-1-border)]" : "bg-[var(--phase-0-tint)]/35 border-[var(--phase-0-border)]";

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-sm animate-in zoom-in-95 fade-in duration-200">
        {/* The card */}
        <div
          ref={cardRef}
          className={`rounded-2xl border ${masteryTintBg} bg-card p-6 shadow-2xl`}
        >
          {/* Header */}
          <div className="text-center mb-4">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-xl text-[var(--phase-0-accent)]">
              {tutor?.emoji || <Award className="h-6 w-6" aria-hidden="true" />}
            </div>
            <h3 className="text-lg font-bold text-foreground">{skillTitle}</h3>
            {tutor && (
              <p className="text-xs text-[var(--phase-3-accent)] mt-0.5">{t("tutoredBy")} {tutor.name}</p>
            )}
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div className="text-center rounded-xl bg-background/50 p-3">
              <div className={`text-2xl font-bold font-mono tabular-nums ${masteryColor}`}>{mastery}%</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">{t("mastery")}</div>
            </div>
            <div className="text-center rounded-xl bg-background/50 p-3">
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">{kpCount}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">{t("kps")}</div>
            </div>
            <div className="text-center rounded-xl bg-background/50 p-3">
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">{rounds}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">{t("rounds")}</div>
            </div>
          </div>

          {/* Streak & Level */}
          {(streak.currentStreak > 0 || streak.level > 1) && (
            <div className="flex justify-center gap-4 mb-4 text-sm">
              {streak.currentStreak > 0 && (
                <span className="inline-flex items-center gap-1 text-[var(--phase-3-accent)]">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  {streak.currentStreak} {t("days")}
                </span>
              )}
              {streak.level > 1 && (
                <span className="text-[var(--phase-0-accent)] font-mono">Lv.{streak.level} · {streak.totalXP} XP</span>
              )}
            </div>
          )}

          {/* Top knowledge points */}
          {kpCount > 0 && (
            <div className="mb-4">
              <p className="text-[10px] text-muted-foreground mb-1.5 uppercase tracking-wider">{t("learned")}</p>
              <div className="flex flex-wrap gap-1">
                {progress.knowledgePoints.slice(0, 6).map((kp) => (
                  <span key={kp.id} className="rounded-full bg-background/50 px-2 py-0.5 text-[10px] text-foreground border border-border/50">
                    {kp.content.slice(0, 20)}{kp.content.length > 20 ? "..." : ""}
                  </span>
                ))}
                {kpCount > 6 && (
                  <span className="rounded-full bg-background/50 px-2 py-0.5 text-[10px] text-muted-foreground">+{kpCount - 6}</span>
                )}
              </div>
            </div>
          )}

          {/* Branding */}
          <div className="text-center border-t border-border/30 pt-3">
            <p className="text-[10px] text-muted-foreground">{t("cta")}</p>
            <p className="text-[9px] text-muted-foreground/60 mt-0.5">github.com/24kchengYe/human-skill-tree</p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex gap-2 mt-3">
          <button
            type="button"
            onClick={handleCopyText}
            className="flex-1 cursor-pointer rounded-xl bg-[var(--phase-0-accent)] py-2.5 text-sm font-semibold text-[var(--phase-on-accent)] hover:opacity-90 transition-opacity"
          >
            {copied ? t("copied") : t("copyText")}
          </button>
          <button
            onClick={onClose}
            className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            {t("close")}
          </button>
        </div>
      </div>
    </div>
  );
}
