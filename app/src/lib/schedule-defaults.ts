import type {
  LearnerProfile,
  ScheduleBlock,
  ScheduleCatalogObject,
  ScheduleCategory,
  SchoolWindowRule,
  SelectedWizardSkill,
} from "@/types/schedule";
import {
  calculateAgeYears,
  getAgeBandForAge,
  resolveCatalogObjectForAge,
} from "./age-progression";
import { computeWeeklySabbathWindow } from "./sunset-sabbath";
import { deterministicUlid, generateUlid } from "./ulid";

export const DEFAULT_PROFILE_ID = deterministicUlid("profile:default-learner", 1700000000000);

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
  selectedSkills?: Array<ScheduleCatalogObject | SelectedWizardSkill>
): ScheduleBlock[] {
  const age = calculateAgeYears(profile.birthDate, referenceDate);
  const ageBand = getAgeBandForAge(age);
  const sabbathWin = computeWeeklySabbathWindow(referenceDate, profile);
  const nowIso = new Date().toISOString();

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
    if (!isHoliday && schoolWin && schoolWin.enabled && !isSabbathDay) {
      blocks.push(
        makeBlock(
          d,
          schoolWin.startMin,
          schoolWin.endMin,
          "school",
          `${schoolWin.label} · ${ageBand.gradeLabel}`,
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
    const normalized: SelectedWizardSkill[] = selectedSkills.map((item) =>
      "catalog" in item ? item : { catalog: item }
    );

    const pinnedEntries = normalized.filter(
      (x) => x.preferredDays && x.preferredDays.length > 0
    );
    const flexPool = normalized.filter(
      (x) => !x.preferredDays || x.preferredDays.length === 0
    );
    const rotationPool = flexPool.length > 0 ? flexPool : normalized;

    const buildFromEntry = (
      entry: SelectedWizardSkill,
      dayOfWeek: number,
      startMin: number,
      endMin: number,
      locked: boolean
    ): ScheduleBlock => {
      const skill = entry.catalog;
      const resolved = resolveCatalogObjectForAge(skill, age);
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
        sabbathPolicy: skill.category === "sabbath" ? "worship_allowed" : "protect",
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

    // 1. Place all user-pinned custom courses / skills first (e.g. "Les Berenang" Sun 09:00–11:00)
    for (const entry of pinnedEntries) {
      const resolved = resolveCatalogObjectForAge(entry.catalog, age);
      const dur = Math.max(20, entry.durationMin ?? resolved.recommendedDurationMin);
      for (const dayIdx of entry.preferredDays || []) {
        const startMin =
          entry.preferredStartMin !== undefined
            ? entry.preferredStartMin
            : dayIdx === 6
              ? 9 * 60
              : 15 * 60;
        const endMin = Math.min(22 * 60, startMin + dur);
        blocks.push(buildFromEntry(entry, dayIdx, startMin, endMin, true));
      }
    }

    // 2. Fill remaining open afternoon/evening/weekend slots round-robin without overlapping pinned courses
    let cursor = 0;
    const placeFlexIfOpen = (dayOfWeek: number, startMin: number, maxEndMin: number) => {
      const entry = rotationPool[cursor % rotationPool.length];
      const resolved = resolveCatalogObjectForAge(entry.catalog, age);
      const desiredDur = entry.durationMin ?? resolved.recommendedDurationMin;
      const dur = Math.min(Math.max(25, desiredDur), Math.max(25, maxEndMin - startMin));
      const endMin = startMin + dur;
      if (overlapsExisting(dayOfWeek, startMin, endMin)) return startMin + dur;
      cursor++;
      blocks.push(buildFromEntry(entry, dayOfWeek, startMin, endMin, false));
      return endMin;
    };

    // Mon–Thu (0..3)
    for (let d = 0; d <= 3; d++) {
      const schoolWin = profile.schoolWindows.find((w) => w.dayOfWeek === d);
      const afternoonStart =
        !isHoliday && schoolWin && schoolWin.enabled
          ? Math.max(13 * 60 + 45, schoolWin.endMin + 75)
          : 14 * 60;
      const end1 = placeFlexIfOpen(d, afternoonStart, afternoonStart + 60);
      const slot2Start = end1 + 20;
      placeFlexIfOpen(d, slot2Start, Math.min(18 * 60, slot2Start + 60));
      placeFlexIfOpen(d, 19 * 60, 20 * 60);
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

    // Friday (4): Pre-sunset safe slots capped strictly before Sabbath prep
    const friLimit = profile.sabbathEnabled
      ? Math.max(14 * 60 + 30, sabbathWin.prepStartMin)
      : 18 * 60;
    const fri1End = placeFlexIfOpen(4, 13 * 60 + 15, Math.min(friLimit, 14 * 60 + 30));
    if (fri1End + 45 <= friLimit) {
      placeFlexIfOpen(4, fri1End + 15, friLimit);
    }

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
    } else {
      placeFlexIfOpen(5, 9 * 60 + 30, 11 * 60);
      placeFlexIfOpen(5, 14 * 60, 15 * 60 + 30);
    }

    // Sunday (6)
    placeFlexIfOpen(6, 9 * 60 + 30, 11 * 60);
    placeFlexIfOpen(6, 14 * 60, 15 * 60 + 15);
    placeFlexIfOpen(6, 15 * 60 + 45, 17 * 60);
    return blocks;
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
    const afterLunch = d === 2 ? 13 * 60 + 45 : 14 * 60;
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

  // Friday (4): Early study + Badminton (triggers Sabbath guard if near sunset) + Sabbath Opening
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

  // Sunday (6): Swimming + Math + Piano + English + Weekly Leverage & Innovation Review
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

  return blocks;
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
