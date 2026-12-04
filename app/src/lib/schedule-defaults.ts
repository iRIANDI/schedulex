import type {
  LearnerProfile,
  ScheduleBlock,
  ScheduleCatalogObject,
  ScheduleCategory,
  SchoolWindowRule,
  SelectedWizardSkill,
  SunsetWindow,
} from "@/types/schedule";
import {
  calculateAgeYears,
  getAgeBandForAge,
  resolveCatalogObjectForAge,
} from "./age-progression";
import { computeWeeklySabbathWindow } from "./sunset-sabbath";
import { formatUserGradeLabel, inferExactGradeForAge } from "./schedule-i18n";
import {
  autoSequenceSameDayOverlaps,
  getEffectiveTravelAfterMin,
  getEffectiveTravelBeforeMin,
  inferDefaultLocationMode,
} from "./schedule-timeline";
import { deterministicUlid, generateUlid } from "./ulid";

export const DEFAULT_PROFILE_ID = deterministicUlid("profile:default-learner", 1700000000000);

export const AFTERNOON_NAP_CATALOG_KEY = "global-ultimate:tidur-siang-power-nap";

export interface AfternoonNapConfig {
  enabled: boolean;
  startMin: number; // default 13 * 60 (13:00)
  durationMin: number; // default 45 minutes
  days: number[]; // 0=Mon..6=Sun, default [0, 1, 2, 3, 4, 6]
}

export const DEFAULT_AFTERNOON_NAP_CONFIG: AfternoonNapConfig = {
  enabled: true,
  startMin: 13 * 60,
  durationMin: 45,
  days: [0, 1, 2, 3, 4, 6],
};

export function isAfternoonNapBlock(block: ScheduleBlock): boolean {
  if (block.category !== "rest") return false;
  const t = block.objectTitle.toLowerCase();
  return t.includes("tidur siang") || t.includes("afternoon nap") || t.includes("power nap");
}

export interface SmartSlotParams {
  dayOfWeek: number;
  durationMin: number;
  category: ScheduleCategory;
  existingBlocks: ScheduleBlock[];
  profile: LearnerProfile;
  modePreset: string;
  sabbathWin?: SunsetWindow;
  excludeBlockId?: string;
}

export interface SmartSlotResult {
  dayOfWeek: number;
  startMin: number;
  endMin: number;
}

function scoreSlotForCategory(
  startMin: number,
  dayOfWeek: number,
  category: ScheduleCategory
): number {
  const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;
  // Return lower penalty = better fit (chronobiology-aware domain scheduling)
  if (category === "rest") {
    return Math.abs(startMin - (13 * 60 + 15));
  }
  if (category === "school") {
    return Math.abs(startMin - (7 * 60 + 30));
  }
  if (category === "sabbath") {
    if (dayOfWeek === 5) return Math.abs(startMin - 9 * 60);
    return Math.abs(startMin - (6 * 60 + 30));
  }
  if (
    category === "sports" ||
    category === "music" ||
    category === "play" ||
    category === "wellness"
  ) {
    if (isWeekend) {
      // Prefer crisp weekend morning (08:30–11:30) or relaxed afternoon (15:00–17:30)
      return Math.min(Math.abs(startMin - 9 * 60), Math.abs(startMin - (15 * 60 + 30)) + 25);
    }
    // Prefer late afternoon physical/creative window (15:30–18:00)
    return Math.abs(startMin - (15 * 60 + 45));
  }
  // Cognitive / STEM / Languages / Finance / Meta-learning
  if (isWeekend) {
    return Math.min(Math.abs(startMin - (9 * 60 + 30)), Math.abs(startMin - 14 * 60) + 20);
  }
  // Prefer prime post-nap focus window (14:00–17:00), then calm evening review (18:45–20:00)
  return Math.min(Math.abs(startMin - (14 * 60 + 15)), Math.abs(startMin - 19 * 60) + 45);
}

/**
 * Smart Duration-Based Open-Slot Finder.
 * Given a day, duration (e.g. 30 min), category, and existing blocks, dynamically finds
 * the cleanest conflict-free time window honoring school hours, afternoon nap, Sabbath guard,
 * and breathing buffers between activities.
 */
export function findSmartOpenSlot(params: SmartSlotParams): SmartSlotResult | null {
  const {
    dayOfWeek,
    category,
    existingBlocks,
    profile,
    modePreset,
    excludeBlockId,
  } = params;
  const durationMin = Math.max(15, Math.min(240, Math.round(params.durationMin)));
  const sabbathWin = params.sabbathWin ?? computeWeeklySabbathWindow(new Date(), profile);
  const isSabbathProtected =
    profile.sabbathEnabled && category !== "sabbath" && category !== "rest";

  // Respect Saturday Sabbath Guard for non-Sabbath / non-Rest activities
  if (isSabbathProtected && dayOfWeek === profile.sabbathEndDow) {
    return null;
  }

  const dayStart = category === "sabbath" || category === "rest" ? 6 * 60 : 6 * 60 + 45;
  let dayEnd = category === "rest" ? 21 * 60 : 20 * 60 + 30;
  if (isSabbathProtected && dayOfWeek === profile.sabbathStartDow) {
    dayEnd = Math.min(dayEnd, sabbathWin.prepStartMin);
  }
  if (dayEnd - dayStart < durationMin) return null;

  // Build sorted occupied intervals on this day (existing active blocks + their travel buffers + enabled school window)
  const occupied: Array<{ start: number; end: number }> = [];
  for (const b of existingBlocks) {
    if (b.deletedAt) continue;
    if (b.modePreset !== modePreset) continue;
    if (b.dayOfWeek !== dayOfWeek) continue;
    if (excludeBlockId && b.id === excludeBlockId) continue;
    const tb = getEffectiveTravelBeforeMin(b);
    const ta = getEffectiveTravelAfterMin(b);
    occupied.push({
      start: Math.max(0, b.startMin - tb),
      end: Math.min(1440, b.endMin + ta),
    });
  }
  if (modePreset !== "holiday") {
    const win = profile.schoolWindows.find((w) => w.dayOfWeek === dayOfWeek && w.enabled);
    if (win) {
      occupied.push({ start: Math.max(0, win.startMin - 15), end: win.endMin });
    }
  }
  occupied.sort((a, b) => a.start - b.start);

  // Merge overlapping occupied intervals
  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of occupied) {
    const last = merged[merged.length - 1];
    if (!last || iv.start > last.end) {
      merged.push({ ...iv });
    } else {
      last.end = Math.max(last.end, iv.end);
    }
  }

  // Try preferred breathing buffers in order: 15m -> 5m -> 0m (always ZERO overlap!)
  for (const buffer of [15, 5, 0]) {
    const candidates: Array<{ startMin: number; score: number }> = [];
    let cursor = dayStart;

    const considerGap = (gapStart: number, gapEnd: number) => {
      const alignedStart = Math.ceil(gapStart / 5) * 5;
      const latestStart = gapEnd - durationMin;
      if (latestStart < alignedStart) return;

      // Sample candidate start points in 15-min steps + exact boundaries so chronobiology scoring picks the ideal slot
      const pts = new Set<number>([alignedStart, Math.floor(latestStart / 5) * 5]);
      for (let t = Math.ceil(alignedStart / 15) * 15; t <= latestStart; t += 15) {
        pts.add(t);
      }
      for (const s of pts) {
        if (s >= alignedStart && s + durationMin <= gapEnd) {
          candidates.push({
            startMin: s,
            score: scoreSlotForCategory(s, dayOfWeek, category),
          });
        }
      }
    };

    for (const iv of merged) {
      const gapEnd = Math.min(dayEnd, iv.start - buffer);
      if (gapEnd > cursor) {
        considerGap(cursor, gapEnd);
      }
      cursor = Math.max(cursor, iv.end + buffer);
    }
    if (dayEnd > cursor) {
      considerGap(cursor, dayEnd);
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => a.score - b.score || a.startMin - b.startMin);
      const best = candidates[0];
      return {
        dayOfWeek,
        startMin: best.startMin,
        endMin: best.startMin + durationMin,
      };
    }
  }

  return null;
}

/**
 * Find the best open slot across the entire week (prefers least-loaded valid day).
 */
export function findSmartOpenSlotAcrossWeek(
  params: Omit<SmartSlotParams, "dayOfWeek"> & { preferredDays?: number[] }
): SmartSlotResult | null {
  const candidateDays =
    params.preferredDays && params.preferredDays.length > 0
      ? params.preferredDays
      : [0, 1, 2, 3, 4, 6, 5];

  // Order candidate days by current active block count (least busy first)
  const dayLoad = new Map<number, number>();
  for (const d of candidateDays) {
    const count = params.existingBlocks.filter(
      (b) => !b.deletedAt && b.modePreset === params.modePreset && b.dayOfWeek === d
    ).length;
    dayLoad.set(d, count);
  }
  const orderedDays = [...candidateDays].sort(
    (a, b) => (dayLoad.get(a) ?? 0) - (dayLoad.get(b) ?? 0)
  );

  for (const d of orderedDays) {
    const hit = findSmartOpenSlot({ ...params, dayOfWeek: d });
    if (hit) return hit;
  }
  return null;
}

export function buildAfternoonNapBlock(params: {
  id?: string;
  profileId: string;
  dayOfWeek: number;
  startMin: number;
  durationMin: number;
  modePreset: string;
  ageBandKey: ScheduleBlock["targetAgeBand"];
  catalogLookup?: Map<string, ScheduleCatalogObject>;
  existingVersion?: number;
  existingCompletedDates?: string[];
}): ScheduleBlock {
  const napCatalog = params.catalogLookup?.get(AFTERNOON_NAP_CATALOG_KEY);
  const startMin = Math.max(11 * 60, Math.min(16 * 60, params.startMin));
  const durationMin = Math.max(20, Math.min(120, params.durationMin));
  const endMin = Math.min(17 * 60 + 30, startMin + durationMin);
  return {
    id: params.id ?? generateUlid(),
    profileId: params.profileId,
    catalogObjectId: napCatalog?.id ?? null,
    skillSlug: "06-health-wellness",
    objectTitle: "Tidur Siang & Pemulihan Energi",
    i18nTitles: {
      id: "Tidur Siang & Pemulihan Energi",
      en: "Afternoon Nap & Power Rest",
    },
    category: "rest",
    recurrenceType: "weekly",
    dayOfWeek: params.dayOfWeek,
    startMin,
    endMin,
    modePreset: params.modePreset,
    isLocked: false,
    sabbathPolicy: "rest_allowed",
    notes:
      napCatalog?.summary ||
      "Tidur siang terukur 30–60 menit setelah sekolah untuk memulihkan fokus, daya ingat, dan energi sore.",
    targetAgeBand: params.ageBandKey,
    completedDates: params.existingCompletedDates ?? [],
    version: (params.existingVersion ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultSchoolWindows(): SchoolWindowRule[] {
  return [
    { dayOfWeek: 0, enabled: true, startMin: 7 * 60 + 30, endMin: 12 * 60 + 30, label: "Sekolah" },
    { dayOfWeek: 1, enabled: true, startMin: 7 * 60 + 30, endMin: 12 * 60 + 30, label: "Sekolah" },
    { dayOfWeek: 2, enabled: true, startMin: 7 * 60 + 30, endMin: 12 * 60 + 30, label: "Sekolah" },
    { dayOfWeek: 3, enabled: true, startMin: 7 * 60 + 30, endMin: 12 * 60 + 30, label: "Sekolah" },
    { dayOfWeek: 4, enabled: true, startMin: 7 * 60 + 30, endMin: 11 * 60 + 30, label: "Sekolah (Jumat)" },
    { dayOfWeek: 5, enabled: false, startMin: 7 * 60 + 30, endMin: 12 * 60, label: "Libur Akhir Pekan" },
    { dayOfWeek: 6, enabled: false, startMin: 7 * 60 + 30, endMin: 12 * 60, label: "Libur Akhir Pekan" },
  ];
}

/**
 * Create a clean, configurable initial profile with ULID PK (all fields editable in UI/DB).
 */
export function createInitialLearnerProfile(
  overrides: Partial<LearnerProfile> = {}
): LearnerProfile {
  return {
    id: overrides.id ?? DEFAULT_PROFILE_ID,
    displayName: overrides.displayName ?? "Learner",
    birthDate: overrides.birthDate ?? "2017-04-06",
    avatarColor: overrides.avatarColor ?? "#6d28d9",
    gradeLabel: overrides.gradeLabel ?? "",
    bio: overrides.bio ?? "",
    longTermGoal: overrides.longTermGoal ?? "",
    preferredAiStyle: overrides.preferredAiStyle ?? "socratic_mentor",
    timezone: overrides.timezone ?? "Asia/Makassar",
    tzOffsetHours: overrides.tzOffsetHours ?? 8,
    cityName: overrides.cityName ?? "Manado (WITA)",
    latitude: overrides.latitude ?? 1.4748,
    longitude: overrides.longitude ?? 124.8421,
    sabbathEnabled: overrides.sabbathEnabled ?? true,
    sabbathStartDow: overrides.sabbathStartDow ?? 4,
    sabbathEndDow: overrides.sabbathEndDow ?? 5,
    sabbathBufferMin: overrides.sabbathBufferMin ?? 30,
    targetSleepHours: overrides.targetSleepHours ?? 9,
    googleSheetWebhookUrl: overrides.googleSheetWebhookUrl ?? "",
    googleSheetSyncToken: overrides.googleSheetSyncToken ?? "",
    schoolWindows: overrides.schoolWindows ?? createDefaultSchoolWindows(),
    version: overrides.version ?? 1,
    updatedAt: overrides.updatedAt ?? new Date().toISOString(),
  };
}

/**
 * Resolve a catalog object by either canonical `skill:<slug>` key or direct ULID.
 */
function findCatalogSkill(
  catalogByKey: Map<string, ScheduleCatalogObject>,
  skillSlug: string | null
): ScheduleCatalogObject | undefined {
  if (!skillSlug) return undefined;
  return catalogByKey.get(`skill:${skillSlug}`) ?? catalogByKey.get(skillSlug);
}

/**
 * Dynamically synthesize a balanced weekly schedule from ANY LearnerProfile + Catalog items + Mode Preset.
 * Uses ULID primary keys and dynamically adapts durations and guidance from the Skill Tree catalog!
 */
export function generateDynamicScheduleTemplate(
  profile: LearnerProfile,
  catalogLookup: Map<string, ScheduleCatalogObject>,
  modePreset: "normal" | "exam" | "holiday" = "normal",
  referenceDate: Date = new Date(),
  selectedSkills?: Array<ScheduleCatalogObject | SelectedWizardSkill>,
  napOptions?: Partial<AfternoonNapConfig>
): ScheduleBlock[] {
  const age = calculateAgeYears(profile.birthDate, referenceDate);
  const ageBand = getAgeBandForAge(age);
  const sabbathWin = computeWeeklySabbathWindow(referenceDate, profile);
  const nowIso = new Date().toISOString();

  const napCfg: AfternoonNapConfig = {
    enabled: napOptions?.enabled ?? DEFAULT_AFTERNOON_NAP_CONFIG.enabled,
    startMin: napOptions?.startMin ?? DEFAULT_AFTERNOON_NAP_CONFIG.startMin,
    durationMin: napOptions?.durationMin ?? DEFAULT_AFTERNOON_NAP_CONFIG.durationMin,
    days: napOptions?.days ?? DEFAULT_AFTERNOON_NAP_CONFIG.days,
  };

  // Build quick lookup by catalogKey as well as ULID
  const byKey = new Map<string, ScheduleCatalogObject>();
  for (const obj of catalogLookup.values()) {
    byKey.set(obj.id, obj);
    if (obj.catalogKey) byKey.set(obj.catalogKey, obj);
    if (obj.objectKind === "skill") byKey.set(`skill:${obj.slug}`, obj);
  }

  const resolveSkillMeta = (skillSlug: string | null, fallbackNotes: string) => {
    const obj = findCatalogSkill(byKey, skillSlug);
    if (!obj) return { catalogId: null as string | null, notes: fallbackNotes };
    return {
      catalogId: obj.id,
      notes: resolveCatalogObjectForAge(obj, age).adaptedGuidance,
    };
  };

  const makeBlock = (
    dayOfWeek: number,
    startMin: number,
    endMin: number,
    category: ScheduleCategory,
    objectTitle: string,
    skillSlug: string | null,
    fallbackNotes: string,
    isLocked: boolean = false,
    sabbathPolicy: ScheduleBlock["sabbathPolicy"] = "protect"
  ): ScheduleBlock => {
    const { catalogId, notes } = resolveSkillMeta(skillSlug, fallbackNotes);
    const locMode = inferDefaultLocationMode({ category, objectTitle });
    const travelBeforeMin = getEffectiveTravelBeforeMin({
      category,
      objectTitle,
      locationMode: locMode,
    });
    const travelAfterMin = getEffectiveTravelAfterMin({
      category,
      objectTitle,
      locationMode: locMode,
    });
    return {
      id: generateUlid(),
      profileId: profile.id,
      catalogObjectId: catalogId,
      skillSlug,
      objectTitle,
      category,
      recurrenceType: "weekly",
      dayOfWeek,
      startMin,
      endMin,
      modePreset,
      isLocked,
      sabbathPolicy,
      locationMode: locMode,
      ...(travelBeforeMin > 0 ? { travelBeforeMin } : {}),
      ...(travelAfterMin > 0 ? { travelAfterMin } : {}),
      notes: notes || fallbackNotes,
      targetAgeBand: ageBand.key,
      completedDates: [],
      version: 1,
      updatedAt: nowIso,
    };
  };

  const blocks: ScheduleBlock[] = [];
  const studyDur = ageBand.recommendedSessionMin; // Scales dynamically with age (30m -> 40m -> 50m -> 60m -> 75m)
  const isHoliday = modePreset === "holiday";
  const isExam = modePreset === "exam";

  for (let d = 0; d < 7; d++) {
    const isSabbathDay = profile.sabbathEnabled && d === profile.sabbathEndDow;

    if (!isSabbathDay) {
      blocks.push(
        makeBlock(
          d,
          5 * 60 + 45,
          6 * 60 + 30,
          "rest",
          "Doa Pagi & Sarapan",
          null,
          "Rutinitas pagi sehat",
          false,
          "rest_allowed"
        )
      );
    }

    const schoolWin = profile.schoolWindows.find((w) => w.dayOfWeek === d);
    const effectiveGrade =
      formatUserGradeLabel(profile.gradeLabel, "id") ||
      inferExactGradeForAge(age, "id");
    if (!isHoliday && schoolWin && schoolWin.enabled && !isSabbathDay) {
      blocks.push(
        makeBlock(
          d,
          schoolWin.startMin,
          schoolWin.endMin,
          "school",
          `${schoolWin.label} · ${effectiveGrade}`,
          "01-k12-exam-systems",
          "Fokus aktif di kelas dan catat poin penting",
          true
        )
      );
    } else if (isHoliday && !isSabbathDay && d <= 4) {
      // Holiday morning project studio slot dynamically aligned with age band
      const holidayTracks: Array<{ slug: string; cat: ScheduleCategory; title: string }> = [
        { slug: "04-fullstack-webapp", cat: "ai_tech", title: "Lab Produk Digital & Coding" },
        { slug: "06-entrepreneurship-leverage", cat: "finance_biz", title: "Eksperimen Bisnis Mini & Keuangan" },
        { slug: "00-learning-how-to-learn", cat: "learning_meta", title: "Sprint Active Recall & Membaca" },
        { slug: "05-negotiation-persuasion", cat: "communication", title: "Negosiasi Win-Win & Storytelling" },
        { slug: "06-creativity-innovation", cat: "learning_meta", title: "Tantangan Inovasi SCAMPER" },
      ];
      const ht = holidayTracks[d];
      blocks.push(
        makeBlock(d, 9 * 60, 9 * 60 + Math.max(45, studyDur), ht.cat, ht.title, ht.slug, "")
      );
    }
  }

  // If user dynamically chose specific Skill Tree nodes or custom courses ("Les Berenang", etc.),
  // place pinned days/times FIRST, then distribute remaining chosen skills cleanly across open weekly slots!
  if (selectedSkills && selectedSkills.length > 0) {
    const normalized: SelectedWizardSkill[] = selectedSkills
      .filter((item) => Boolean(item && ("catalog" in item ? item.catalog : item)))
      .map((item) => ("catalog" in item ? item : { catalog: item }));

    const pinnedEntries = normalized.filter(
      (x) => x.preferredDays && x.preferredDays.length > 0
    );
    const flexPool = normalized.filter(
      (x) => !x.preferredDays || x.preferredDays.length === 0
    );
    // CRITICAL CRUD FIX: Never spam pinned courses (e.g. "Les Berenang" Sun 09:00) into flex rotation slots!
    const rotationPool = flexPool;

    const buildFromEntry = (
      entry: SelectedWizardSkill,
      dayOfWeek: number,
      startMin: number,
      endMin: number,
      locked: boolean
    ): ScheduleBlock => {
      const skill = entry.catalog;
      const resolved = resolveCatalogObjectForAge(skill, age);
      const locMode = inferDefaultLocationMode({
        category: skill.category,
        objectTitle: skill.title,
      });
      const travelBeforeMin = getEffectiveTravelBeforeMin({
        category: skill.category,
        objectTitle: skill.title,
        locationMode: locMode,
      });
      const travelAfterMin = getEffectiveTravelAfterMin({
        category: skill.category,
        objectTitle: skill.title,
        locationMode: locMode,
      });
      return {
        id: generateUlid(),
        profileId: profile.id,
        catalogObjectId: skill.id,
        skillSlug:
          skill.parentSkillSlug && skill.parentSkillSlug !== "custom"
            ? skill.parentSkillSlug
            : skill.slug,
        objectTitle: skill.title,
        i18nTitles: skill.i18nTitles,
        category: skill.category,
        recurrenceType: "weekly",
        dayOfWeek,
        startMin,
        endMin,
        modePreset,
        isLocked: locked,
        sabbathPolicy:
          skill.category === "sabbath"
            ? "worship_allowed"
            : skill.category === "rest"
              ? "rest_allowed"
              : "protect",
        locationMode: locMode,
        ...(travelBeforeMin > 0 ? { travelBeforeMin } : {}),
        ...(travelAfterMin > 0 ? { travelAfterMin } : {}),
        notes: resolved.adaptedGuidance || skill.summary || "",
        targetAgeBand: ageBand.key,
        completedDates: [],
        version: 1,
        updatedAt: nowIso,
      };
    };

    const overlapsExisting = (dayOfWeek: number, startMin: number, endMin: number) =>
      blocks.some(
        (b) =>
          b.dayOfWeek === dayOfWeek &&
          b.startMin < endMin &&
          b.endMin > startMin
      );

    // 1. Place all user-pinned courses FIRST:
    //    - If exact start time was given, place at that exact time.
    //    - If ONLY days + duration were given (no specific start time!), intelligently find the
    //      cleanest open slot on each chosen day via findSmartOpenSlot (ZERO overlap, ZERO 15:00 stacking!).
    const pinnedWithExactTime = pinnedEntries.filter((e) => e.preferredStartMin !== undefined);
    const pinnedDurationOnly = pinnedEntries.filter((e) => e.preferredStartMin === undefined);

    for (const entry of pinnedWithExactTime) {
      const resolved = resolveCatalogObjectForAge(entry.catalog, age);
      const dur = Math.max(15, entry.durationMin ?? resolved.recommendedDurationMin);
      const uniqueDays = Array.from(new Set(entry.preferredDays || [])).filter(
        (d) => d >= 0 && d <= 6
      );
      for (const dayIdx of uniqueDays) {
        const startMin = entry.preferredStartMin!;
        const endMin = Math.min(22 * 60, startMin + dur);
        if (endMin <= startMin) continue;
        blocks.push(buildFromEntry(entry, dayIdx, startMin, endMin, true));
      }
    }

    // Place Morning/Night routines, Afternoon Nap, and Sabbath anchors BEFORE smart-duration placement
    // so duration-only courses automatically dodge school, nap, night sleep, and Sabbath windows!
    const placeNapIfAllowed = (dayOfWeek: number, preferredStartMin: number): number => {
      if (!napCfg.enabled || !napCfg.days.includes(dayOfWeek)) return preferredStartMin;
      const napEnd = Math.min(17 * 60, preferredStartMin + napCfg.durationMin);
      if (overlapsExisting(dayOfWeek, preferredStartMin, napEnd)) return preferredStartMin;
      blocks.push(
        buildAfternoonNapBlock({
          profileId: profile.id,
          dayOfWeek,
          startMin: preferredStartMin,
          durationMin: napCfg.durationMin,
          modePreset,
          ageBandKey: ageBand.key,
          catalogLookup: byKey,
        })
      );
      return napEnd;
    };

    for (let d = 0; d <= 3; d++) {
      const schoolWin = profile.schoolWindows.find((w) => w.dayOfWeek === d);
      const minNapStart =
        !isHoliday && schoolWin && schoolWin.enabled
          ? Math.max(napCfg.startMin, schoolWin.endMin + 30)
          : napCfg.startMin;
      placeNapIfAllowed(d, minNapStart);
      blocks.push(
        makeBlock(
          d,
          20 * 60 + 30,
          21 * 60,
          "rest",
          `Tidur Malam (${profile.targetSleepHours}j Energi Optimal)`,
          "06-health-wellness",
          "Matikan layar 30m sebelum tidur untuk konsolidasi memori & pertumbuhan",
          false,
          "rest_allowed"
        )
      );
    }

    const friLimit = profile.sabbathEnabled
      ? Math.max(14 * 60 + 30, sabbathWin.prepStartMin)
      : 18 * 60;
    const friWin = profile.schoolWindows.find((w) => w.dayOfWeek === 4);
    const friNapStart =
      !isHoliday && friWin && friWin.enabled
        ? Math.max(12 * 60 + 15, friWin.endMin + 30)
        : Math.min(napCfg.startMin, 12 * 60 + 30);
    if (friNapStart + napCfg.durationMin <= friLimit - 30) {
      placeNapIfAllowed(4, friNapStart);
    }
    placeNapIfAllowed(6, napCfg.startMin);

    if (profile.sabbathEnabled) {
      blocks.push(
        makeBlock(
          4,
          sabbathWin.fridaySunsetMin,
          sabbathWin.fridaySunsetMin + 60,
          "sabbath",
          "Sunset: Ibadah Pembukaan Sabat",
          "05-emotional-intelligence",
          "Ibadah keluarga menyambut hari Sabat",
          true,
          "worship_allowed"
        ),
        makeBlock(
          5,
          8 * 60 + 30,
          12 * 60,
          "sabbath",
          "Sekolah Sabat & Kebaktian Advent",
          null,
          "Ibadah Sabat & persekutuan",
          true,
          "worship_allowed"
        ),
        makeBlock(
          5,
          14 * 60,
          16 * 60 + 30,
          "sabbath",
          "Istirahat Sabat & Alam",
          "06-health-wellness",
          "Pemulihan jiwa, tubuh, dan refleksi syukur",
          false,
          "worship_allowed"
        ),
        makeBlock(
          5,
          Math.max(16 * 60, sabbathWin.saturdaySunsetMin - 30),
          sabbathWin.saturdaySunsetMin + 15,
          "sabbath",
          "Sunset: Penutupan Sabat",
          null,
          "Ibadah tutup Sabat",
          true,
          "worship_allowed"
        )
      );
    }

    // 2. Now smart-place pinned-day courses that gave ONLY duration (no specific start time!)
    for (const entry of pinnedDurationOnly) {
      const resolved = resolveCatalogObjectForAge(entry.catalog, age);
      const dur = Math.max(15, entry.durationMin ?? resolved.recommendedDurationMin);
      const uniqueDays = Array.from(new Set(entry.preferredDays || [])).filter(
        (d) => d >= 0 && d <= 6
      );
      for (const dayIdx of uniqueDays) {
        const slot = findSmartOpenSlot({
          dayOfWeek: dayIdx,
          durationMin: dur,
          category: entry.catalog.category,
          existingBlocks: blocks,
          profile,
          modePreset,
          sabbathWin,
        });
        if (slot) {
          blocks.push(buildFromEntry(entry, dayIdx, slot.startMin, slot.endMin, false));
        }
      }
    }

    // 3. Smartly distribute unpinned flexPool items (duration-only, no day/time specified)
    //    across balanced days using findSmartOpenSlot (strict exact durationMin, 0 overlaps, max 1x/day!)
    if (rotationPool.length > 0) {
      const flexDays = profile.sabbathEnabled ? [0, 1, 2, 3, 4, 6] : [0, 1, 2, 3, 4, 5, 6];
      const placedFlexOnDay = new Map<number, Set<string>>();
      let cursor = 0;

      // Target up to 2 balanced flex sessions per Mon-Thu/Sun and 1 on Fri
      for (const dayIdx of flexDays) {
        const targetSlots = dayIdx === 4 ? 1 : 2;
        const usedToday = placedFlexOnDay.get(dayIdx) ?? new Set<string>();
        for (let s = 0; s < targetSlots; s++) {
          let chosen: SelectedWizardSkill | null = null;
          for (let attempt = 0; attempt < rotationPool.length; attempt++) {
            const candidate = rotationPool[(cursor + attempt) % rotationPool.length];
            if (!usedToday.has(candidate.catalog.id)) {
              chosen = candidate;
              cursor = (cursor + attempt + 1) % rotationPool.length;
              break;
            }
          }
          if (!chosen) break;

          const resolved = resolveCatalogObjectForAge(chosen.catalog, age);
          const dur = Math.max(15, chosen.durationMin ?? resolved.recommendedDurationMin);
          const slot = findSmartOpenSlot({
            dayOfWeek: dayIdx,
            durationMin: dur,
            category: chosen.catalog.category,
            existingBlocks: blocks,
            profile,
            modePreset,
            sabbathWin,
          });
          if (slot) {
            usedToday.add(chosen.catalog.id);
            placedFlexOnDay.set(dayIdx, usedToday);
            blocks.push(buildFromEntry(chosen, dayIdx, slot.startMin, slot.endMin, false));
          }
        }
      }
    }

    return autoSequenceSameDayOverlaps(blocks, modePreset, {
      sabbathEndLimitByDay: profile.sabbathEnabled
        ? { [profile.sabbathStartDow]: sabbathWin.prepStartMin }
        : undefined,
      nowIso,
    }).resolvedBlocks;
  }

  // Core rotating priority tracks on Mon–Thu (0..3) covering all 6 priority skill clusters
  const monThuRotations: { slug: string; cat: ScheduleCategory; title: string }[] = [
    { slug: "02-ai-ml-learning", cat: "ai_tech", title: "Literasi AI, Logika & Coding Socratic" },
    { slug: "06-financial-literacy", cat: "finance_biz", title: "Literasi Keuangan & Kewirausahaan" },
    { slug: "06-athletics-sports", cat: "sports", title: "Olahraga / Badminton" },
    { slug: "05-communication-skills", cat: "communication", title: "Komunikasi, Storytelling & Presentasi 5m" },
  ];

  const monThuEvening: { slug: string; cat: ScheduleCategory; title: string }[] = [
    { slug: "00-learning-how-to-learn", cat: "learning_meta", title: "Active Recall & Spaced Repetition" },
    { slug: "05-negotiation-persuasion", cat: "communication", title: "Negosiasi Win-Win, Empati & Sosial" },
    { slug: "02-music-arts", cat: "music", title: "Piano Relaksasi (30m)" },
    { slug: "06-creativity-innovation", cat: "learning_meta", title: "Berpikir Kritis & Inovasi SCAMPER" },
  ];

  for (let d = 0; d <= 3; d++) {
    let afterLunch = d === 2 ? 13 * 60 + 45 : 14 * 60;
    if (napCfg.enabled && napCfg.days.includes(d)) {
      const schoolWin = profile.schoolWindows.find((w) => w.dayOfWeek === d);
      const napStart =
        !isHoliday && schoolWin && schoolWin.enabled
          ? Math.max(napCfg.startMin, schoolWin.endMin + 30)
          : napCfg.startMin;
      const napBlock = buildAfternoonNapBlock({
        profileId: profile.id,
        dayOfWeek: d,
        startMin: napStart,
        durationMin: napCfg.durationMin,
        modePreset,
        ageBandKey: ageBand.key,
        catalogLookup: byKey,
      });
      blocks.push(napBlock);
      afterLunch = Math.max(afterLunch, napBlock.endMin + (d === 2 ? 0 : 15));
    }
    blocks.push(
      makeBlock(
        d,
        afterLunch,
        afterLunch + studyDur,
        "math",
        `Matematika (${studyDur}m)`,
        "01-k12-mathematics",
        "Active Recall & latihan logika kuantitatif",
        true
      )
    );

    if (d !== 2) {
      const musicStart = afterLunch + studyDur + 15;
      blocks.push(
        makeBlock(
          d,
          musicStart,
          musicStart + 30,
          "music",
          "Piano & Musik (30m)",
          "02-music-arts",
          "Teknik tangga nada, ritme & deliberate practice",
          true
        )
      );

      const rot = monThuRotations[d];
      const slotStart = 15 * 60 + 45;
      if (isExam) {
        blocks.push(
          makeBlock(
            d,
            slotStart,
            slotStart + 45,
            "learning_meta",
            "Active Recall & Spaced Review Ujian",
            "00-learning-how-to-learn",
            "Tutup buku, jelaskan ulang & cek celah pemahaman"
          )
        );
      } else {
        blocks.push(
          makeBlock(d, slotStart, slotStart + studyDur, rot.cat, rot.title, rot.slug, "")
        );
      }

      const eve = monThuEvening[d];
      blocks.push(
        makeBlock(d, 19 * 60, 19 * 60 + 30, eve.cat, eve.title, eve.slug, "")
      );
    } else {
      // Wednesday afternoon Badminton + evening Piano recovery
      blocks.push(
        makeBlock(
          2,
          15 * 60,
          18 * 60,
          "sports",
          "Badminton (15:00–18:00)",
          "06-athletics-sports",
          "Footwork, akurasi & sportivitas",
          true
        ),
        makeBlock(
          2,
          19 * 60 + 15,
          19 * 60 + 45,
          "music",
          "Piano Relaksasi (30m)",
          "02-music-arts",
          "Latihan ringan & pola ritme",
          true
        )
      );
    }

    blocks.push(
      makeBlock(
        d,
        20 * 60 + 30,
        21 * 60,
        "rest",
        `Tidur Malam (${profile.targetSleepHours}j Energi Optimal)`,
        "06-health-wellness",
        "Matikan layar 30m sebelum tidur untuk konsolidasi memori & pertumbuhan",
        false,
        "rest_allowed"
      )
    );
  }

  // Friday (4): Afternoon Nap + Early study + Badminton (triggers Sabbath guard if near sunset) + Sabbath Opening
  if (napCfg.enabled && napCfg.days.includes(4)) {
    blocks.push(
      buildAfternoonNapBlock({
        profileId: profile.id,
        dayOfWeek: 4,
        startMin: 12 * 60 + 15,
        durationMin: Math.min(napCfg.durationMin, 45),
        modePreset,
        ageBandKey: ageBand.key,
        catalogLookup: byKey,
      })
    );
  }
  blocks.push(
    makeBlock(
      4,
      13 * 60 + 15,
      13 * 60 + 15 + studyDur,
      "math",
      `Matematika (${studyDur}m)`,
      "01-k12-mathematics",
      "",
      true
    ),
    makeBlock(4, 14 * 60, 14 * 60 + 30, "music", "Piano (30m)", "02-music-arts", "", true),
    makeBlock(
      4,
      15 * 60,
      18 * 60,
      "sports",
      "Badminton (15:00–18:00)",
      "06-athletics-sports",
      "Sesuaikan selesai sebelum persiapan Sabat",
      true
    )
  );

  if (profile.sabbathEnabled) {
    blocks.push(
      makeBlock(
        4,
        sabbathWin.fridaySunsetMin,
        sabbathWin.fridaySunsetMin + 60,
        "sabbath",
        "Sunset: Ibadah Pembukaan Sabat",
        "05-emotional-intelligence",
        "Ibadah keluarga menyambut hari Sabat",
        true,
        "worship_allowed"
      ),
      makeBlock(
        5,
        8 * 60 + 30,
        12 * 60,
        "sabbath",
        "Sekolah Sabat & Kebaktian Advent",
        null,
        "Ibadah Sabat & persekutuan",
        true,
        "worship_allowed"
      ),
      makeBlock(
        5,
        14 * 60,
        16 * 60 + 30,
        "sabbath",
        "Istirahat Sabat & Alam",
        "06-health-wellness",
        "Pemulihan jiwa, tubuh, dan refleksi syukur",
        false,
        "worship_allowed"
      ),
      makeBlock(
        5,
        Math.max(16 * 60, sabbathWin.saturdaySunsetMin - 30),
        sabbathWin.saturdaySunsetMin + 15,
        "sabbath",
        "Sunset: Penutupan Sabat",
        null,
        "Ibadah tutup Sabat",
        true,
        "worship_allowed"
      ),
      makeBlock(
        5,
        sabbathWin.saturdaySunsetMin + 30,
        20 * 60,
        "play",
        "Kebersamaan Keluarga & Bahasa Inggris Santai",
        "05-social-intelligence",
        "Setelah Sabat selesai",
        false,
        "protect"
      )
    );
  }

  // Sunday (6): Swimming + Afternoon Nap + Math + Piano + English + Weekly Leverage & Innovation Review
  if (napCfg.enabled && napCfg.days.includes(6)) {
    blocks.push(
      buildAfternoonNapBlock({
        profileId: profile.id,
        dayOfWeek: 6,
        startMin: napCfg.startMin,
        durationMin: napCfg.durationMin,
        modePreset,
        ageBandKey: ageBand.key,
        catalogLookup: byKey,
      })
    );
  }
  blocks.push(
    makeBlock(
      6,
      9 * 60,
      11 * 60,
      "sports",
      "Berenang (09:00–11:00)",
      "06-athletics-sports",
      "Daya tahan & teknik gaya renang",
      true
    ),
    makeBlock(
      6,
      14 * 60,
      14 * 60 + studyDur,
      "math",
      `Matematika Eksplorasi (${studyDur}m)`,
      "01-k12-mathematics",
      "",
      true
    ),
    makeBlock(
      6,
      14 * 60 + studyDur + 15,
      14 * 60 + studyDur + 45,
      "music",
      "Piano Kreatif (30m)",
      "02-music-arts",
      "",
      true
    ),
    makeBlock(
      6,
      16 * 60,
      16 * 60 + 30,
      "communication",
      "Bahasa Inggris & Presentasi 5 Menit",
      "01-k12-languages",
      "Ceritakan proyek atau ilmu baru minggu ini selama 5 menit",
      false
    ),
    makeBlock(
      6,
      16 * 60 + 45,
      17 * 60 + 30,
      "finance_biz",
      "Review Mingguan, 4-Pos Keuangan & Inovasi",
      "06-entrepreneurship-leverage",
      "Evaluasi tabungan/investasi/persepuluhan & 1 ide solusi masalah minggu ini",
      false
    )
  );

  return autoSequenceSameDayOverlaps(blocks, modePreset, {
    sabbathEndLimitByDay: profile.sabbathEnabled
      ? { [profile.sabbathStartDow]: sabbathWin.prepStartMin }
      : undefined,
    nowIso,
  }).resolvedBlocks;
}

/**
 * Dynamically re-adapt all existing non-deleted schedule blocks to a new learner age
 * (updates targetAgeBand, age-appropriate guidance notes, and recommended duration for flexible blocks).
 */
export function adaptBlocksToLearnerAge(
  blocks: ScheduleBlock[],
  catalogLookup: Map<string, ScheduleCatalogObject>,
  targetAge: number
): ScheduleBlock[] {
  const ageBand = getAgeBandForAge(targetAge);
  const nowIso = new Date().toISOString();

  const byKey = new Map<string, ScheduleCatalogObject>();
  for (const obj of catalogLookup.values()) {
    byKey.set(obj.id, obj);
    if (obj.catalogKey) byKey.set(obj.catalogKey, obj);
    if (obj.objectKind === "skill") byKey.set(`skill:${obj.slug}`, obj);
  }

  return blocks.map((block) => {
    if (block.deletedAt) return block;
    const matched =
      (block.catalogObjectId ? byKey.get(block.catalogObjectId) : undefined) ??
      (block.skillSlug ? byKey.get(`skill:${block.skillSlug}`) : undefined);
    if (!matched) {
      return {
        ...block,
        targetAgeBand: ageBand.key,
        version: block.version + 1,
        updatedAt: nowIso,
      };
    }

    const resolved = resolveCatalogObjectForAge(matched, targetAge);
    const shouldScaleDuration =
      !block.isLocked &&
      block.category !== "sports" &&
      block.category !== "school" &&
      block.category !== "sabbath" &&
      block.category !== "rest";

    const nextEndMin = shouldScaleDuration
      ? Math.min(1439, block.startMin + resolved.recommendedDurationMin)
      : block.endMin;

    return {
      ...block,
      endMin: nextEndMin,
      notes: resolved.adaptedGuidance,
      targetAgeBand: ageBand.key,
      version: block.version + 1,
      updatedAt: nowIso,
    };
  });
}
