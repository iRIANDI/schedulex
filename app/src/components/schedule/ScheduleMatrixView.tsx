"use client";

import type { RefObject } from "react";
import { useState } from "react";
import {
  AlertTriangle,
  Car,
  Check,
  Clock,
  GripVertical,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Sunrise,
  Zap,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type {
  ActivitySyllabusProgress,
  LearnerProfile,
  SabbathConflict,
  ScheduleBlock,
  ScheduleCategory,
  SunsetWindow,
  TravelBufferConflict,
} from "@/types/schedule";
import { formatTimezoneShort, minutesToHHMM } from "@/lib/sunset-sabbath";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import { localizeScheduleBlockTitle } from "@/lib/schedule-i18n";
import {
  estimateDefaultModuleCount,
  formatShortDayDate,
  getEffectiveTravelBeforeMin,
} from "@/lib/schedule-timeline";
import { ActionButton } from "@/components/ui/action-button";

interface ScheduleMatrixViewProps {
  boardRef: RefObject<HTMLDivElement | null>;
  days: string[];
  visibleBlocks: ScheduleBlock[];
  profile: LearnerProfile;
  activeAge: number;
  locale: string;
  canEdit: boolean;
  dragModeEnabled: boolean;
  mobileDay: number;
  todayDowIdx: number;
  todayIso: string;
  weekDates: Date[];
  sabbathWindow: SunsetWindow;
  conflictsMap: Map<string, SabbathConflict>;
  travelConflictsMap?: Map<string, TravelBufferConflict>;
  syllabusMap: Record<string, ActivitySyllabusProgress>;
  spotlightCat: ScheduleCategory | null;
  onOpenBlockDrawer: (
    block: ScheduleBlock | null,
    tab: "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit",
    dayIdx?: number
  ) => void;
  onOpenTimePopover: (block: ScheduleBlock) => void;
  onNudgeBlockTime: (block: ScheduleBlock, deltaMin: number) => Promise<void>;
  onToggleDoneToday: (block: ScheduleBlock, cardEl?: HTMLElement | null) => Promise<void>;
  onDropBlockAt: (blockId: string, targetDayIdx: number) => void;
  onRequireLogin: () => void;
}

export function ScheduleMatrixView({
  boardRef,
  days,
  visibleBlocks,
  profile,
  activeAge,
  locale,
  canEdit,
  dragModeEnabled,
  mobileDay,
  todayDowIdx,
  todayIso,
  weekDates,
  sabbathWindow,
  conflictsMap,
  travelConflictsMap,
  syllabusMap,
  spotlightCat,
  onOpenBlockDrawer,
  onOpenTimePopover,
  onNudgeBlockTime,
  onToggleDoneToday,
  onDropBlockAt,
  onRequireLogin,
}: ScheduleMatrixViewProps) {
  const t = useTranslations("schedule");
  const isId = locale === "id";
  const [dragBlockId, setDragBlockId] = useState<string | null>(null);
  const [dragOverDay, setDragOverDay] = useState<number | null>(null);

  const effectiveDrag = canEdit && dragModeEnabled;
  const tzShort = formatTimezoneShort(profile.tzOffsetHours, profile.timezone);

  return (
    <section ref={boardRef} className="grid grid-cols-1 gap-3 lg:grid-cols-7">
      {days.map((dayName, dayIdx) => {
        const dayItems = visibleBlocks
          .filter((b) => b.dayOfWeek === dayIdx)
          .sort((a, b) => a.startMin - b.startMin);
        const isToday = dayIdx === todayDowIdx;
        const isSabbathDay = profile.sabbathEnabled && dayIdx === profile.sabbathEndDow;
        const isDragTarget = effectiveDrag && dragOverDay === dayIdx;
        const shortDate = weekDates[dayIdx] ? formatShortDayDate(weekDates[dayIdx], locale) : "";
        const activeNonRestCount = dayItems.filter((b) => b.category !== "rest").length;
        const doneTodayCount = isToday
          ? dayItems.filter((b) => b.category !== "rest" && b.completedDates?.includes(todayIso))
              .length
          : 0;

        return (
          <div
            key={dayName}
            data-day-col
            data-day-index={dayIdx}
            data-today={isToday ? "true" : undefined}
            data-drag-target={isDragTarget ? "true" : undefined}
            aria-current={isToday ? "date" : undefined}
            onDragOver={(e) => {
              if (effectiveDrag) {
                e.preventDefault();
                if (dragOverDay !== dayIdx) setDragOverDay(dayIdx);
              }
            }}
            onDragLeave={() => {
              if (dragOverDay === dayIdx) setDragOverDay(null);
            }}
            onDrop={() => {
              setDragOverDay(null);
              if (!effectiveDrag || !dragBlockId) return;
              onDropBlockAt(dragBlockId, dayIdx);
              setDragBlockId(null);
            }}
            className={`schedule-day-cell group/col ${
              mobileDay === dayIdx ? "flex" : "hidden lg:flex"
            } min-h-[340px] flex-col space-y-2.5 rounded-[12px] border p-3 ${
              isDragTarget
                ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] ring-2 ring-[var(--phase-0-accent)]/40"
                : isToday
                  ? "border-[var(--today-col-border)] bg-[var(--today-col-bg)]"
                  : isSabbathDay
                    ? "border-[var(--cat-sabbath-border)] bg-[var(--cat-sabbath-bg)]/50"
                    : "border-[var(--node-border)] bg-[var(--node-surface)]/80"
            }`}
          >
            <div
              className={
                isToday
                  ? "-mx-3 -mt-3 mb-0.5 rounded-t-[11px] border-b border-[var(--today-col-border-soft)] bg-[var(--today-col-header-bg)] px-3 pt-2.5 pb-2"
                  : "border-b border-border/80 pb-2 transition-colors group-hover/col:border-[var(--phase-0-border)]"
              }
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2
                    className={`truncate text-sm font-bold transition-colors ${
                      isToday
                        ? "text-[var(--today-col-accent)]"
                        : "text-foreground group-hover/col:text-[var(--phase-0-accent)]"
                    }`}
                  >
                    {dayName}
                  </h2>
                  {!isToday && (
                    <span className="rounded-[4px] bg-secondary px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
                      {dayItems.length}
                    </span>
                  )}
                </div>
                {isToday ? (
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-[4px] bg-[var(--today-col-badge-bg)] px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-[var(--today-col-badge-fg)]">
                    {isId ? "Hari Ini" : "Today"}
                  </span>
                ) : (
                  <>
                    {dayIdx === profile.sabbathStartDow && profile.sabbathEnabled && (
                      <span
                        title={`Sunset ${profile.cityName}: ${minutesToHHMM(sabbathWindow.fridaySunsetMin)} ${tzShort}`}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[var(--cat-finance_biz-border)] bg-[var(--cat-finance_biz-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cat-finance_biz-accent)]"
                      >
                        <Sunrise className="h-2.5 w-2.5" aria-hidden="true" />
                        {minutesToHHMM(sabbathWindow.fridaySunsetMin)}
                      </span>
                    )}
                    {isSabbathDay && (
                      <span
                        title={`${t("sabbathTag")} (${profile.cityName}) ${minutesToHHMM(sabbathWindow.saturdaySunsetMin)} ${tzShort}`}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[var(--cat-sabbath-border)] bg-[var(--cat-sabbath-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cat-sabbath-accent)]"
                      >
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        {minutesToHHMM(sabbathWindow.saturdaySunsetMin)}
                      </span>
                    )}
                  </>
                )}
              </div>

              {(shortDate ||
                isToday ||
                (profile.sabbathEnabled &&
                  (dayIdx === profile.sabbathStartDow || isSabbathDay))) && (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                  <span
                    className={`font-mono text-[10.5px] font-semibold tabular-nums ${
                      isToday ? "text-[var(--today-col-accent)]" : "text-muted-foreground"
                    }`}
                  >
                    {shortDate}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {isToday && (
                      <span className="rounded-[4px] border border-[var(--today-col-border-soft)] bg-[var(--node-surface)]/85 px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums text-[var(--today-col-accent)]">
                        {dayItems.length}
                      </span>
                    )}
                    {isToday && activeNonRestCount > 0 && (
                      <span className="font-mono text-[10px] font-semibold tabular-nums text-[var(--today-col-accent)] lg:hidden">
                        {doneTodayCount}/{activeNonRestCount} {isId ? "selesai" : "done"}
                      </span>
                    )}
                    {isToday && dayIdx === profile.sabbathStartDow && profile.sabbathEnabled && (
                      <span
                        title={`Sunset ${profile.cityName}: ${minutesToHHMM(sabbathWindow.fridaySunsetMin)} ${tzShort}`}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[var(--cat-finance_biz-border)] bg-[var(--cat-finance_biz-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cat-finance_biz-accent)]"
                      >
                        <Sunrise className="h-2.5 w-2.5" aria-hidden="true" />
                        {minutesToHHMM(sabbathWindow.fridaySunsetMin)}
                      </span>
                    )}
                    {isToday && isSabbathDay && (
                      <span
                        title={`${t("sabbathTag")} (${profile.cityName}) ${minutesToHHMM(sabbathWindow.saturdaySunsetMin)} ${tzShort}`}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[var(--cat-sabbath-border)] bg-[var(--cat-sabbath-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cat-sabbath-accent)]"
                      >
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        {minutesToHHMM(sabbathWindow.saturdaySunsetMin)}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div
              data-day-cards-grid
              className="grid flex-1 grid-cols-1 content-start gap-2 md:grid-cols-2 lg:grid-cols-1"
            >
              {dayItems.map((b) => {
                const meta = CATEGORY_THEME[b.category] ?? CATEGORY_THEME.learning_meta;
                const CatIcon = meta.icon;
                const conflict = conflictsMap.get(b.id);
                const travelConflict = travelConflictsMap?.get(b.id);
                const travelBefore = getEffectiveTravelBeforeMin(b);
                const doneToday = b.completedDates?.includes(todayIso);
                const dimmedBySpotlight = Boolean(spotlightCat && spotlightCat !== b.category);
                const displayTitle = localizeScheduleBlockTitle(
                  b.objectTitle,
                  locale,
                  b.i18nTitles,
                  profile.gradeLabel,
                  activeAge
                );
                const syl = syllabusMap[b.id];
                const totalMods =
                  estimateDefaultModuleCount(b.category, Boolean(b.skillSlug)) +
                  (syl?.customModules?.length ?? 0);
                const doneMods = syl?.checkedModuleIds?.length ?? 0;
                const modPct = totalMods > 0 ? Math.round((doneMods / totalMods) * 100) : 0;
                const canDragThis = effectiveDrag && !b.isLocked;

                return (
                  <div
                    key={b.id}
                    draggable={canDragThis}
                    style={getCategoryCssVars(b.category)}
                    onDragStart={(e) => {
                      if (!canDragThis) {
                        e.preventDefault();
                        return;
                      }
                      setDragBlockId(b.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDragBlockId(null);
                      setDragOverDay(null);
                    }}
                    onClick={() => onOpenBlockDrawer(b, "syllabus")}
                    className={`schedule-block-card group relative flex overflow-hidden rounded-[10px] border ${
                      canDragThis ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                    } ${conflict || travelConflict ? "ring-2 ring-[var(--phase-3-accent)]" : ""} ${
                      doneToday ? "opacity-65" : ""
                    } ${dimmedBySpotlight ? "opacity-35" : ""}`}
                  >
                    <div
                      aria-hidden="true"
                      className="w-[4.5px] shrink-0"
                      style={{ backgroundColor: meta.accentVar }}
                    />

                    <div className="min-w-0 flex-1 space-y-1.5 p-2.5">
                      {/* Single-Line Zero-Wrap Time Pill (Opens Edit-in-Place Popover) + Done Toggle */}
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1">
                          {canDragThis && (
                            <GripVertical
                              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                          )}
                          <button
                            type="button"
                            title={
                              canEdit
                                ? isId
                                  ? "Klik untuk atur jam (1 hari / seragam lintas hari)"
                                  : "Click to adjust time (single day / sync all days)"
                                : t("guestReadOnlyBadge")
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!canEdit) {
                                onRequireLogin();
                                return;
                              }
                              onOpenTimePopover(b);
                            }}
                            className="inline-flex min-h-6 cursor-pointer items-center whitespace-nowrap rounded-[5px] bg-background/80 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tracking-tight text-foreground tabular-nums transition-colors hover:bg-background hover:text-[var(--phase-0-accent)] focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            {minutesToHHMM(b.startMin)}–{minutesToHHMM(b.endMin)}
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          {b.category !== "rest" && (
                            <button
                              type="button"
                              title={isId ? "Main Kuis & Arena Skill Ini" : "Play Quiz & Arena"}
                              aria-label={`Quiz: ${displayTitle}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenBlockDrawer(b, "quiz");
                              }}
                              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)] transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <Zap className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          {canEdit ? (
                            <ActionButton
                              title={t("markDone")}
                              aria-label={`${t("markDone")}: ${displayTitle}`}
                              spinnerClassName="h-3 w-3"
                              lockMs={200}
                              onClick={(e) => {
                                e.stopPropagation();
                                const card = (e.currentTarget as HTMLElement).closest(
                                  ".schedule-block-card"
                                ) as HTMLElement | null;
                                return onToggleDoneToday(b, card);
                              }}
                              icon={<Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />}
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                                doneToday
                                  ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]"
                                  : "border-border/80 bg-background/85 text-muted-foreground hover:border-foreground hover:text-foreground"
                              }`}
                            />
                          ) : (
                            <span
                              title={t("guestReadOnlyBadge")}
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border border-border/70 bg-background/75 text-muted-foreground"
                            >
                              <Lock className="h-3 w-3" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bold Domain Badge + Title */}
                      <div className="space-y-1">
                        <span
                          className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold leading-none"
                          style={{
                            backgroundColor: meta.accentVar,
                            color: "var(--phase-on-accent)",
                          }}
                        >
                          <CatIcon className="h-2.5 w-2.5" aria-hidden="true" />
                          <span className="truncate">{t(`cat_${b.category}`)}</span>
                        </span>
                        <p
                          className={`text-xs font-bold leading-snug text-foreground ${
                            doneToday ? "line-through" : ""
                          }`}
                        >
                          {displayTitle}
                        </p>
                      </div>

                      {b.category !== "rest" && (
                        <div className="space-y-1 pt-0.5">
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <ListChecks className="h-2.5 w-2.5" aria-hidden="true" />
                              {doneMods}/{totalMods} {t("modulesUnit")}
                            </span>
                            <span className="font-mono tabular-nums">{modPct}%</span>
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full bg-border">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${modPct}%`,
                                backgroundColor: meta.accentVar,
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {travelConflict ? (
                        <p className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--phase-3-accent)]">
                          <Car className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>
                            {isId
                              ? `Jeda berangkat ${travelConflict.requiredGapMin}m mepet (${travelConflict.actualGapMin}m)`
                              : `${travelConflict.requiredGapMin}m travel tight (${travelConflict.actualGapMin}m gap)`}
                          </span>
                        </p>
                      ) : travelBefore > 0 ? (
                        <p className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
                          <Car className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>
                            {isId
                              ? `Di luar · Berangkat ${travelBefore}m`
                              : `Off-site · ${travelBefore}m travel`}
                          </span>
                        </p>
                      ) : null}

                      {conflict && (
                        <p className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--phase-3-accent)]">
                          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />{" "}
                          {t("nearSabbath")}
                        </p>
                      )}

                      {/* Clean Zero-Wrap 1-Click Time Shift, Inline Time Modal & Edit Action Row */}
                      {canEdit && (
                        <div className="flex items-center justify-between gap-1 border-t border-border/60 pt-1.5 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                          <div className="flex items-center gap-1">
                            <ActionButton
                              title={t("shiftEarlier")}
                              spinnerClassName="h-2.5 w-2.5"
                              lockMs={200}
                              onClick={(e) => {
                                e.stopPropagation();
                                return onNudgeBlockTime(b, -15);
                              }}
                              className="inline-flex items-center gap-0.5 rounded-[4px] border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-secondary-foreground transition-colors hover:bg-accent"
                            >
                              -15m
                            </ActionButton>
                            <ActionButton
                              title={t("shiftLater")}
                              spinnerClassName="h-2.5 w-2.5"
                              lockMs={200}
                              onClick={(e) => {
                                e.stopPropagation();
                                return onNudgeBlockTime(b, 15);
                              }}
                              className="inline-flex items-center gap-0.5 rounded-[4px] border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-secondary-foreground transition-colors hover:bg-accent"
                            >
                              +15m
                            </ActionButton>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              title={isId ? "Atur jam (1 hari / seragam)" : "Adjust time (1 day / sync)"}
                              aria-label={`${isId ? "Atur jam" : "Adjust time"}: ${displayTitle}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTimePopover(b);
                              }}
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <Clock className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <ActionButton
                              title={t("editActivity")}
                              aria-label={`${t("editActivity")}: ${displayTitle}`}
                              lockMs={140}
                              spinnerClassName="h-3 w-3"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenBlockDrawer(b, "edit");
                              }}
                              icon={<Pencil className="h-3 w-3" aria-hidden="true" />}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {canEdit ? (
              <ActionButton
                lockMs={140}
                onClick={() => onOpenBlockDrawer(null, "edit", dayIdx)}
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex w-full items-center justify-center gap-1 rounded-[8px] border border-dashed border-border py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
              >
                {dayName}
              </ActionButton>
            ) : (
              <ActionButton
                lockMs={140}
                onClick={onRequireLogin}
                icon={<Lock className="h-3 w-3" aria-hidden="true" />}
                className="inline-flex w-full items-center justify-center gap-1 rounded-[8px] border border-dashed border-border/70 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-[var(--phase-0-accent)] hover:text-[var(--phase-0-accent)]"
              >
                {t("guestLoginShort")}
              </ActionButton>
            )}
          </div>
        );
      })}
    </section>
  );
}
