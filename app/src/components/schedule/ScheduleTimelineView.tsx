"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Car,
  Check,
  Clock,
  GripVertical,
  Lock,
  Plus,
  Sparkles,
  Sunrise,
  Wand2,
  Zap,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type {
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
  computeDayTimelineLayout,
  computeTimelineHourRange,
  formatShortDayDate,
  getEffectiveTravelBeforeMin,
  minutesFromTimelineOffset,
  resolveTimelineCardTier,
  TIMELINE_DENSITY_PRESETS,
  type TimelineDensity,
} from "@/lib/schedule-timeline";

function formatDurationBadge(durationMin: number, isId: boolean): string {
  const h = Math.floor(durationMin / 60);
  const m = durationMin % 60;
  if (h > 0 && m > 0) return isId ? `${h}j ${m}m` : `${h}h ${m}m`;
  if (h > 0) return isId ? `${h}j` : `${h}h`;
  return `${m}m`;
}

interface ScheduleTimelineViewProps {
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
  nowMinOfDay: number;
  sabbathWindow: SunsetWindow;
  conflictsMap: Map<string, SabbathConflict>;
  travelConflictsMap?: Map<string, TravelBufferConflict>;
  sameDayOverlapCount?: number;
  spotlightCat: ScheduleCategory | null;
  onAutoSequenceOverlaps?: () => Promise<number>;
  onOpenBlockDrawer: (
    block: ScheduleBlock | null,
    tab: "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit",
    dayIdx?: number
  ) => void;
  onOpenTimePopover: (block: ScheduleBlock) => void;
  onToggleDoneToday: (block: ScheduleBlock, cardEl?: HTMLElement | null) => Promise<void>;
  onDropBlockAt: (blockId: string, targetDayIdx: number, targetStartMin?: number) => void;
  onRequireLogin: () => void;
}

export function ScheduleTimelineView({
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
  nowMinOfDay,
  sabbathWindow,
  conflictsMap,
  travelConflictsMap,
  sameDayOverlapCount = 0,
  spotlightCat,
  onAutoSequenceOverlaps,
  onOpenBlockDrawer,
  onOpenTimePopover,
  onToggleDoneToday,
  onDropBlockAt,
  onRequireLogin,
}: ScheduleTimelineViewProps) {
  const t = useTranslations("schedule");
  const isId = locale === "id";

  const [density, setDensity] = useState<TimelineDensity>("comfortable");
  const [sequencing, setSequencing] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("hst:timeline-density");
      if (saved === "compact" || saved === "comfortable" || saved === "spacious") {
        setDensity(saved);
      }
    } catch {
      /* storage blocked */
    }
  }, []);

  const handleSetDensity = (next: TimelineDensity) => {
    setDensity(next);
    try {
      window.localStorage.setItem("hst:timeline-density", next);
    } catch {
      /* storage blocked */
    }
  };

  const pxPerMin = TIMELINE_DENSITY_PRESETS[density];
  const minBlockHeightPx = density === "compact" ? 36 : density === "spacious" ? 48 : 42;
  const tzShort = formatTimezoneShort(profile.tzOffsetHours, profile.timezone);

  const [dragBlockId, setDragBlockId] = useState<string | null>(null);
  const [dropPreview, setDropPreview] = useState<{ dayIdx: number; startMin: number } | null>(
    null
  );

  const { startHour, endHour } = useMemo(
    () => computeTimelineHourRange(visibleBlocks),
    [visibleBlocks]
  );

  const hours = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h <= endHour; h++) arr.push(h);
    return arr;
  }, [startHour, endHour]);

  const totalHeightPx = Math.round((endHour - startHour) * 60 * pxPerMin);
  const startWindowMin = startHour * 60;
  const endWindowMin = endHour * 60;
  const showNowLine = nowMinOfDay >= startWindowMin && nowMinOfDay <= endWindowMin;
  const nowLineTopPx = Math.round((nowMinOfDay - startWindowMin) * pxPerMin);

  const dayLayouts = useMemo(() => {
    return days.map((_, dayIdx) => {
      const dayItems = visibleBlocks.filter((b) => b.dayOfWeek === dayIdx);
      return computeDayTimelineLayout(dayItems, {
        startHour,
        endHour,
        pxPerMin,
        minBlockHeightPx,
      });
    });
  }, [days, visibleBlocks, startHour, endHour, pxPerMin, minBlockHeightPx]);

  const effectiveDrag = canEdit && dragModeEnabled;

  const getSabbathZonePx = (dayIdx: number): { top: number; height: number } | null => {
    if (!profile.sabbathEnabled) return null;
    if (dayIdx === profile.sabbathStartDow) {
      const fromMin = Math.max(startWindowMin, sabbathWindow.fridaySunsetMin);
      if (fromMin >= endWindowMin) return null;
      return {
        top: Math.round((fromMin - startWindowMin) * pxPerMin),
        height: Math.round((endWindowMin - fromMin) * pxPerMin),
      };
    }
    if (dayIdx === profile.sabbathEndDow) {
      const toMin = Math.min(endWindowMin, sabbathWindow.saturdaySunsetMin);
      if (toMin <= startWindowMin) return null;
      return {
        top: 0,
        height: Math.round((toMin - startWindowMin) * pxPerMin),
      };
    }
    return null;
  };

  return (
    <section
      aria-label={isId ? "Jadwal Tampilan Garis Waktu Jam" : "Hourly Timeline Schedule View"}
      className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]"
    >
      {/* Timeline Info, Auto-Sequence & Zoom Density Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/35 px-3.5 py-2 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Clock className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" aria-hidden="true" />
            {isId
              ? `Garis Waktu Proporsional (${String(startHour).padStart(2, "0")}:00–${String(endHour).padStart(2, "0")}:00)`
              : `Proportional Hourly Timeline (${String(startHour).padStart(2, "0")}:00–${String(endHour).padStart(2, "0")}:00)`}
          </span>
          {canEdit &&
            (sameDayOverlapCount > 0 || (travelConflictsMap?.size ?? 0) > 0) &&
            onAutoSequenceOverlaps && (() => {
              const travelCount = travelConflictsMap?.size ?? 0;
              const labelId =
                sameDayOverlapCount > 0 && travelCount > 0
                  ? `Urutkan & Beri Jeda (${sameDayOverlapCount + travelCount})`
                  : travelCount > 0
                    ? `Beri Jeda Berangkat (${travelCount} mepet)`
                    : `Urutkan Otomatis (${sameDayOverlapCount} bentrok)`;
              const labelEn =
                sameDayOverlapCount > 0 && travelCount > 0
                  ? `Fix Overlaps & Travel (${sameDayOverlapCount + travelCount})`
                  : travelCount > 0
                    ? `Space Travel Gaps (${travelCount} tight)`
                    : `Auto-Sequence (${sameDayOverlapCount} overlaps)`;
              return (
                <button
                  type="button"
                  disabled={sequencing}
                  data-auto-sequence-btn
                  onClick={async () => {
                    setSequencing(true);
                    try {
                      await onAutoSequenceOverlaps();
                    } finally {
                      setSequencing(false);
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--phase-3-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Wand2 className="h-3 w-3" aria-hidden="true" />
                  {isId ? labelId : labelEn}
                </button>
              );
            })()}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={isId ? "Kepadatan tinggi jam timeline" : "Timeline vertical zoom"}
            className="inline-flex items-center rounded-[7px] border border-border bg-background/80 p-0.5"
          >
            {(
              [
                { id: "compact", labelId: "Ringkas", labelEn: "Compact" },
                { id: "comfortable", labelId: "Nyaman", labelEn: "Comfort" },
                { id: "spacious", labelId: "Lega", labelEn: "Spacious" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={density === opt.id}
                onClick={() => handleSetDensity(opt.id)}
                className={`cursor-pointer rounded-[5px] px-2 py-0.5 text-[10.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                  density === opt.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {isId ? opt.labelId : opt.labelEn}
              </button>
            ))}
          </div>
          <span className="hidden xl:inline">
            {effectiveDrag
              ? isId
                ? "Mode Geser AKTIF (snap 15m)"
                : "Drag Mode ON (15m snap)"
              : isId
                ? "Klik jam untuk ubah waktu di tempat"
                : "Click time badge to edit hours"}
          </span>
        </div>
      </div>

      {/* Responsive Scroll Wrapper */}
      <div className="overflow-x-auto">
        <div className="min-w-0 lg:min-w-[960px]">
          {/* Sticky Day Header Row */}
          <div className="grid grid-cols-[54px_minmax(0,1fr)] border-b border-border bg-[var(--node-surface)] lg:grid-cols-[58px_repeat(7,minmax(0,1fr))]">
            <div className="flex items-center justify-center border-r border-border/70 px-1 py-2.5 font-mono text-[10px] font-semibold text-muted-foreground">
              {tzShort}
            </div>
            {days.map((dayName, dayIdx) => {
              const count = dayLayouts[dayIdx]?.length ?? 0;
              const isToday = dayIdx === todayDowIdx;
              const isSabbathDay = profile.sabbathEnabled && dayIdx === profile.sabbathEndDow;
              const isVisibleOnMobile = mobileDay === dayIdx;
              const shortDate = weekDates[dayIdx]
                ? formatShortDayDate(weekDates[dayIdx], locale)
                : "";

              return (
                <div
                  key={dayName}
                  data-timeline-header-day={dayIdx}
                  data-today={isToday ? "true" : undefined}
                  aria-current={isToday ? "date" : undefined}
                  className={`${
                    isVisibleOnMobile ? "flex" : "hidden lg:flex"
                  } flex-col gap-1 border-r border-border/60 px-2.5 py-2 last:border-r-0 ${
                    isToday
                      ? "border-b-2 border-b-[var(--today-col-border)] bg-[var(--today-col-header-bg)]"
                      : isSabbathDay
                        ? "bg-[var(--cat-sabbath-bg)]/50"
                        : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`truncate text-xs font-bold ${
                          isToday ? "text-[var(--today-col-accent)]" : "text-foreground"
                        }`}
                      >
                        {dayName}
                      </span>
                      <span
                        className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          isToday
                            ? "border border-[var(--today-col-border-soft)] bg-[var(--node-surface)]/85 text-[var(--today-col-accent)]"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {count}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {isToday && (
                        <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-[4px] bg-[var(--today-col-badge-bg)] px-1.5 py-0.5 text-[9.5px] font-bold tracking-tight text-[var(--today-col-badge-fg)]">
                          {isId ? "Hari Ini" : "Today"}
                        </span>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onOpenBlockDrawer(null, "edit", dayIdx)}
                          aria-label={`${t("addActivityBtn")} ${dayName}`}
                          title={`${t("addActivityBtn")} ${dayName}`}
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] border border-border bg-background text-muted-foreground transition-colors hover:border-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`font-mono text-[10px] font-semibold tabular-nums ${
                        isToday ? "text-[var(--today-col-accent)]" : "text-muted-foreground"
                      }`}
                    >
                      {shortDate}
                    </span>
                    <div className="flex items-center gap-1">
                      {dayIdx === profile.sabbathStartDow && profile.sabbathEnabled && (
                        <span
                          title={`${t("sabbathTag")} ${minutesToHHMM(sabbathWindow.fridaySunsetMin)}`}
                          className="inline-flex items-center gap-0.5 rounded-[4px] border border-[var(--cat-finance_biz-border)] bg-[var(--cat-finance_biz-bg)] px-1 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--cat-finance_biz-accent)]"
                        >
                          <Sunrise className="h-2.5 w-2.5" aria-hidden="true" />
                          {minutesToHHMM(sabbathWindow.fridaySunsetMin)}
                        </span>
                      )}
                      {isSabbathDay && (
                        <span
                          title={`${t("sabbathTag")} ${minutesToHHMM(sabbathWindow.saturdaySunsetMin)}`}
                          className="inline-flex items-center gap-0.5 rounded-[4px] border border-[var(--cat-sabbath-border)] bg-[var(--cat-sabbath-bg)] px-1 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--cat-sabbath-accent)]"
                        >
                          <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                          {minutesToHHMM(sabbathWindow.saturdaySunsetMin)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Timeline Grid Body */}
          <div
            className="relative grid grid-cols-[54px_minmax(0,1fr)] lg:grid-cols-[58px_repeat(7,minmax(0,1fr))]"
            style={{ height: totalHeightPx }}
          >
            {/* Left Hourly Time Ruler */}
            <div className="relative border-r border-border/70 bg-secondary/20 select-none">
              {hours.map((h) => {
                const topPx = Math.round((h - startHour) * 60 * pxPerMin);
                if (h === endHour) return null;
                return (
                  <div
                    key={h}
                    className="pointer-events-none absolute inset-x-0 flex items-start justify-end pr-2"
                    style={{ transform: `translate3d(0, ${topPx}px, 0)` }}
                  >
                    <span className="-mt-1.5 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
                      {String(h).padStart(2, "0")}:00
                    </span>
                  </div>
                );
              })}
              {showNowLine && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-1 z-20 rounded-[4px] bg-[var(--today-col-badge-bg)] px-1 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums text-[var(--today-col-badge-fg)] shadow-xs"
                  style={{ transform: `translate3d(0, ${Math.max(0, nowLineTopPx - 8)}px, 0)` }}
                >
                  {minutesToHHMM(nowMinOfDay)}
                </div>
              )}
            </div>

            {/* 7 Day Columns */}
            {days.map((dayName, dayIdx) => {
              const positioned = dayLayouts[dayIdx] ?? [];
              const isToday = dayIdx === todayDowIdx;
              const isSabbathDay = profile.sabbathEnabled && dayIdx === profile.sabbathEndDow;
              const isVisibleOnMobile = mobileDay === dayIdx;
              const sabbathZone = getSabbathZonePx(dayIdx);
              const isDropDay = dropPreview?.dayIdx === dayIdx;

              return (
                <div
                  key={dayName}
                  data-timeline-day={dayIdx}
                  data-today={isToday ? "true" : undefined}
                  aria-current={isToday ? "date" : undefined}
                  onDragOver={(e) => {
                    if (!effectiveDrag || !dragBlockId) return;
                    e.preventDefault();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const dragged = visibleBlocks.find((x) => x.id === dragBlockId);
                    const dur = dragged ? Math.max(15, dragged.endMin - dragged.startMin) : 30;
                    const snappedMin = minutesFromTimelineOffset(
                      e.clientY - rect.top,
                      startHour,
                      pxPerMin,
                      15,
                      dur
                    );
                    if (
                      !dropPreview ||
                      dropPreview.dayIdx !== dayIdx ||
                      dropPreview.startMin !== snappedMin
                    ) {
                      setDropPreview({ dayIdx, startMin: snappedMin });
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      if (dropPreview?.dayIdx === dayIdx) setDropPreview(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!effectiveDrag || !dragBlockId) {
                      setDropPreview(null);
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const dragged = visibleBlocks.find((x) => x.id === dragBlockId);
                    const dur = dragged ? Math.max(15, dragged.endMin - dragged.startMin) : 30;
                    const snappedMin = minutesFromTimelineOffset(
                      e.clientY - rect.top,
                      startHour,
                      pxPerMin,
                      15,
                      dur
                    );
                    onDropBlockAt(dragBlockId, dayIdx, snappedMin);
                    setDragBlockId(null);
                    setDropPreview(null);
                  }}
                  className={`${
                    isVisibleOnMobile ? "block" : "hidden lg:block"
                  } relative border-r border-border/60 last:border-r-0 ${
                    isDropDay
                      ? "bg-[var(--phase-0-tint)]/35"
                      : isToday
                        ? "border-x-[var(--today-col-border-soft)] bg-[var(--today-col-bg)]"
                        : isSabbathDay
                          ? "bg-[var(--cat-sabbath-bg)]/20"
                          : ""
                  }`}
                >
                  {/* Hour & 30-Min Guide Lines */}
                  {hours.map((h) => {
                    if (h === endHour) return null;
                    const hourTopPx = Math.round((h - startHour) * 60 * pxPerMin);
                    const halfTopPx = Math.round(((h - startHour) * 60 + 30) * pxPerMin);
                    return (
                      <div key={h} aria-hidden="true" className="pointer-events-none">
                        <div
                          className="absolute inset-x-0 border-t border-border/60"
                          style={{ transform: `translate3d(0, ${hourTopPx}px, 0)` }}
                        />
                        <div
                          className="absolute inset-x-0 border-t border-dashed border-border/30"
                          style={{ transform: `translate3d(0, ${halfTopPx}px, 0)` }}
                        />
                      </div>
                    );
                  })}

                  {/* Sabbath Protected Sunset Zone */}
                  {sabbathZone && sabbathZone.height > 0 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 border-y border-[var(--cat-sabbath-border)] bg-[var(--cat-sabbath-bg)]/45"
                      style={{
                        transform: `translate3d(0, ${sabbathZone.top}px, 0)`,
                        height: sabbathZone.height,
                      }}
                    />
                  )}

                  {/* Drop Slot Preview Indicator (when Drag Mode ON) */}
                  {isDropDay && dropPreview && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 z-30 flex items-center justify-between rounded-[6px] border-2 border-dashed border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/80 px-2 py-1 font-mono text-[10px] font-bold text-[var(--phase-0-accent)]"
                      style={{
                        transform: `translate3d(0, ${Math.round(
                          (dropPreview.startMin - startWindowMin) * pxPerMin
                        )}px, 0)`,
                        height: 30,
                      }}
                    >
                      <span>{minutesToHHMM(dropPreview.startMin)}</span>
                      <span>{dayName.slice(0, 3)}</span>
                    </div>
                  )}

                  {/* Live Current-Time Line on Today's Column */}
                  {isToday && showNowLine && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                      style={{ transform: `translate3d(0, ${nowLineTopPx}px, 0)` }}
                    >
                      <div className="h-[2px] flex-1 bg-[var(--today-col-border)]" />
                    </div>
                  )}

                  {/* Precompute which blocks have enough open vertical space above for an external Travel Buffer Strip */}
                  {(() => {
                    const externalStripIds = new Set<string>();
                    const externalStrips: Array<{
                      block: ScheduleBlock;
                      stripTop: number;
                      stripHeight: number;
                      travelBefore: number;
                      travelStartMin: number;
                    }> = [];

                    for (const { block: b, topPx, laneCount } of positioned) {
                      if (laneCount > 1) continue;
                      const travelBefore = getEffectiveTravelBeforeMin(b);
                      if (travelBefore <= 0) continue;
                      if (travelConflictsMap?.get(b.id)) continue;

                      const rawStripHeight = Math.round(travelBefore * pxPerMin) - 2;
                      const stripHeight = Math.max(18, rawStripHeight);
                      const stripTop = topPx - stripHeight - 2;
                      if (stripTop < 2) continue;

                      const collidesAnyCard = positioned.some(
                        (other) =>
                          other.block.id !== b.id &&
                          other.topPx < stripTop + stripHeight + 1 &&
                          other.topPx + Math.max(36, other.heightPx - 2) > stripTop - 1
                      );
                      if (collidesAnyCard) continue;

                      externalStripIds.add(b.id);
                      externalStrips.push({
                        block: b,
                        stripTop,
                        stripHeight,
                        travelBefore,
                        travelStartMin: Math.max(0, b.startMin - travelBefore),
                      });
                    }

                    return (
                      <>
                        {/* Privacy-Safe Travel Buffer Strips (only rendered in clear open vertical space above off-site blocks — zero card collision!) */}
                        {externalStrips.map(
                          ({ block: b, stripTop, stripHeight, travelBefore, travelStartMin }) => {
                            const travelRange = `${minutesToHHMM(travelStartMin)}–${minutesToHHMM(b.startMin)}`;
                            return (
                              <button
                                key={`travel-${b.id}`}
                                type="button"
                                data-travel-buffer-strip
                                data-travel-tight="false"
                                onClick={() => onOpenBlockDrawer(b, "edit")}
                                title={
                                  isId
                                    ? `Jeda berangkat ${travelBefore} menit (${travelRange}) · Patuh UU PDP (tanpa alamat/GPS)`
                                    : `${travelBefore}m departure travel buffer (${travelRange}) · Privacy-safe (no address/GPS)`
                                }
                                style={{
                                  top: stripTop,
                                  height: stripHeight,
                                  left: "4px",
                                  width: "calc(100% - 8px)",
                                }}
                                className="absolute z-[5] flex cursor-pointer items-center justify-between gap-1 overflow-hidden rounded-[6px] border border-dashed border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2 text-[9.5px] font-semibold text-[var(--phase-1-accent)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring"
                              >
                                <span className="inline-flex min-w-0 items-center gap-1 truncate">
                                  <Car className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                  <span className="truncate">
                                    {isId ? `Berangkat ${travelBefore}m` : `${travelBefore}m travel`}
                                  </span>
                                </span>
                                <span className="hidden shrink-0 font-mono text-[9.5px] font-semibold tabular-nums text-[var(--phase-1-accent)] xl:inline">
                                  {minutesToHHMM(travelStartMin)}
                                </span>
                              </button>
                            );
                          }
                        )}

                        {/* Positioned Activity Blocks (4-Tier Mathematically Clip-Free Dynamic Anatomy) */}
                        {positioned.map(({ block: b, topPx, heightPx, laneIndex, laneCount }) => {
                          const meta = CATEGORY_THEME[b.category] ?? CATEGORY_THEME.learning_meta;
                          const CatIcon = meta.icon;
                          const conflict = conflictsMap.get(b.id);
                          const travelConflict = travelConflictsMap?.get(b.id);
                          const travelBefore = getEffectiveTravelBeforeMin(b);
                          const hasExternalTravelStrip = externalStripIds.has(b.id);
                          const doneToday = b.completedDates?.includes(todayIso);
                          const dimmedBySpotlight = Boolean(spotlightCat && spotlightCat !== b.category);
                          const displayTitle = localizeScheduleBlockTitle(
                            b.objectTitle,
                            locale,
                            b.i18nTitles,
                            profile.gradeLabel,
                            activeAge
                          );
                          const durationMin = Math.max(15, b.endMin - b.startMin);
                          const cardHeight = Math.max(36, heightPx - 2);
                          const cardTier = resolveTimelineCardTier(cardHeight);
                          const isNarrowLane = laneCount > 1;
                          const canDragThis = effectiveDrag && !b.isLocked;
                          const widthPct = 100 / laneCount;
                          const leftPct = laneIndex * widthPct;
                          const timeRangeText = `${minutesToHHMM(b.startMin)}–${minutesToHHMM(b.endMin)}`;
                          const durationLabel = formatDurationBadge(durationMin, isId);
                          const fullTooltip = `${displayTitle} (${timeRangeText}, ${durationLabel}${
                            travelBefore > 0
                              ? isId
                                ? `, jeda berangkat ${travelBefore}m`
                                : `, ${travelBefore}m travel`
                              : ""
                          })`;
                          const timeButtonTitle = canEdit
                            ? isId
                              ? "Klik untuk ubah jam (1 hari / seragam)"
                              : "Click to adjust time (single day / sync all)"
                            : t("guestReadOnlyBadge");

                          const showCategoryRow =
                            !isNarrowLane && (cardTier === "tall" || cardHeight >= 106);
                          const showTravelPillInsideCard =
                            !isNarrowLane &&
                            cardTier === "tall" &&
                            cardHeight >= 150 &&
                            (Boolean(travelConflict) || (travelBefore > 0 && !hasExternalTravelStrip));
                          const showNotesPreview =
                            !isNarrowLane &&
                            cardTier === "tall" &&
                            cardHeight >= 245 &&
                            Boolean(b.notes?.trim());
                          const showTallFooter = !isNarrowLane && cardTier === "tall" && cardHeight >= 180;
                    const showQuizAction =
                      !isNarrowLane &&
                      b.category !== "rest" &&
                      (cardTier === "standard" ||
                        cardTier === "tall" ||
                        (cardTier === "snug" && cardHeight >= 60));

                    const titleSizeClass =
                      cardTier === "snug"
                        ? "truncate text-[11px] leading-[1.25]"
                        : cardTier === "standard"
                          ? "line-clamp-2 text-[12px] leading-[1.25]"
                          : cardHeight >= 220
                            ? "line-clamp-2 text-[13.5px] leading-[1.25] tracking-[-0.01em]"
                            : "line-clamp-2 text-[12.5px] leading-[1.25] tracking-[-0.01em]";

                    return (
                      <div
                        key={b.id}
                        data-timeline-card
                        data-card-tier={cardTier}
                        data-lane-count={laneCount}
                        title={fullTooltip}
                        draggable={canDragThis}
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
                          setDropPreview(null);
                        }}
                        onClick={() => onOpenBlockDrawer(b, "syllabus")}
                        style={{
                          ...getCategoryCssVars(b.category),
                          top: topPx,
                          height: cardHeight,
                          left: `calc(${leftPct}% + 3px)`,
                          width: `calc(${widthPct}% - 6px)`,
                        }}
                        className={`schedule-block-card group absolute z-10 flex overflow-hidden rounded-[8px] border shadow-xs hover:z-30 focus-within:z-30 ${
                          canDragThis ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                        } ${conflict || travelConflict ? "ring-2 ring-[var(--phase-3-accent)]" : ""} ${
                          doneToday ? "opacity-65" : ""
                        } ${dimmedBySpotlight ? "opacity-30" : ""}`}
                      >
                        {cardTier === "compact" ? (
                          /* Tier 1 — Compact (< 52px, e.g. 15–35m): Single centered row, title-first */
                          <div
                            data-timeline-card-inner
                            className="flex h-full min-w-0 flex-1 items-center gap-1.5 overflow-hidden px-2"
                          >
                            {canDragThis && (
                              <GripVertical
                                className="h-3 w-3 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            )}
                            <p
                              data-timeline-card-title
                              className={`min-w-0 flex-1 truncate text-[11px] font-bold leading-none text-foreground ${
                                doneToday ? "line-through" : ""
                              }`}
                            >
                              {displayTitle}
                            </p>
                            {!isNarrowLane && (
                              <button
                                type="button"
                                data-timeline-time-btn
                                title={timeButtonTitle}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!canEdit) {
                                    onRequireLogin();
                                    return;
                                  }
                                  onOpenTimePopover(b);
                                }}
                                className="shrink-0 cursor-pointer rounded-[4px] bg-background/85 px-1 py-0.5 font-mono text-[9.5px] font-semibold leading-none tabular-nums text-foreground transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-ring"
                              >
                                {minutesToHHMM(b.startMin)}
                              </button>
                            )}
                            {conflict && (
                              <AlertTriangle
                                className="h-3 w-3 shrink-0 text-[var(--phase-3-accent)]"
                                aria-label={t("nearSabbath")}
                              />
                            )}
                            {canEdit ? (
                              <button
                                type="button"
                                aria-label={`${t("markDone")}: ${displayTitle}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onToggleDoneToday(
                                    b,
                                    e.currentTarget.closest(".schedule-block-card") as HTMLElement | null
                                  );
                                }}
                                className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                                  doneToday
                                    ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]"
                                    : "border-border bg-background/85 text-muted-foreground hover:border-foreground hover:text-foreground"
                                }`}
                              >
                                <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                              </button>
                            ) : (
                              <Lock className="h-2.5 w-2.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            )}
                          </div>
                        ) : (
                          /* Tier 2 (snug 52–77px), Tier 3 (standard 78–135px), Tier 4 (tall >= 136px) */
                          <div
                            data-timeline-card-inner
                            className={`flex h-full min-w-0 flex-1 flex-col overflow-hidden ${
                              cardTier === "snug"
                                ? "justify-center gap-0.5 px-2 py-1"
                                : cardTier === "standard"
                                  ? "justify-start gap-1 px-2 py-1.5"
                                  : "justify-start gap-1.5 px-2.5 py-2"
                            }`}
                          >
                            {/* Row 1: Time Range Chip + Compact Action Controls (duration moved out so time never truncates) */}
                            <div className="flex shrink-0 items-center justify-between gap-1">
                              <div className="flex min-w-0 items-center gap-1">
                                {canDragThis && (
                                  <GripVertical
                                    className="h-3 w-3 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                )}
                                <button
                                  type="button"
                                  data-timeline-time-btn
                                  title={timeButtonTitle}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!canEdit) {
                                      onRequireLogin();
                                      return;
                                    }
                                    onOpenTimePopover(b);
                                  }}
                                  className="min-w-0 cursor-pointer truncate rounded-[4px] bg-background/85 px-1 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums text-foreground transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                  {isNarrowLane ? minutesToHHMM(b.startMin) : timeRangeText}
                                </button>
                              </div>

                              <div className="flex shrink-0 items-center gap-0.5">
                                {conflict && (
                                  <AlertTriangle
                                    className="mr-0.5 h-3 w-3 text-[var(--phase-3-accent)]"
                                    aria-label={t("nearSabbath")}
                                  />
                                )}
                                {showQuizAction && (
                                  <button
                                    type="button"
                                    aria-label={`Quiz: ${displayTitle}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenBlockDrawer(b, "quiz");
                                    }}
                                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-ring"
                                  >
                                    <Zap className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                )}
                                {canEdit ? (
                                  <button
                                    type="button"
                                    aria-label={`${t("markDone")}: ${displayTitle}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void onToggleDoneToday(
                                        b,
                                        e.currentTarget.closest(".schedule-block-card") as HTMLElement | null
                                      );
                                    }}
                                    className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] border transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                                      doneToday
                                        ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]"
                                        : "border-border bg-background/85 text-muted-foreground hover:border-foreground hover:text-foreground"
                                    }`}
                                  >
                                    <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                                  </button>
                                ) : (
                                  <Lock className="h-2.5 w-2.5 text-muted-foreground" aria-hidden="true" />
                                )}
                              </div>
                            </div>

                            {/* Row 2: Top-Anchored Primary Title (scaled & clamped dynamically by height tier) */}
                            <p
                              data-timeline-card-title
                              className={`shrink-0 font-bold text-foreground ${titleSizeClass} ${
                                doneToday ? "line-through" : ""
                              }`}
                            >
                              {displayTitle}
                            </p>

                            {/* Row 3: Category Badge (+ inline duration when no bottom footer is shown) */}
                            {showCategoryRow && (
                              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                <span
                                  className="inline-flex max-w-full items-center gap-1 truncate rounded-[5px] px-1.5 py-0.5 text-[9.5px] font-bold leading-none"
                                  style={{
                                    backgroundColor: meta.accentVar,
                                    color: "var(--phase-on-accent)",
                                  }}
                                >
                                  <CatIcon className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{t(`cat_${b.category}`)}</span>
                                </span>
                                {!showTallFooter && (
                                  <span className="shrink-0 font-mono text-[9.5px] font-semibold leading-none tabular-nums text-muted-foreground">
                                    {durationLabel}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Row 3b: Quiet Travel-Buffer Pill inside Tall Cards (especially when tight/0m gap!) */}
                            {showTravelPillInsideCard && (
                              <div className="flex shrink-0 items-center">
                                {travelConflict ? (
                                  <span
                                    data-travel-tight-pill
                                    className="inline-flex max-w-full items-center gap-1 truncate rounded-[5px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-1.5 py-0.5 text-[9.5px] font-bold leading-none text-[var(--phase-3-accent)]"
                                  >
                                    <Car className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">
                                      {isId
                                        ? `Jeda ${travelConflict.requiredGapMin}m mepet`
                                        : `${travelConflict.requiredGapMin}m travel tight`}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="inline-flex max-w-full items-center gap-1 truncate rounded-[5px] border border-border/70 bg-background/75 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-muted-foreground">
                                    <Car className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">
                                      {isId
                                        ? `Berangkat ${travelBefore}m`
                                        : `${travelBefore}m travel`}
                                    </span>
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Row 4: Quiet Contextual Note Preview for Extra-Tall Anchor Blocks */}
                            {showNotesPreview && (
                              <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                                {b.notes}
                              </p>
                            )}

                            {/* Bottom Metadata Anchor Footer for Tall Multi-Hour Blocks (>= 180px) */}
                            {showTallFooter && (
                              <div
                                data-timeline-card-footer
                                className="mt-auto flex shrink-0 items-center justify-between gap-1 border-t border-border/45 pt-1.5 font-mono text-[10px] font-medium leading-none tabular-nums text-muted-foreground"
                              >
                                <span className="truncate">
                                  {isId ? "Selesai" : "Ends"} {minutesToHHMM(b.endMin)}
                                </span>
                                <span className="shrink-0 font-semibold">{durationLabel}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                        );
                        })}
                      </>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
