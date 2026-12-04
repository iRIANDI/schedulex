"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays, Car, Check } from "lucide-react";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import { minutesToHHMM } from "@/lib/sunset-sabbath";
import { ActionButton } from "@/components/ui/action-button";
import type { GeneratedLandingPlan } from "@/types/landing-studio";

const DAY_NAMES_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const DAY_NAMES_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

interface LandingGeneratedPlanViewProps {
  plan: GeneratedLandingPlan;
  isId: boolean;
  onSaveAndOpenWorkspace: () => void;
}

export function LandingGeneratedPlanView({
  plan,
  isId,
  onSaveAndOpenWorkspace,
}: LandingGeneratedPlanViewProps) {
  const tSchedule = useTranslations("schedule");
  const [resultTab, setResultTab] = useState<"syllabus" | "schedule">("syllabus");
  const dayNames = isId ? DAY_NAMES_ID : DAY_NAMES_EN;

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-start">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-[5px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[var(--phase-2-accent)]">
              {plan.engine === "ai"
                ? `AI (${plan.providerUsed || "Active"})`
                : isId
                  ? "Kurikulum Adaptif Instan"
                  : "Instant Adaptive Engine"}
            </span>
            <span className="rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--phase-1-accent)]">
              {isId
                ? `Umur ${plan.computedAge} thn (${plan.gradeRecommendation})`
                : `Age ${plan.computedAge} (${plan.gradeRecommendation})`}
            </span>
            <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-foreground">
              {(plan.totalWeeklyMinutes / 60).toFixed(1)} {isId ? "jam/minggu" : "hrs/week"}
            </span>
          </div>
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {plan.headline}
          </h2>
          <p className="max-w-[70ch] text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {plan.summary}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ActionButton
            onClick={onSaveAndOpenWorkspace}
            icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[9px] bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {isId ? "Simpan & Buka Ruang Jadwal" : "Save & Open Schedule Workspace"}
          </ActionButton>
        </div>
      </div>

      {/* Result View Switcher: Silabus vs Jadwal */}
      <div className="inline-flex items-center rounded-[8px] border border-border bg-secondary/50 p-0.5">
        <button
          type="button"
          aria-pressed={resultTab === "syllabus"}
          onClick={() => setResultTab("syllabus")}
          className={`cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
            resultTab === "syllabus"
              ? "bg-[var(--node-surface)] text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {isId
            ? `Silabus (${plan.syllabus.length} modul)`
            : `Syllabus (${plan.syllabus.length} modules)`}
        </button>
        <button
          type="button"
          aria-pressed={resultTab === "schedule"}
          onClick={() => setResultTab("schedule")}
          className={`cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
            resultTab === "schedule"
              ? "bg-[var(--node-surface)] text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {isId
            ? `Jadwal Mingguan (${plan.weeklySchedule.length} sesi)`
            : `Weekly Schedule (${plan.weeklySchedule.length} sessions)`}
        </button>
      </div>

      {resultTab === "syllabus" ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {plan.syllabus.map((mod) => (
            <article
              key={mod.id}
              className="flex flex-col justify-between rounded-[11px] border border-border bg-background p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">{mod.title}</h3>
                  <span className="shrink-0 rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--phase-0-accent)]">
                    {mod.levelRange}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  {mod.objective}
                </p>
                {mod.keyTopics.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-xs text-foreground">
                    {mod.keyTopics.map((topic) => (
                      <li key={topic} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]"
                          aria-hidden="true"
                        />
                        <span>{topic}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
                <span className="line-clamp-1">{mod.projectIdea}</span>
                <span className="shrink-0 font-mono font-semibold tabular-nums text-foreground">
                  {mod.weeklyMinutes}m/{isId ? "mg" : "wk"}
                </span>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {plan.weeklySchedule.map((slot, idx) => {
            const catMeta = CATEGORY_THEME[slot.category] ?? CATEGORY_THEME.learning_meta;
            const CatIcon = catMeta.icon;
            return (
              <div
                key={`${slot.dayOfWeek}-${slot.startMin}-${idx}`}
                style={getCategoryCssVars(slot.category)}
                className="schedule-block-card flex flex-col justify-between rounded-[10px] border p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">
                      {dayNames[slot.dayOfWeek] ?? dayNames[0]}
                    </span>
                    <span className="rounded-[4px] bg-background/85 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-foreground">
                      {minutesToHHMM(slot.startMin)}–{minutesToHHMM(slot.endMin)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-bold text-foreground">{slot.title}</p>
                  {slot.notes && (
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      {slot.notes}
                    </p>
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: catMeta.accentVar,
                        color: "var(--phase-on-accent)",
                      }}
                    >
                      <CatIcon className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>{tSchedule(`cat_${slot.category}`)}</span>
                    </span>
                    {typeof slot.travelBeforeMin === "number" && slot.travelBeforeMin > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-[5px] border border-border bg-background/85 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-muted-foreground">
                        <Car className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>
                          {isId
                            ? `Berangkat ${slot.travelBeforeMin}m`
                            : `${slot.travelBeforeMin}m travel`}
                        </span>
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10.5px] font-semibold tabular-nums text-muted-foreground">
                    {slot.endMin - slot.startMin}m
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
