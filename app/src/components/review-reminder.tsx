"use client";

import { useEffect, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Brain } from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  getDueReviews,
  reviewKnowledgePoint,
  earnXP,
  XP_REWARDS,
  type KnowledgePoint,
} from "@/lib/learning-tracker";
import { getSkillIndex } from "@/lib/skills-index";

interface DueItem {
  slug: string;
  skillTitle: string;
  kp: KnowledgePoint;
}

export function ReviewReminder() {
  const t = useTranslations("review");
  const locale = useLocale();
  const [dueItems, setDueItems] = useState<DueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const reviews = getDueReviews();
      if (reviews.length === 0) return;

      const skills = getSkillIndex(locale);
      const items = reviews.map((r) => ({
        slug: r.slug,
        skillTitle: skills.find((s) => s.slug === r.slug)?.title || r.slug,
        kp: r.kp,
      }));
      setDueItems(items);
    });
    return () => {
      active = false;
    };
  }, [locale]);

  if (dismissed || dueItems.length === 0) return null;

  const current = dueItems[currentIndex];
  if (!current) return null;

  const handleReview = (remembered: boolean) => {
    reviewKnowledgePoint(current.slug, current.kp.id, remembered);
    earnXP(XP_REWARDS.review, "review");
    setShowAnswer(false);
    if (currentIndex < dueItems.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      setDismissed(true);
    }
  };

  return (
    <div className="pointer-events-auto mx-auto max-w-md rounded-[11px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] p-4 shadow-md">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 items-center justify-center rounded-[6px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
          >
            <Brain className="h-3.5 w-3.5" />
          </span>
          <h3 className="text-sm font-semibold text-foreground">{t("title")}</h3>
          <span className="rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--phase-0-accent)]">
            {dueItems.length} {t("dueCount")}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          {t("later")}
        </button>
      </div>

      <div className="rounded-[9px] border border-border bg-secondary/40 p-3">
        <p className="mb-1 text-[10px] text-muted-foreground">
          {current.skillTitle} · {currentIndex + 1}/{dueItems.length}
        </p>
        <p className="text-sm font-medium text-foreground">{current.kp.content}</p>

        {!showAnswer ? (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setShowAnswer(true)}
              className="flex-1 rounded-[7px] bg-[var(--phase-0-accent)] py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
            >
              {t("showDetails")}
            </button>
          </div>
        ) : (
          <div className="mt-3">
            <p className="mb-2 text-xs text-muted-foreground">{t("remembered")}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleReview(false)}
                className="flex-1 rounded-[7px] border border-border bg-[var(--node-surface)] py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {t("forgot")}
              </button>
              <button
                type="button"
                onClick={() => handleReview(true)}
                className="flex-1 rounded-[7px] bg-[var(--phase-2-accent)] py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
              >
                {t("gotIt")}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-2 text-center">
        <Link
          href={`/chat/${current.slug}`}
          className="text-[11px] font-medium text-[var(--phase-0-accent)] hover:underline"
        >
          {t("goToSkill")}
        </Link>
      </div>
    </div>
  );
}
