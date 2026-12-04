import type {
  ActivityLocationMode,
  ScheduleBlock,
  ScheduleCategory,
  TravelBufferConflict,
} from "@/types/schedule";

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

const ONLINE_TITLE_RE = /\b(?:online|zoom|daring|virtual|webinar|google\s*meet)\b/i;
const ONSITE_TITLE_RE =
  /\b(?:kebaktian|gereja|church|sekolah\s*sabat|kolam|lapangan|\bgor\b|studio|bimbel|klub|club|gym|stadion|badminton|berenang|renang|swimming|futsal|basket)\b/i;

/**
 * Infers an abstract, privacy-minimized venue mode ("home" | "onsite" | "online")
 * compliant with UU PDP (UU No. 27/2022) — zero street addresses or child GPS stored.
 */
export function inferDefaultLocationMode(
  block: Pick<ScheduleBlock, "category" | "objectTitle" | "locationMode">
): ActivityLocationMode {
  if (
    block.locationMode === "home" ||
    block.locationMode === "onsite" ||
    block.locationMode === "online"
  ) {
    return block.locationMode;
  }
  const title = block.objectTitle || "";
  if (ONLINE_TITLE_RE.test(title)) return "online";
  if (block.category === "sports" || block.category === "school") return "onsite";
  if (block.category !== "rest" && ONSITE_TITLE_RE.test(title)) return "onsite";
  return "home";
}

/**
 * Returns the effective departure travel buffer (minutes, 0..90) needed BEFORE a block begins.
 * Explicit user values (including 0) always win; off-site non-rest blocks default to 15 minutes.
 */
export function getEffectiveTravelBeforeMin(
  block: Pick<ScheduleBlock, "category" | "objectTitle" | "locationMode" | "travelBeforeMin">
): number {
  if (typeof block.travelBeforeMin === "number" && Number.isFinite(block.travelBeforeMin)) {
    return Math.max(0, Math.min(90, Math.round(block.travelBeforeMin)));
  }
  const mode = inferDefaultLocationMode(block);
  if (mode === "onsite" && block.category !== "rest") {
    return 15;
  }
  return 0;
}

/**
 * Returns the effective return/transition buffer (minutes, 0..90) needed AFTER a block ends.
 * Explicit user values always win; off-site sports blocks default to 15 minutes for return commute.
 */
export function getEffectiveTravelAfterMin(
  block: Pick<ScheduleBlock, "category" | "objectTitle" | "locationMode" | "travelAfterMin">
): number {
  if (typeof block.travelAfterMin === "number" && Number.isFinite(block.travelAfterMin)) {
    return Math.max(0, Math.min(90, Math.round(block.travelAfterMin)));
  }
  const mode = inferDefaultLocationMode(block);
  if (mode === "onsite" && block.category === "sports") {
    return 15;
  }
  return 0;
}

export function computeRequiredTransitionGapMin(
  prev: Pick<
    ScheduleBlock,
    "category" | "objectTitle" | "locationMode" | "travelBeforeMin" | "travelAfterMin"
  >,
  curr: Pick<
    ScheduleBlock,
    "category" | "objectTitle" | "locationMode" | "travelBeforeMin" | "travelAfterMin"
  >
): { requiredGapMin: number; reason: "departure_before" | "return_after" } {
  const prevMode = inferDefaultLocationMode(prev);
  const currMode = inferDefaultLocationMode(curr);

  // Back-to-back sessions with identical title at the same venue need no transit between them
  if (
    prevMode === "onsite" &&
    currMode === "onsite" &&
    normalizeMatchTitle(prev.objectTitle) === normalizeMatchTitle(curr.objectTitle)
  ) {
    return { requiredGapMin: 0, reason: "departure_before" };
  }

  const explicitCurrBefore =
    typeof curr.travelBeforeMin === "number" && curr.travelBeforeMin > 0;
  const explicitPrevAfter =
    typeof prev.travelAfterMin === "number" && prev.travelAfterMin > 0;

  const needBefore =
    currMode === "onsite" || explicitCurrBefore ? getEffectiveTravelBeforeMin(curr) : 0;
  const needAfter =
    (prevMode === "onsite" && prevMode !== currMode) || explicitPrevAfter
      ? getEffectiveTravelAfterMin(prev)
      : 0;

  if (needBefore >= needAfter) {
    return { requiredGapMin: needBefore, reason: "departure_before" };
  }
  return { requiredGapMin: needAfter, reason: "return_after" };
}

/**
 * Detects consecutive same-day transitions that lack sufficient departure or return travel time
 * (e.g., Les Piano at Home ending 16:00 immediately before Les Badminton On-site starting 16:00).
 */
export function detectTravelBufferConflicts(
  blocks: ScheduleBlock[],
  modePreset: string
): Map<string, TravelBufferConflict> {
  const conflicts = new Map<string, TravelBufferConflict>();

  for (let d = 0; d < 7; d++) {
    const dayItems = blocks
      .filter((b) => !b.deletedAt && b.modePreset === modePreset && b.dayOfWeek === d)
      .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

    for (let i = 1; i < dayItems.length; i++) {
      const prev = dayItems[i - 1];
      const curr = dayItems[i];
      const { requiredGapMin, reason } = computeRequiredTransitionGapMin(prev, curr);
      if (requiredGapMin <= 0) continue;

      const actualGapMin = curr.startMin - prev.endMin;
      if (actualGapMin < requiredGapMin) {
        const travelStartMin =
          reason === "departure_before"
            ? Math.max(0, curr.startMin - requiredGapMin)
            : prev.endMin;
        const travelEndMin =
          reason === "departure_before"
            ? curr.startMin
            : Math.min(1440, prev.endMin + requiredGapMin);

        conflicts.set(curr.id, {
          blockId: curr.id,
          previousBlockId: prev.id,
          previousBlockTitle: prev.objectTitle,
          requiredGapMin,
          actualGapMin: Math.max(0, actualGapMin),
          shortfallMin: requiredGapMin - Math.max(0, actualGapMin),
          travelStartMin,
          travelEndMin,
          reason,
        });
      }
    }
  }

  return conflicts;
}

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

interface OccupiedScheduleItem {
  start: number;
  end: number;
  block: ScheduleBlock;
}

function hasIntervalOverlap(
  startMin: number,
  endMin: number,
  occupied: Array<{ start: number; end: number }>
): boolean {
  return occupied.some((iv) => iv.start < endMin && iv.end > startMin);
}

function hasTravelSafeConflict(
  candStart: number,
  candEnd: number,
  candBlock: ScheduleBlock,
  occupied: OccupiedScheduleItem[],
  respectTravel: boolean
): boolean {
  for (const iv of occupied) {
    if (iv.start < candEnd && iv.end > candStart) return true;
    if (!respectTravel) continue;
    if (candEnd <= iv.start) {
      const { requiredGapMin } = computeRequiredTransitionGapMin(candBlock, iv.block);
      if (iv.start - candEnd < requiredGapMin) return true;
    } else if (iv.end <= candStart) {
      const { requiredGapMin } = computeRequiredTransitionGapMin(iv.block, candBlock);
      if (candStart - iv.end < requiredGapMin) return true;
    }
  }
  return false;
}

function findNearestOpenSlotSameDay(
  desiredStart: number,
  durationMin: number,
  blk: ScheduleBlock,
  occupied: OccupiedScheduleItem[],
  earliestMin: number,
  latestMin: number,
  gapMin: number,
  respectTravel: boolean
): number | null {
  const safeDur = Math.max(15, durationMin);
  const clampedDesired = Math.max(earliestMin, Math.min(latestMin - safeDur, desiredStart));

  // If desired position has zero conflict (including travel buffers when enabled), keep it untouched
  if (!hasTravelSafeConflict(clampedDesired, clampedDesired + safeDur, blk, occupied, respectTravel)) {
    return clampedDesired;
  }

  const candidates = new Set<number>();
  for (const iv of occupied) {
    const reqAfter = respectTravel
      ? Math.max(gapMin, computeRequiredTransitionGapMin(iv.block, blk).requiredGapMin)
      : gapMin;
    const reqBefore = respectTravel
      ? Math.max(gapMin, computeRequiredTransitionGapMin(blk, iv.block).requiredGapMin)
      : gapMin;

    const afterEdge = Math.ceil((iv.end + reqAfter) / 5) * 5;
    if (afterEdge >= earliestMin && afterEdge + safeDur <= latestMin) {
      candidates.add(afterEdge);
    }
    const beforeEdge = Math.floor((iv.start - reqBefore - safeDur) / 5) * 5;
    if (beforeEdge >= earliestMin && beforeEdge + safeDur <= latestMin) {
      candidates.add(beforeEdge);
    }
  }

  for (let t = Math.ceil(earliestMin / 5) * 5; t + safeDur <= latestMin; t += 5) {
    candidates.add(t);
  }

  const valid = Array.from(candidates).filter(
    (c) => !hasTravelSafeConflict(c, c + safeDur, blk, occupied, respectTravel)
  );
  if (valid.length === 0) return null;

  // Prefer nearest valid slot to desiredStart; break exact distance ties in favor of forward consecutive order
  valid.sort((a, b) => {
    const da = Math.abs(a - clampedDesired);
    const db = Math.abs(b - clampedDesired);
    if (da !== db) return da - db;
    const aForward = a >= clampedDesired ? 0 : 1;
    const bForward = b >= clampedDesired ? 0 : 1;
    return aForward - bForward || a - b;
  });

  return valid[0];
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
 * Gentle chronology-preserving solver for non-overlapping days that only lack travel buffers
 * (e.g., Les Matematika 15:00–15:30 + Les Piano 15:30–16:00 right before Les Badminton 16:00–18:00).
 * Pulls back flexible home chains before fixed off-site venues so the exact original order & venue clock stay intact.
 */
function tryGentleTravelGapResolution(
  sortedDayItems: ScheduleBlock[],
  earliestMin: number,
  latestMin: number,
  sabbathCapForDay: number | undefined
): ScheduleBlock[] | null {
  const working = sortedDayItems.map((b) => ({ ...b }));

  const isMovable = (b: ScheduleBlock): boolean =>
    !FIXED_ANCHOR_CATEGORIES.has(b.category);

  // Up to 3 passes to settle cascading chain adjustments cleanly
  for (let pass = 0; pass < 3; pass++) {
    let anyAdjusted = false;

    for (let i = 1; i < working.length; i++) {
      const prev = working[i - 1];
      const curr = working[i];
      const { requiredGapMin } = computeRequiredTransitionGapMin(prev, curr);
      if (requiredGapMin <= 0) continue;

      const actualGap = curr.startMin - prev.endMin;
      if (actualGap >= requiredGapMin) continue;

      const shortfall = requiredGapMin - actualGap;
      const currIsVenueAnchor =
        !isMovable(curr) || inferDefaultLocationMode(curr) === "onsite";

      // 1. Prefer pulling back the contiguous movable chain BEFORE a fixed/off-site activity
      if (currIsVenueAnchor && isMovable(prev)) {
        let chainStartIdx = i - 1;
        while (chainStartIdx > 0 && isMovable(working[chainStartIdx - 1])) {
          const left = working[chainStartIdx - 1];
          const right = working[chainStartIdx];
          const reqBetween = computeRequiredTransitionGapMin(left, right).requiredGapMin;
          if (right.startMin - left.endMin < reqBetween + shortfall) {
            chainStartIdx--;
          } else {
            break;
          }
        }

        const boundBefore =
          chainStartIdx > 0
            ? working[chainStartIdx - 1].endMin +
              computeRequiredTransitionGapMin(
                working[chainStartIdx - 1],
                working[chainStartIdx]
              ).requiredGapMin
            : earliestMin;

        const slackBefore = working[chainStartIdx].startMin - boundBefore;
        if (slackBefore >= shortfall) {
          for (let k = chainStartIdx; k <= i - 1; k++) {
            working[k] = {
              ...working[k],
              startMin: working[k].startMin - shortfall,
              endMin: working[k].endMin - shortfall,
            };
          }
          anyAdjusted = true;
          continue;
        }
      }

      // 2. Otherwise try pushing the contiguous movable chain starting at `curr` LATER
      if (isMovable(curr)) {
        let chainEndIdx = i;
        while (chainEndIdx + 1 < working.length && isMovable(working[chainEndIdx + 1])) {
          const left = working[chainEndIdx];
          const right = working[chainEndIdx + 1];
          const reqBetween = computeRequiredTransitionGapMin(left, right).requiredGapMin;
          if (right.startMin - left.endMin < reqBetween + shortfall) {
            chainEndIdx++;
          } else {
            break;
          }
        }

        const nextFixedBound =
          chainEndIdx + 1 < working.length
            ? working[chainEndIdx + 1].startMin -
              computeRequiredTransitionGapMin(
                working[chainEndIdx],
                working[chainEndIdx + 1]
              ).requiredGapMin
            : latestMin;

        let maxAllowedEnd = Math.min(latestMin, nextFixedBound);
        for (let k = i; k <= chainEndIdx; k++) {
          if (working[k].sabbathPolicy === "protect" && typeof sabbathCapForDay === "number") {
            const deltaAfterK = working[chainEndIdx].endMin - working[k].endMin;
            maxAllowedEnd = Math.min(maxAllowedEnd, sabbathCapForDay + deltaAfterK);
          }
        }

        const slackAfter = maxAllowedEnd - working[chainEndIdx].endMin;
        if (slackAfter >= shortfall) {
          for (let k = i; k <= chainEndIdx; k++) {
            working[k] = {
              ...working[k],
              startMin: working[k].startMin + shortfall,
              endMin: working[k].endMin + shortfall,
            };
          }
          anyAdjusted = true;
        }
      }
    }

    if (!anyAdjusted) break;
  }

  // Verify zero overlaps and zero remaining travel-buffer conflicts on this day
  working.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  for (let i = 1; i < working.length; i++) {
    if (working[i].startMin < working[i - 1].endMin) return null;
    const { requiredGapMin } = computeRequiredTransitionGapMin(working[i - 1], working[i]);
    if (working[i].startMin - working[i - 1].endMin < requiredGapMin) return null;
  }

  return working;
}

/**
 * Automatically sequences colliding same-day activities AND tight off-site travel transitions
 * into conflict-free time slots while preserving exact durations, keeping School & Sabbath anchors
 * immovable, honoring UU PDP travel buffers, and leaving clean days completely untouched.
 */
export function autoSequenceSameDayOverlaps(
  blocks: ScheduleBlock[],
  modePreset: string,
  options?: {
    gapMin?: number;
    earliestMin?: number;
    latestMin?: number;
    sabbathEndLimitByDay?: Record<number, number>;
    respectTravelBuffers?: boolean;
    nowIso?: string;
  }
): AutoSequenceResult {
  const gapMin = options?.gapMin ?? 0;
  const earliestMin = options?.earliestMin ?? 5 * 60 + 30;
  const latestMin = options?.latestMin ?? 22 * 60 + 30;
  const sabbathEndLimitByDay = options?.sabbathEndLimitByDay ?? {};
  const respectTravelBuffers = options?.respectTravelBuffers ?? true;
  const nowIso = options?.nowIso ?? new Date().toISOString();

  const travelConflictsAll = respectTravelBuffers
    ? detectTravelBufferConflicts(blocks, modePreset)
    : new Map<string, TravelBufferConflict>();

  const movedMap = new Map<string, ScheduleBlock>();
  let resolvedDayCount = 0;

  for (let d = 0; d < 7; d++) {
    const dayItems = blocks.filter(
      (b) => !b.deletedAt && b.modePreset === modePreset && b.dayOfWeek === d
    );
    if (dayItems.length < 2) continue;

    // Fast skip when the day already has zero overlaps AND zero travel-buffer conflicts
    const sortedCheck = [...dayItems].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    let dayHasOverlap = false;
    for (let i = 1; i < sortedCheck.length; i++) {
      if (sortedCheck[i].startMin < sortedCheck[i - 1].endMin) {
        dayHasOverlap = true;
        break;
      }
    }
    const dayHasTravelConflict =
      respectTravelBuffers && dayItems.some((b) => travelConflictsAll.has(b.id));

    if (!dayHasOverlap && !dayHasTravelConflict) continue;

    // Path A: Non-overlapping day with only tight travel gaps -> gentle chronology-preserving chain pull-back
    if (!dayHasOverlap && dayHasTravelConflict) {
      const gentle = tryGentleTravelGapResolution(
        sortedCheck,
        earliestMin,
        latestMin,
        sabbathEndLimitByDay[d]
      );
      if (gentle) {
        const origById = new Map(dayItems.map((b) => [b.id, b]));
        let dayChanged = false;
        for (const item of gentle) {
          const orig = origById.get(item.id);
          if (orig && (orig.startMin !== item.startMin || orig.endMin !== item.endMin)) {
            movedMap.set(item.id, {
              ...orig,
              startMin: item.startMin,
              endMin: item.endMin,
              version: orig.version + 1,
              updatedAt: nowIso,
            });
            dayChanged = true;
          }
        }
        if (dayChanged) resolvedDayCount++;
        continue;
      }
    }

    // Path B: General anchor-first packing solver (handles overlaps + Sabbath + travel buffers)
    const hardAnchors = dayItems.filter((b) => FIXED_ANCHOR_CATEGORIES.has(b.category));
    const occupied: OccupiedScheduleItem[] = hardAnchors.map((a) => ({
      start: a.startMin,
      end: a.endMin,
      block: a,
    }));

    // Keep valid non-colliding off-site fixed venues anchored where possible (e.g., Les Badminton 16:00–18:00)
    const anchoredIds = new Set(hardAnchors.map((a) => a.id));
    if (respectTravelBuffers) {
      const onsiteCandidates = dayItems
        .filter((b) => !anchoredIds.has(b.id) && inferDefaultLocationMode(b) === "onsite")
        .sort((a, b) => a.startMin - b.startMin);
      for (const cand of onsiteCandidates) {
        const sabbathCap =
          cand.sabbathPolicy === "protect" && typeof sabbathEndLimitByDay[d] === "number"
            ? sabbathEndLimitByDay[d]
            : latestMin;
        if (
          cand.endMin <= sabbathCap &&
          !hasIntervalOverlap(cand.startMin, cand.endMin, occupied)
        ) {
          anchoredIds.add(cand.id);
          occupied.push({ start: cand.startMin, end: cand.endMin, block: cand });
        }
      }
    }

    const movable = dayItems
      .filter((b) => !anchoredIds.has(b.id))
      .sort(
        (a, b) =>
          a.startMin - b.startMin ||
          (a.endMin - a.startMin) - (b.endMin - b.startMin) ||
          (CATEGORY_SEQUENCE_ORDER[a.category] ?? 99) -
            (CATEGORY_SEQUENCE_ORDER[b.category] ?? 99) ||
          a.id.localeCompare(b.id)
      );

    let dayChanged = false;
    for (const blk of movable) {
      const durationMin = Math.max(15, blk.endMin - blk.startMin);
      const sabbathCap =
        blk.sabbathPolicy === "protect" && typeof sabbathEndLimitByDay[d] === "number"
          ? sabbathEndLimitByDay[d]
          : latestMin;
      const effectiveLatest = Math.min(latestMin, Math.max(earliestMin + durationMin, sabbathCap));

      const nextStart =
        findNearestOpenSlotSameDay(
          blk.startMin,
          durationMin,
          blk,
          occupied,
          earliestMin,
          effectiveLatest,
          gapMin,
          respectTravelBuffers
        ) ??
        findNearestOpenSlotSameDay(
          blk.startMin,
          durationMin,
          blk,
          occupied,
          earliestMin,
          effectiveLatest,
          gapMin,
          false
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
        occupied.push({ start: updated.startMin, end: updated.endMin, block: updated });
        dayChanged = true;
      } else {
        occupied.push({ start: blk.startMin, end: blk.endMin, block: blk });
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
