import type { ScheduleBlock, ScheduleCategory } from "@/types/schedule";

export type TimeAdjustmentScope = "single" | "all_similar";

export interface TimelineConfig {
  startHour: number;
  endHour: number;
  pxPerMin: number;
  minBlockHeightPx?: number;
}

export interface TimelinePositionedBlock {
  block: ScheduleBlock;
  topPx: number;
  heightPx: number;
  laneIndex: number;
  laneCount: number;
  clampedStartMin: number;
  clampedEndMin: number;
}

export interface SimilarBlocksSummary {
  /** All matching active blocks across the same preset (including target). */
  allMatching: ScheduleBlock[];
  /** Matching blocks on other days that are unlocked and safe to sync. */
  editableOthers: ScheduleBlock[];
  /** Matching blocks on other days that are locked and will be skipped. */
  lockedOthers: ScheduleBlock[];
  /** Sorted unique day indices (0=Mon .. 6=Sun) affected when choosing `all_similar`. */
  affectedDayIndices: number[];
}

export interface TimeAdjustmentPreview {
  valid: boolean;
  errorCode?: "invalid_range" | "too_short" | "out_of_bounds";
  updatedBlocks: ScheduleBlock[];
  skippedLockedCount: number;
  overlapClashes: Array<{
    dayOfWeek: number;
    targetBlockId: string;
    clashingBlock: ScheduleBlock;
  }>;
}

export const DEFAULT_TIMELINE_START_HOUR = 5;
export const DEFAULT_TIMELINE_END_HOUR = 22;
export const TIMELINE_DENSITY_PRESETS = {
  compact: 1.0,
  comfortable: 1.4,
  spacious: 1.85,
} as const;
export type TimelineDensity = keyof typeof TIMELINE_DENSITY_PRESETS;
export const DEFAULT_TIMELINE_PX_PER_MIN = TIMELINE_DENSITY_PRESETS.comfortable; // 84px/hour — short 30m cards stay crisp & readable

export type TimelineCardTier = "compact" | "snug" | "standard" | "tall";

/**
 * Classifies a rendered Timeline Jam card height (px) into 4 mathematically clip-free
 * typographic tiers so short blocks never vertically slice wrapped titles and tall blocks
 * top-anchor their primary content with scaled hierarchy:
 * - `compact`  (< 52px): single horizontal row (`title` + start time + action)
 * - `snug`     (52–77px): tight centered 2-row (`time` row + 1-line truncated title)
 * - `standard` (78–135px): top-anchored 2-line title (+ category/duration row >= 106px)
 * - `tall`     (>= 136px): top-anchored scaled title + category + optional notes + end-time footer
 */
export function resolveTimelineCardTier(cardHeightPx: number): TimelineCardTier {
  if (cardHeightPx < 52) return "compact";
  if (cardHeightPx < 78) return "snug";
  if (cardHeightPx < 136) return "standard";
  return "tall";
}

/** O(1) default syllabus module count — avoids importing heavy markdown parser into board renders. */
export function estimateDefaultModuleCount(
  category: ScheduleCategory,
  hasSkillSlug: boolean
): number {
  if (hasSkillSlug) return 4;
  return category === "rest" || category === "play" || category === "sabbath" ? 3 : 4;
}

function normalizeMatchTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Finds all active blocks representing the same recurring activity across the week
 * within the same `modePreset`. Matches by `catalogObjectId` first, then normalized `objectTitle`.
 */
export function findSimilarBlocks(
  blocks: ScheduleBlock[],
  target: ScheduleBlock
): SimilarBlocksSummary {
  const targetTitle = normalizeMatchTitle(target.objectTitle);
  const allMatching = blocks
    .filter((b) => {
      if (b.deletedAt || b.modePreset !== target.modePreset) return false;
      if (b.id === target.id) return true;
      if (target.catalogObjectId && b.catalogObjectId) {
        return b.catalogObjectId === target.catalogObjectId;
      }
      return (
        b.category === target.category &&
        normalizeMatchTitle(b.objectTitle) === targetTitle
      );
    })
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMin - b.startMin);

  const others = allMatching.filter((b) => b.id !== target.id);
  const editableOthers = others.filter((b) => !b.isLocked);
  const lockedOthers = others.filter((b) => b.isLocked);

  const daySet = new Set<number>([target.dayOfWeek]);
  for (const b of editableOthers) daySet.add(b.dayOfWeek);
  const affectedDayIndices = Array.from(daySet).sort((a, b) => a - b);

  return {
    allMatching,
    editableOthers,
    lockedOthers,
    affectedDayIndices,
  };
}

/**
 * Pure planner for inline time adjustment:
 * - `"single"`: updates only `target`.
 * - `"all_similar"`: synchronizes `newStartMin`/`newEndMin` across `target` + every matching
 *   unlocked activity on other days of the same preset.
 * Also detects overlap clashes against non-target blocks on each affected day.
 */
export function buildTimeAdjustmentUpdates(
  blocks: ScheduleBlock[],
  target: ScheduleBlock,
  newStartMin: number,
  newEndMin: number,
  scope: TimeAdjustmentScope,
  nowIso: string = new Date().toISOString()
): TimeAdjustmentPreview {
  if (
    !Number.isFinite(newStartMin) ||
    !Number.isFinite(newEndMin) ||
    newStartMin < 0 ||
    newEndMin > 1440
  ) {
    return {
      valid: false,
      errorCode: "out_of_bounds",
      updatedBlocks: [],
      skippedLockedCount: 0,
      overlapClashes: [],
    };
  }
  if (newEndMin <= newStartMin) {
    return {
      valid: false,
      errorCode: "invalid_range",
      updatedBlocks: [],
      skippedLockedCount: 0,
      overlapClashes: [],
    };
  }
  if (newEndMin - newStartMin < 10) {
    return {
      valid: false,
      errorCode: "too_short",
      updatedBlocks: [],
      skippedLockedCount: 0,
      overlapClashes: [],
    };
  }

  const similar = findSimilarBlocks(blocks, target);
  const targetsToUpdate =
    scope === "all_similar" ? [target, ...similar.editableOthers] : [target];
  const updatingIds = new Set(targetsToUpdate.map((b) => b.id));

  const updatedBlocks: ScheduleBlock[] = targetsToUpdate.map((blk) => ({
    ...blk,
    startMin: Math.round(newStartMin),
    endMin: Math.round(newEndMin),
    version: blk.version + 1,
    updatedAt: nowIso,
  }));

  const overlapClashes: TimeAdjustmentPreview["overlapClashes"] = [];
  for (const upd of updatedBlocks) {
    for (const other of blocks) {
      if (
        other.deletedAt ||
        other.modePreset !== upd.modePreset ||
        updatingIds.has(other.id) ||
        other.dayOfWeek !== upd.dayOfWeek
      ) {
        continue;
      }
      if (other.startMin < upd.endMin && other.endMin > upd.startMin) {
        overlapClashes.push({
          dayOfWeek: upd.dayOfWeek,
          targetBlockId: upd.id,
          clashingBlock: other,
        });
      }
    }
  }

  return {
    valid: true,
    updatedBlocks,
    skippedLockedCount: scope === "all_similar" ? similar.lockedOthers.length : 0,
    overlapClashes,
  };
}

/**
 * Computes a clean `[startHour, endHour]` timeline window covering all visible blocks
 * while keeping a comfortable default span of 05:00–22:00.
 */
export function computeTimelineHourRange(blocks: ScheduleBlock[]): {
  startHour: number;
  endHour: number;
} {
  let startHour = DEFAULT_TIMELINE_START_HOUR;
  let endHour = DEFAULT_TIMELINE_END_HOUR;

  for (const b of blocks) {
    if (b.deletedAt) continue;
    const bStartH = Math.floor(b.startMin / 60);
    const bEndH = Math.ceil(b.endMin / 60);
    if (bStartH < startHour) startHour = Math.max(0, bStartH);
    if (bEndH > endHour) endHour = Math.min(24, bEndH);
  }
  return { startHour, endHour };
}

export interface AutoSequenceResult {
  movedBlocks: ScheduleBlock[];
  resolvedBlocks: ScheduleBlock[];
  resolvedDayCount: number;
}

const FIXED_ANCHOR_CATEGORIES = new Set<ScheduleCategory>(["school", "sabbath"]);

const CATEGORY_SEQUENCE_ORDER: Record<ScheduleCategory, number> = {
  school: 0,
  sabbath: 1,
  rest: 2,
  math: 3,
  ai_tech: 4,
  learning_meta: 5,
  finance_biz: 6,
  communication: 7,
  music: 8,
  sports: 9,
  wellness: 10,
  play: 11,
};

function hasIntervalOverlap(
  startMin: number,
  endMin: number,
  occupied: Array<{ start: number; end: number }>
): boolean {
  return occupied.some((iv) => iv.start < endMin && iv.end > startMin);
}

function findNearestOpenSlotSameDay(
  desiredStart: number,
  durationMin: number,
  occupied: Array<{ start: number; end: number }>,
  earliestMin: number,
  latestMin: number,
  gapMin: number
): number | null {
  const safeDur = Math.max(15, durationMin);
  const clampedDesired = Math.max(earliestMin, Math.min(latestMin - safeDur, desiredStart));

  // If desired position has zero conflict, keep it untouched
  if (!hasIntervalOverlap(clampedDesired, clampedDesired + safeDur, occupied)) {
    return clampedDesired;
  }

  // Build candidate start points: exact consecutive edges after/before placed intervals + 5m grid
  const forwardCandidates = new Set<number>();
  const backwardCandidates = new Set<number>();

  for (const iv of occupied) {
    const afterEdge = Math.ceil((iv.end + gapMin) / 5) * 5;
    if (afterEdge >= clampedDesired && afterEdge + safeDur <= latestMin) {
      forwardCandidates.add(afterEdge);
    }
    const beforeEdge = Math.floor((iv.start - gapMin - safeDur) / 5) * 5;
    if (beforeEdge >= earliestMin && beforeEdge <= clampedDesired) {
      backwardCandidates.add(beforeEdge);
    }
  }

  for (let t = Math.ceil(clampedDesired / 5) * 5; t + safeDur <= latestMin; t += 5) {
    forwardCandidates.add(t);
  }
  for (let t = Math.floor(clampedDesired / 5) * 5; t >= earliestMin; t -= 5) {
    backwardCandidates.add(t);
  }

  // 1. Prefer the earliest consecutive slot AFTER the colliding block (e.g. 15:00-15:30 -> 15:30-16:00)
  const sortedForward = Array.from(forwardCandidates).sort((a, b) => a - b);
  for (const cand of sortedForward) {
    if (!hasIntervalOverlap(cand, cand + safeDur, occupied)) {
      return cand;
    }
  }

  // 2. Fallback: nearest conflict-free slot EARLIER on the same day (e.g. before Friday Sabbath sunset)
  const sortedBackward = Array.from(backwardCandidates).sort((a, b) => b - a);
  for (const cand of sortedBackward) {
    if (!hasIntervalOverlap(cand, cand + safeDur, occupied)) {
      return cand;
    }
  }

  return null;
}

/**
 * Counts how many active blocks on the same day currently overlap another block within `modePreset`.
 */
export function countSameDayOverlaps(blocks: ScheduleBlock[], modePreset: string): number {
  let colliding = 0;
  for (let d = 0; d < 7; d++) {
    const dayItems = blocks
      .filter((b) => !b.deletedAt && b.modePreset === modePreset && b.dayOfWeek === d)
      .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    for (let i = 0; i < dayItems.length; i++) {
      const a = dayItems[i];
      const overlapsAny = dayItems.some(
        (other, j) => j !== i && other.startMin < a.endMin && other.endMin > a.startMin
      );
      if (overlapsAny) colliding++;
    }
  }
  return colliding;
}

/**
 * Automatically sequences colliding same-day activities into consecutive conflict-free time slots
 * while preserving exact durations, keeping School & Sabbath anchors immovable, and leaving
 * non-overlapping days completely untouched.
 */
export function autoSequenceSameDayOverlaps(
  blocks: ScheduleBlock[],
  modePreset: string,
  options?: {
    gapMin?: number;
    earliestMin?: number;
    latestMin?: number;
    sabbathEndLimitByDay?: Record<number, number>;
    nowIso?: string;
  }
): AutoSequenceResult {
  const gapMin = options?.gapMin ?? 0;
  const earliestMin = options?.earliestMin ?? 5 * 60 + 30;
  const latestMin = options?.latestMin ?? 22 * 60 + 30;
  const sabbathEndLimitByDay = options?.sabbathEndLimitByDay ?? {};
  const nowIso = options?.nowIso ?? new Date().toISOString();

  const movedMap = new Map<string, ScheduleBlock>();
  let resolvedDayCount = 0;

  for (let d = 0; d < 7; d++) {
    const dayItems = blocks.filter(
      (b) => !b.deletedAt && b.modePreset === modePreset && b.dayOfWeek === d
    );
    if (dayItems.length < 2) continue;

    // Fast skip when the day already has zero overlaps
    const sortedCheck = [...dayItems].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    let dayHasOverlap = false;
    for (let i = 1; i < sortedCheck.length; i++) {
      if (sortedCheck[i].startMin < sortedCheck[i - 1].endMin) {
        dayHasOverlap = true;
        break;
      }
    }
    if (!dayHasOverlap) continue;

    const anchors = dayItems.filter((b) => FIXED_ANCHOR_CATEGORIES.has(b.category));
    const movable = dayItems
      .filter((b) => !FIXED_ANCHOR_CATEGORIES.has(b.category))
      .sort(
        (a, b) =>
          a.startMin - b.startMin ||
          (a.endMin - a.startMin) - (b.endMin - b.startMin) ||
          (CATEGORY_SEQUENCE_ORDER[a.category] ?? 99) -
            (CATEGORY_SEQUENCE_ORDER[b.category] ?? 99) ||
          a.id.localeCompare(b.id)
      );

    const occupied: Array<{ start: number; end: number }> = anchors.map((a) => ({
      start: a.startMin,
      end: a.endMin,
    }));

    let dayChanged = false;
    for (const blk of movable) {
      const durationMin = Math.max(15, blk.endMin - blk.startMin);
      const sabbathCap =
        blk.sabbathPolicy === "protect" && typeof sabbathEndLimitByDay[d] === "number"
          ? sabbathEndLimitByDay[d]
          : latestMin;
      const effectiveLatest = Math.min(latestMin, Math.max(earliestMin + durationMin, sabbathCap));

      const nextStart = findNearestOpenSlotSameDay(
        blk.startMin,
        durationMin,
        occupied,
        earliestMin,
        effectiveLatest,
        gapMin
      );

      if (nextStart !== null && nextStart !== blk.startMin) {
        const updated: ScheduleBlock = {
          ...blk,
          startMin: nextStart,
          endMin: nextStart + durationMin,
          version: blk.version + 1,
          updatedAt: nowIso,
        };
        movedMap.set(blk.id, updated);
        occupied.push({ start: updated.startMin, end: updated.endMin });
        dayChanged = true;
      } else {
        occupied.push({ start: blk.startMin, end: blk.endMin });
      }
    }

    if (dayChanged) resolvedDayCount++;
  }

  const resolvedBlocks = blocks.map((b) => movedMap.get(b.id) ?? b);
  return {
    movedBlocks: Array.from(movedMap.values()),
    resolvedBlocks,
    resolvedDayCount,
  };
}

/**
 * Computes proportional vertical layout & side-by-side lane packing for overlapping blocks
 * within a single day column on the Hourly Timeline view.
 */
export function computeDayTimelineLayout(
  dayBlocks: ScheduleBlock[],
  config: TimelineConfig
): TimelinePositionedBlock[] {
  const startWindowMin = config.startHour * 60;
  const endWindowMin = config.endHour * 60;
  const minHeight = config.minBlockHeightPx ?? 40;

  const sorted = [...dayBlocks]
    .filter((b) => !b.deletedAt && b.endMin > startWindowMin && b.startMin < endWindowMin)
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  if (sorted.length === 0) return [];

  // Helper returning the visual end minute occupied by a block (accounts for minBlockHeightPx on short blocks)
  const visualEndMinOf = (blk: ScheduleBlock): number => {
    const clampedStart = Math.max(startWindowMin, blk.startMin);
    const clampedEnd = Math.min(endWindowMin, Math.max(clampedStart + 15, blk.endMin));
    const minSpanMin = minHeight / Math.max(0.1, config.pxPerMin);
    return Math.max(clampedEnd, clampedStart + minSpanMin - 1);
  };

  // Partition into overlap clusters (checks both actual time overlap & visual height collision)
  const clusters: ScheduleBlock[][] = [];
  let currentCluster: ScheduleBlock[] = [];
  let clusterMaxEnd = -1;

  for (const blk of sorted) {
    const blkStart = Math.max(startWindowMin, blk.startMin);
    const blkVisEnd = visualEndMinOf(blk);
    if (currentCluster.length === 0 || blkStart < clusterMaxEnd) {
      currentCluster.push(blk);
      clusterMaxEnd = Math.max(clusterMaxEnd, blkVisEnd);
    } else {
      clusters.push(currentCluster);
      currentCluster = [blk];
      clusterMaxEnd = blkVisEnd;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: TimelinePositionedBlock[] = [];

  for (const cluster of clusters) {
    const laneEndMins: number[] = [];
    const assigned: Array<{ block: ScheduleBlock; laneIndex: number }> = [];

    for (const blk of cluster) {
      const blkStart = Math.max(startWindowMin, blk.startMin);
      const blkVisEnd = visualEndMinOf(blk);
      let laneIndex = laneEndMins.findIndex((endMin) => endMin <= blkStart);
      if (laneIndex === -1) {
        laneIndex = laneEndMins.length;
        laneEndMins.push(blkVisEnd);
      } else {
        laneEndMins[laneIndex] = blkVisEnd;
      }
      assigned.push({ block: blk, laneIndex });
    }

    const laneCount = Math.max(1, laneEndMins.length);
    for (const { block, laneIndex } of assigned) {
      const clampedStartMin = Math.max(startWindowMin, block.startMin);
      const clampedEndMin = Math.min(endWindowMin, Math.max(clampedStartMin + 15, block.endMin));
      const topPx = Math.round((clampedStartMin - startWindowMin) * config.pxPerMin);
      const heightPx = Math.max(
        minHeight,
        Math.round((clampedEndMin - clampedStartMin) * config.pxPerMin)
      );
      positioned.push({
        block,
        topPx,
        heightPx,
        laneIndex,
        laneCount,
        clampedStartMin,
        clampedEndMin,
      });
    }
  }

  return positioned;
}

/**
 * Converts a drop Y offset (px relative to timeline body) to snapped minutes from midnight.
 */
export function minutesFromTimelineOffset(
  offsetY: number,
  startHour: number,
  pxPerMin: number,
  snapMinutes: number = 15,
  durationMin: number = 30
): number {
  const safeOffset = Math.max(0, offsetY);
  const rawMin = startHour * 60 + safeOffset / Math.max(0.1, pxPerMin);
  const snapped = Math.round(rawMin / snapMinutes) * snapMinutes;
  const maxStart = Math.max(0, 1440 - Math.max(15, durationMin));
  return Math.max(0, Math.min(maxStart, snapped));
}

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const SHORT_MONTHS_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Returns local calendar date as `YYYY-MM-DD` (never UTC-shifted).
 * Prevents WIB/WITA/WIT users from seeing yesterday's date between 00:00 and 08:59 local time.
 */
export function getLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns local day-of-week index with Monday = 0 through Sunday = 6.
 */
export function getLocalMondayFirstDow(date: Date = new Date()): number {
  return (date.getDay() + 6) % 7;
}

/**
 * Returns the 7 local calendar `Date` objects (Monday..Sunday) for the week containing `date`.
 */
export function getWeekDatesForReference(date: Date = new Date()): Date[] {
  const mondayOffset = getLocalMondayFirstDow(date);
  const baseYear = date.getFullYear();
  const baseMonth = date.getMonth();
  const baseDay = date.getDate() - mondayOffset;
  return Array.from({ length: 7 }, (_, i) => new Date(baseYear, baseMonth, baseDay + i, 12, 0, 0, 0));
}

/**
 * Deterministic short calendar date formatting across SSR/browsers (`3 Des` for ID, `Dec 3` for EN).
 */
export function formatShortDayDate(date: Date, locale: string): string {
  const dayNum = date.getDate();
  const monthIdx = date.getMonth();
  if (locale === "id") {
    return `${dayNum} ${SHORT_MONTHS_ID[monthIdx] ?? ""}`;
  }
  return `${SHORT_MONTHS_EN[monthIdx] ?? ""} ${dayNum}`;
}
