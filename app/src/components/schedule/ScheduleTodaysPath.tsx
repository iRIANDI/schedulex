"use client";

import { Clock, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import type { LearnerProfile, ScheduleBlock } from "@/types/schedule";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import { minutesToHHMM } from "@/lib/sunset-sabbath";
import { localizeScheduleBlockTitle } from "@/lib/schedule-i18n";
import { ActionButton } from "@/components/ui/action-button";

interface ScheduleTodaysPathProps {
  todaysPath: ScheduleBlock[];
  nextBlock: ScheduleBlock | null;
  nextBlockStatus: string;
  todaysDoneCount: number;
  todaysPct: number;
  profile: LearnerProfile;
  activeAge: number;
  locale: string;
  canEdit: boolean;
  onOpenBlockDrawer: (
    block: ScheduleBlock,
    tab: "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit"
  ) => void;
  onOpenTimePopover: (block: ScheduleBlock) => void;
}

export function ScheduleTodaysPath({
  todaysPath,
  nextBlock,
  nextBlockStatus,
  todaysDoneCount,
  todaysPct,
  profile,
  activeAge,
  locale,
  canEdit,
  onOpenBlockDrawer,
  onOpenTimePopover,
}: ScheduleTodaysPathProps) {
  const tux = useTranslations("ux");
  const isId = locale === "id";

  if (todaysPath.length === 0) return null;

  return (
    <section
      aria-label={tux("nextUp")}
      className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-3.5 sm:p-4"
      style={nextBlock ? getCategoryCssVars(nextBlock.category) : undefined}
    >
      {nextBlock ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border"
              style={{
                color: "var(--card-accent)",
                backgroundColor: "var(--card-bg)",
                borderColor: "var(--card-border)",
              }}
            >
              {(() => {
                const NextIcon = (
                  CATEGORY_THEME[nextBlock.category] ?? CATEGORY_THEME.learning_meta
                ).icon;
                return <NextIcon className="h-5 w-5" aria-hidden="true" />;
              })()}
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">
                {tux("nextUp")}, {nextBlockStatus.toLowerCase()}
              </p>
              <h2 className="truncate text-base font-bold tracking-[-0.01em] text-foreground sm:text-lg">
                {localizeScheduleBlockTitle(
                  nextBlock.objectTitle,
                  locale,
                  nextBlock.i18nTitles,
                  profile.gradeLabel,
                  activeAge
                )}
              </h2>
              <div className="mt-0.5 flex items-center gap-2">
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => onOpenTimePopover(nextBlock)}
                    title={isId ? "Atur jam jadwal ini" : "Adjust time for this activity"}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[5px] bg-secondary/70 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-foreground transition-colors hover:bg-accent hover:text-[var(--phase-0-accent)] focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Clock className="h-3 w-3 opacity-70" aria-hidden="true" />
                    {minutesToHHMM(nextBlock.startMin)}–{minutesToHHMM(nextBlock.endMin)}
                  </button>
                ) : (
                  <p className="font-mono text-xs tabular-nums text-muted-foreground">
                    {minutesToHHMM(nextBlock.startMin)}–{minutesToHHMM(nextBlock.endMin)}
                  </p>
                )}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            <ActionButton
              lockMs={140}
              onClick={() => onOpenBlockDrawer(nextBlock, "syllabus")}
              className="inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              {tux("startFocus")}
            </ActionButton>
            <ActionButton
              lockMs={140}
              onClick={() => onOpenBlockDrawer(nextBlock, "quiz")}
              icon={<Zap className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent active:scale-[0.98]"
            >
              {tux("quickQuiz")}
            </ActionButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">{tux("todayAllDone")}</h2>
            <p className="mt-0.5 max-w-[60ch] text-xs text-muted-foreground">
              {tux("todayAllDoneDesc")}
            </p>
          </div>
          <ActionButton
            lockMs={140}
            onClick={() => onOpenBlockDrawer(todaysPath[todaysPath.length - 1], "quiz")}
            icon={<Zap className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {tux("quickQuiz")}
          </ActionButton>
        </div>
      )}

      <div className="mt-3 space-y-1">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{tux("todayProgress", { done: todaysDoneCount, total: todaysPath.length })}</span>
          <span className="font-mono tabular-nums">{todaysPct}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className="today-path-fill h-full origin-left rounded-full"
            style={{
              transform: `scaleX(${todaysPct / 100})`,
              backgroundColor: nextBlock ? "var(--card-accent)" : "var(--phase-2-accent)",
            }}
          />
        </div>
      </div>
    </section>
  );
}
