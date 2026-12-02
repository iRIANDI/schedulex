"use client";

import { useState, useEffect, useRef } from "react";
import { Flame, Snowflake } from "lucide-react";
import { getStreakData, xpToNextLevel, XP_REWARDS, type StreakData } from "@/lib/learning-tracker";
import { useTranslations } from "next-intl";

export function StreakBar({
  refreshKey,
  align = "left",
}: {
  refreshKey?: number;
  align?: "left" | "right";
}) {
  const [data, setData] = useState<StreakData | null>(null);
  const [showPanel, setShowPanel] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const t = useTranslations("streak");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setData(getStreakData());
    });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!showPanel) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setShowPanel(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showPanel]);

  if (!data || (data.totalXP === 0 && data.currentStreak === 0)) return null;

  const { current, needed } = xpToNextLevel(data);
  const pct = Math.min((current / needed) * 100, 100);
  const todayXP = data.weeklyXP?.[new Date().toISOString().slice(0, 10)] || 0;
  const streakBonus = Math.min(data.currentStreak * XP_REWARDS.streakBonus, 50);

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setShowPanel((v) => !v)}
        className="flex cursor-pointer items-center gap-3 rounded-[9px] border border-[var(--node-border)] bg-[var(--node-surface)] px-3 py-1.5 text-xs transition-colors hover:bg-accent"
      >
        <div className="flex items-center gap-1">
          {data.currentStreak > 0 ? (
            <Flame className="h-3.5 w-3.5 text-[var(--phase-4-accent)]" aria-hidden="true" />
          ) : (
            <Snowflake className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          )}
          <span
            className={`font-mono font-bold tabular-nums ${
              data.currentStreak > 0 ? "text-[var(--phase-4-accent)]" : "text-muted-foreground"
            }`}
          >
            {data.currentStreak}
          </span>
        </div>

        <div className="h-4 w-px bg-border" />

        <div className="flex items-center gap-1.5">
          <span className="font-mono font-bold text-[var(--phase-0-accent)]">
            Lv.{data.level}
          </span>
          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${pct}%`, backgroundColor: "var(--phase-0-accent)" }}
            />
          </div>
          <span className="font-mono text-muted-foreground tabular-nums">
            {data.totalXP} XP
          </span>
        </div>
      </button>

      {showPanel && (
        <div
          className={`absolute top-full z-50 mt-2 w-72 rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4 text-xs shadow-lg ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <div className="mb-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-mono text-sm font-bold text-[var(--phase-0-accent)]">
                Lv.{data.level}
              </span>
              <span className="font-mono text-muted-foreground">
                {current} / {needed} XP
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${pct}%`, backgroundColor: "var(--phase-0-accent)" }}
              />
            </div>
            <p className="mt-1 text-muted-foreground">
              {t("nextLevel", { xp: needed - current })}
            </p>
          </div>

          <div className="my-3 h-px bg-border" />

          <div className="mb-3 grid grid-cols-3 gap-2">
            <div className="text-center">
              <div className="font-mono text-lg font-bold text-[var(--phase-4-accent)]">
                {data.currentStreak}
              </div>
              <div className="text-muted-foreground">{t("currentStreak")}</div>
            </div>
            <div className="text-center">
              <div className="font-mono text-lg font-bold text-[var(--phase-3-accent)]">
                {data.longestStreak}
              </div>
              <div className="text-muted-foreground">{t("longestStreak")}</div>
            </div>
            <div className="text-center">
              <div className="font-mono text-lg font-bold text-[var(--phase-2-accent)]">
                +{todayXP}
              </div>
              <div className="text-muted-foreground">{t("todayXP")}</div>
            </div>
          </div>

          <div className="my-3 h-px bg-border" />

          <div>
            <p className="mb-2 font-semibold text-foreground">{t("howToEarn")}</p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("ruleMessage")}</span>
                <span className="font-mono font-bold text-[var(--phase-1-accent)]">
                  +{XP_REWARDS.message}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("ruleKP")}</span>
                <span className="font-mono font-bold text-[var(--phase-2-accent)]">
                  +{XP_REWARDS.knowledgePoint}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("ruleReview")}</span>
                <span className="font-mono font-bold text-[var(--phase-6-accent)]">
                  +{XP_REWARDS.review}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("ruleStreak")}</span>
                <span className="font-mono font-bold text-[var(--phase-4-accent)]">
                  +{streakBonus > 0 ? streakBonus : XP_REWARDS.streakBonus}
                </span>
              </div>
            </div>
            <p className="mt-2 text-[10px] text-muted-foreground">
              {t("streakNote")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
