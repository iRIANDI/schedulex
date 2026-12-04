import { describe, expect, it } from "vitest";
import type { ScheduleBlock } from "@/types/schedule";
import {
  autoSequenceSameDayOverlaps,
  buildTimeAdjustmentUpdates,
  computeDayTimelineLayout,
  computeTimelineHourRange,
  countSameDayOverlaps,
  detectTravelBufferConflicts,
  findSimilarBlocks,
  formatShortDayDate,
  getEffectiveTravelBeforeMin,
  getLocalDateIso,
  getLocalMondayFirstDow,
  getWeekDatesForReference,
  inferDefaultLocationMode,
  minutesFromTimelineOffset,
  resolveTimelineCardTier,
} from "@/lib/schedule-timeline";

function makeBlock(overrides: Partial<ScheduleBlock>): ScheduleBlock {
  return {
    id: overrides.id ?? "01J00000000000000000000001",
    profileId: "01J00000000000000000000000",
    catalogObjectId: "cat-math-01",
    skillSlug: "01-k12-mathematics",
    objectTitle: "Latihan Matematika",
    category: "math",
    recurrenceType: "weekly",
    dayOfWeek: 0,
    startMin: 15 * 60,
    endMin: 16 * 60,
    modePreset: "normal",
    isLocked: false,
    sabbathPolicy: "protect",
    notes: "",
    targetAgeBand: "6-9",
    completedDates: [],
    version: 1,
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("schedule-timeline domain engine", () => {
  it("finds similar recurring blocks across days while separating locked blocks", () => {
    const mon = makeBlock({ id: "b1", dayOfWeek: 0 });
    const wed = makeBlock({ id: "b2", dayOfWeek: 2 });
    const friLocked = makeBlock({ id: "b3", dayOfWeek: 4, isLocked: true });
    const differentPreset = makeBlock({ id: "b4", dayOfWeek: 1, modePreset: "holiday" });
    const deletedBlock = makeBlock({ id: "b5", dayOfWeek: 3, deletedAt: "2026-01-02T00:00:00.000Z" });

    const summary = findSimilarBlocks([mon, wed, friLocked, differentPreset, deletedBlock], mon);

    expect(summary.allMatching.map((b) => b.id)).toEqual(["b1", "b2", "b3"]);
    expect(summary.editableOthers.map((b) => b.id)).toEqual(["b2"]);
    expect(summary.lockedOthers.map((b) => b.id)).toEqual(["b3"]);
    expect(summary.affectedDayIndices).toEqual([0, 2]);
  });

  it("adjusts time for single day only when scope is 'single'", () => {
    const mon = makeBlock({ id: "b1", dayOfWeek: 0, startMin: 900, endMin: 960 });
    const wed = makeBlock({ id: "b2", dayOfWeek: 2, startMin: 900, endMin: 960 });

    const preview = buildTimeAdjustmentUpdates([mon, wed], mon, 930, 1020, "single", "2026-01-05T00:00:00Z");

    expect(preview.valid).toBe(true);
    expect(preview.updatedBlocks).toHaveLength(1);
    expect(preview.updatedBlocks[0].id).toBe("b1");
    expect(preview.updatedBlocks[0].startMin).toBe(930);
    expect(preview.updatedBlocks[0].endMin).toBe(1020);
    expect(preview.updatedBlocks[0].version).toBe(2);
  });

  it("synchronizes time uniformly across matching unlocked days when scope is 'all_similar' and flags clashes", () => {
    const mon = makeBlock({ id: "b1", dayOfWeek: 0, startMin: 900, endMin: 960 });
    const tue = makeBlock({ id: "b2", dayOfWeek: 1, startMin: 900, endMin: 960 });
    const thuLocked = makeBlock({ id: "b3", dayOfWeek: 3, startMin: 900, endMin: 960, isLocked: true });
    const tueOther = makeBlock({
      id: "b4",
      catalogObjectId: "cat-music-01",
      objectTitle: "Latihan Piano",
      category: "music",
      dayOfWeek: 1,
      startMin: 990,
      endMin: 1050,
    });

    const preview = buildTimeAdjustmentUpdates(
      [mon, tue, thuLocked, tueOther],
      mon,
      960,
      1020,
      "all_similar",
      "2026-01-05T00:00:00Z"
    );

    expect(preview.valid).toBe(true);
    expect(preview.updatedBlocks.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(preview.updatedBlocks.every((b) => b.startMin === 960 && b.endMin === 1020)).toBe(true);
    expect(preview.skippedLockedCount).toBe(1);
    expect(preview.overlapClashes).toHaveLength(1);
    expect(preview.overlapClashes[0].dayOfWeek).toBe(1);
    expect(preview.overlapClashes[0].clashingBlock.id).toBe("b4");
  });

  it("rejects inverted or too-short time ranges", () => {
    const mon = makeBlock({ id: "b1" });
    expect(buildTimeAdjustmentUpdates([mon], mon, 1000, 960, "single").errorCode).toBe("invalid_range");
    expect(buildTimeAdjustmentUpdates([mon], mon, 900, 905, "single").errorCode).toBe("too_short");
  });

  it("expands timeline hour range when early or late blocks exist", () => {
    const early = makeBlock({ id: "e1", startMin: 4 * 60 + 30, endMin: 5 * 60 });
    const late = makeBlock({ id: "l1", startMin: 21 * 60 + 30, endMin: 22 * 60 + 45 });
    expect(computeTimelineHourRange([early, late])).toEqual({ startHour: 4, endHour: 23 });
  });

  it("positions timeline blocks proportionally and packs overlapping blocks into side-by-side lanes", () => {
    const a = makeBlock({ id: "a", startMin: 8 * 60, endMin: 10 * 60 });
    const b = makeBlock({ id: "b", startMin: 9 * 60, endMin: 10 * 60 + 30 });
    const c = makeBlock({ id: "c", startMin: 14 * 60, endMin: 15 * 60 });

    const layout = computeDayTimelineLayout([a, b, c], {
      startHour: 6,
      endHour: 22,
      pxPerMin: 1,
    });

    const posA = layout.find((x) => x.block.id === "a")!;
    const posB = layout.find((x) => x.block.id === "b")!;
    const posC = layout.find((x) => x.block.id === "c")!;

    expect(posA.topPx).toBe(120);
    expect(posA.heightPx).toBe(120);
    expect(posA.laneCount).toBe(2);
    expect(posB.laneCount).toBe(2);
    expect(posA.laneIndex).not.toBe(posB.laneIndex);

    expect(posC.topPx).toBe(480);
    expect(posC.laneCount).toBe(1);
    expect(posC.laneIndex).toBe(0);
  });

  it("snaps timeline drop Y offsets to clean 15-minute increments", () => {
    // startHour=5, pxPerMin=1: offset 158px => 300 + 158 = 458m => snaps to 465m (07:45)
    expect(minutesFromTimelineOffset(158, 5, 1, 15, 60)).toBe(465);
    // Clamps near midnight so a 60-min block cannot end past 24:00
    expect(minutesFromTimelineOffset(2000, 5, 1, 15, 60)).toBe(1380);
  });

  it("computes local date ISO, Monday-first day index, and current week dates without UTC drift", () => {
    // Local Thursday 2026-12-03 at 00:15 local time (would be Dec 2 in UTC for WIB/WITA!)
    const localEarlyMorning = new Date(2026, 11, 3, 0, 15, 0);
    expect(getLocalDateIso(localEarlyMorning)).toBe("2026-12-03");
    expect(getLocalMondayFirstDow(localEarlyMorning)).toBe(3); // Thursday = 3 (Mon=0)

    const sunday = new Date(2026, 11, 6, 9, 0, 0);
    expect(getLocalMondayFirstDow(sunday)).toBe(6);

    const week = getWeekDatesForReference(localEarlyMorning);
    expect(week).toHaveLength(7);
    expect(getLocalDateIso(week[0])).toBe("2026-11-30"); // Monday (month rollover)
    expect(getLocalDateIso(week[3])).toBe("2026-12-03"); // Thursday
    expect(getLocalDateIso(week[6])).toBe("2026-12-06"); // Sunday

    expect(formatShortDayDate(week[3], "id")).toBe("3 Des");
    expect(formatShortDayDate(week[3], "en")).toBe("Dec 3");
  });

  it("auto-sequences colliding same-day activities into consecutive open slots without touching clean days", () => {
    const monNap = makeBlock({
      id: "mon-nap",
      dayOfWeek: 0,
      category: "rest",
      objectTitle: "Tidur Siang",
      startMin: 14 * 60,
      endMin: 14 * 60 + 45,
    });
    const monMath = makeBlock({
      id: "mon-math",
      dayOfWeek: 0,
      category: "math",
      objectTitle: "Matematika",
      startMin: 15 * 60,
      endMin: 15 * 60 + 30,
      isLocked: true,
    });
    const monPiano = makeBlock({
      id: "mon-piano",
      dayOfWeek: 0,
      category: "music",
      objectTitle: "Piano",
      startMin: 15 * 60,
      endMin: 15 * 60 + 30,
      isLocked: true,
    });
    const tueClean = makeBlock({
      id: "tue-clean",
      dayOfWeek: 1,
      category: "math",
      objectTitle: "Matematika Selasa",
      startMin: 15 * 60,
      endMin: 15 * 60 + 30,
    });

    const all = [monNap, monMath, monPiano, tueClean];
    expect(countSameDayOverlaps(all, "normal")).toBe(2);

    const res = autoSequenceSameDayOverlaps(all, "normal", { nowIso: "2026-12-04T00:00:00Z" });
    expect(res.resolvedDayCount).toBe(1);
    expect(res.movedBlocks).toHaveLength(1);
    expect(res.movedBlocks[0].id).toBe("mon-piano");
    expect(res.movedBlocks[0].startMin).toBe(15 * 60 + 30);
    expect(res.movedBlocks[0].endMin).toBe(16 * 60);

    // Non-overlapping day & non-colliding blocks remain untouched
    expect(countSameDayOverlaps(res.resolvedBlocks, "normal")).toBe(0);
    expect(res.resolvedBlocks.find((b) => b.id === "tue-clean")?.startMin).toBe(15 * 60);
  });

  it("shifts Friday activity earlier before Sabbath sunset anchor when overlapping", () => {
    const friNap = makeBlock({
      id: "fri-nap",
      dayOfWeek: 4,
      category: "rest",
      objectTitle: "Tidur Siang",
      startMin: 12 * 60 + 30,
      endMin: 13 * 60 + 15,
    });
    const friBadminton = makeBlock({
      id: "fri-badminton",
      dayOfWeek: 4,
      category: "sports",
      objectTitle: "Les Badminton",
      startMin: 16 * 60,
      endMin: 18 * 60,
      sabbathPolicy: "protect",
    });
    const friSunset = makeBlock({
      id: "fri-sunset",
      dayOfWeek: 4,
      category: "sabbath",
      objectTitle: "Sunset: Ibadah Pembukaan Sabat",
      startMin: 17 * 60 + 32,
      endMin: 18 * 60 + 32,
      isLocked: true,
      sabbathPolicy: "worship_allowed",
    });

    const res = autoSequenceSameDayOverlaps([friNap, friBadminton, friSunset], "normal", {
      sabbathEndLimitByDay: { 4: 17 * 60 + 2 },
      nowIso: "2026-12-04T00:00:00Z",
    });

    expect(countSameDayOverlaps(res.resolvedBlocks, "normal")).toBe(0);
    const movedBadminton = res.resolvedBlocks.find((b) => b.id === "fri-badminton")!;
    expect(movedBadminton.endMin).toBeLessThanOrEqual(17 * 60 + 2);
    expect(movedBadminton.endMin - movedBadminton.startMin).toBe(120);
    // Sabbath anchor never moves
    expect(res.resolvedBlocks.find((b) => b.id === "fri-sunset")?.startMin).toBe(17 * 60 + 32);
  });

  it("classifies rendered timeline card heights into 4 clip-free typographic tiers", () => {
    expect(resolveTimelineCardTier(36)).toBe("compact");
    expect(resolveTimelineCardTier(51)).toBe("compact");
    expect(resolveTimelineCardTier(52)).toBe("snug");
    expect(resolveTimelineCardTier(61)).toBe("snug"); // 45m Tidur Siang at Comfortable zoom
    expect(resolveTimelineCardTier(77)).toBe("snug");
    expect(resolveTimelineCardTier(78)).toBe("standard");
    expect(resolveTimelineCardTier(82)).toBe("standard"); // 60m activity at Comfortable zoom
    expect(resolveTimelineCardTier(135)).toBe("standard");
    expect(resolveTimelineCardTier(136)).toBe("tall");
    expect(resolveTimelineCardTier(166)).toBe("tall"); // 2h Les Berenang
    expect(resolveTimelineCardTier(418)).toBe("tall"); // 5h Sekolah · Kelas 4
  });

  it("detects missing departure travel buffer between home Les Piano (15:30-16:00) and off-site Les Badminton (16:00-18:00) and resolves via chronology-preserving pull-back", () => {
    const school = makeBlock({
      id: "fri-school",
      dayOfWeek: 4,
      category: "school",
      objectTitle: "Sekolah (Jumat)",
      startMin: 7 * 60 + 30,
      endMin: 11 * 60 + 30,
      isLocked: true,
    });
    const nap = makeBlock({
      id: "fri-nap",
      dayOfWeek: 4,
      category: "rest",
      objectTitle: "Tidur Siang",
      startMin: 12 * 60 + 30,
      endMin: 13 * 60 + 15,
    });
    const math = makeBlock({
      id: "fri-math",
      dayOfWeek: 4,
      category: "math",
      objectTitle: "Les Matematika",
      startMin: 15 * 60,
      endMin: 15 * 60 + 30,
    });
    const piano = makeBlock({
      id: "fri-piano",
      dayOfWeek: 4,
      category: "music",
      objectTitle: "Les Piano",
      startMin: 15 * 60 + 30,
      endMin: 16 * 60,
    });
    const badminton = makeBlock({
      id: "fri-badminton",
      dayOfWeek: 4,
      category: "sports",
      objectTitle: "Les Badminton",
      startMin: 16 * 60,
      endMin: 18 * 60,
    });
    const sunset = makeBlock({
      id: "fri-sunset",
      dayOfWeek: 4,
      category: "sabbath",
      objectTitle: "Sunset: Ibadah Pembukaan Sabat",
      startMin: 18 * 60 + 27,
      endMin: 19 * 60 + 27,
      isLocked: true,
      sabbathPolicy: "worship_allowed",
    });

    const all = [school, nap, math, piano, badminton, sunset];
    expect(inferDefaultLocationMode(piano)).toBe("home");
    expect(inferDefaultLocationMode(badminton)).toBe("onsite");
    expect(getEffectiveTravelBeforeMin(badminton)).toBe(15);

    const conflictsBefore = detectTravelBufferConflicts(all, "normal");
    expect(conflictsBefore.size).toBe(1);
    const badConflict = conflictsBefore.get("fri-badminton")!;
    expect(badConflict.previousBlockTitle).toBe("Les Piano");
    expect(badConflict.actualGapMin).toBe(0);
    expect(badConflict.requiredGapMin).toBe(15);
    expect(badConflict.travelStartMin).toBe(15 * 60 + 45);

    const res = autoSequenceSameDayOverlaps(all, "normal", {
      nowIso: "2026-12-04T00:00:00Z",
    });
    expect(res.resolvedDayCount).toBe(1);
    expect(countSameDayOverlaps(res.resolvedBlocks, "normal")).toBe(0);
    expect(detectTravelBufferConflicts(res.resolvedBlocks, "normal").size).toBe(0);

    const nextMath = res.resolvedBlocks.find((b) => b.id === "fri-math")!;
    const nextPiano = res.resolvedBlocks.find((b) => b.id === "fri-piano")!;
    const nextBadminton = res.resolvedBlocks.find((b) => b.id === "fri-badminton")!;

    // Exact 15-minute departure buffer (15:45-16:00) created while keeping Badminton at 16:00-18:00 & preserving Math -> Piano order
    expect(nextMath.startMin).toBe(14 * 60 + 45);
    expect(nextMath.endMin).toBe(15 * 60 + 15);
    expect(nextPiano.startMin).toBe(15 * 60 + 15);
    expect(nextPiano.endMin).toBe(15 * 60 + 45);
    expect(nextBadminton.startMin).toBe(16 * 60);
    expect(nextBadminton.endMin).toBe(18 * 60);
  });

  it("detects return travel buffer shortage after off-site sports and respects explicit 0m/home overrides", () => {
    const badminton = makeBlock({
      id: "wed-badminton",
      dayOfWeek: 2,
      category: "sports",
      objectTitle: "Les Badminton",
      startMin: 16 * 60,
      endMin: 18 * 60,
      locationMode: "onsite",
      travelBeforeMin: 15,
      travelAfterMin: 15,
    });
    const eveningPiano = makeBlock({
      id: "wed-piano",
      dayOfWeek: 2,
      category: "music",
      objectTitle: "Latihan Piano",
      startMin: 18 * 60,
      endMin: 18 * 60 + 30,
      locationMode: "home",
    });

    const conflicts = detectTravelBufferConflicts([badminton, eveningPiano], "normal");
    expect(conflicts.size).toBe(1);
    expect(conflicts.get("wed-piano")?.reason).toBe("return_after");
    expect(conflicts.get("wed-piano")?.requiredGapMin).toBe(15);

    const fixed = autoSequenceSameDayOverlaps([badminton, eveningPiano], "normal", {
      nowIso: "2026-12-04T00:00:00Z",
    });
    expect(detectTravelBufferConflicts(fixed.resolvedBlocks, "normal").size).toBe(0);
    expect(fixed.resolvedBlocks.find((b) => b.id === "wed-piano")?.startMin).toBe(18 * 60 + 15);

    // Explicit home / 0m override suppresses travel warnings cleanly
    const homeStretch = makeBlock({
      ...badminton,
      locationMode: "home",
      travelBeforeMin: 0,
      travelAfterMin: 0,
    });
    expect(detectTravelBufferConflicts([homeStretch, eveningPiano], "normal").size).toBe(0);
  });
});
