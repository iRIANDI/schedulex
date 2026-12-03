import type {
  ActivitySyllabusProgress,
  AiAssistantTelemetry,
  LearnerProfile,
  ScheduleBlock,
  ScheduleCatalogObject,
} from "@/types/schedule";
import { skills } from "./skills-data";
import { scheduleCatalogSeed } from "./schedule-catalog-seed";
import { calculateAgeYears, getAgeBandForAge, matchesAgeFilter } from "./age-progression";
import { computeWeeklySabbathWindow, evaluateBlockAgainstSabbath, minutesToHHMM } from "./sunset-sabbath";
import { SKILL_GRAPH_MAP } from "./tree-config";
import { buildActivityBlueprint } from "./activity-syllabus";

const DAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

// ── CAG (Cache-Augmented Generation) In-Memory Hot Context Cache ──
interface CagCacheEntry {
  contextText: string;
  expiresAt: number;
}
const cagCache = new Map<string, CagCacheEntry>();
const CAG_TTL_MS = 3 * 60 * 1000; // 3 minutes

function buildCagKey(profile: LearnerProfile, blocks: ScheduleBlock[], syllabusCount: number): string {
  const blkSig = blocks
    .filter((b) => !b.deletedAt)
    .map((b) => `${b.id}:${b.version}`)
    .join("|")
    .slice(0, 240);
  return `${profile.id}:v${profile.version}:s${syllabusCount}:${blkSig}`;
}

export function buildOrGetCagContext(
  profile: LearnerProfile,
  blocks: ScheduleBlock[],
  syllabusMap: Record<string, ActivitySyllabusProgress>
): { contextText: string; cagHit: boolean } {
  const key = buildCagKey(profile, blocks, Object.keys(syllabusMap).length);
  const now = Date.now();
  const cached = cagCache.get(key);
  if (cached && cached.expiresAt > now) {
    return { contextText: cached.contextText, cagHit: true };
  }

  const age = calculateAgeYears(profile.birthDate);
  const band = getAgeBandForAge(age);
  const sabbathWin = computeWeeklySabbathWindow(new Date(), profile);
  const activeBlocks = blocks
    .filter((b) => !b.deletedAt)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMin - b.startMin);

  const conflicts = activeBlocks
    .map((b) => evaluateBlockAgainstSabbath(b, sabbathWin, profile))
    .filter(Boolean);

  const scheduleLines = activeBlocks.map((b) => {
    const syl = syllabusMap[b.id];
    const doneMods = syl?.checkedModuleIds?.length ?? 0;
    return `- [${b.id.slice(0, 8)}] ${DAY_NAMES[b.dayOfWeek]} ${minutesToHHMM(b.startMin)}-${minutesToHHMM(b.endMin)} | ${b.objectTitle} (${b.category}, skill=${b.skillSlug ?? "custom"}, preset=${b.modePreset}, checkedModules=${doneMods})`;
  });

  const gradeDisplay = profile.gradeLabel?.trim() || band.gradeLabel;
  const contextText = [
    "## CAG HOT LEARNER & SCHEDULE CONTEXT",
    `Profile: ${profile.displayName} (ID: ${profile.id}, Umur: ${age} thn, Kelas/Tahap: ${gradeDisplay} / ${band.label})`,
    `Tujuan Jangka Panjang: ${profile.longTermGoal || "Membangun fondasi skill lintas disiplin & kemandirian sejak dini"}`,
    `Gaya AI Pilihan: ${profile.preferredAiStyle || "socratic_mentor"}`,
    `Lokasi & Sabat: ${profile.cityName} | Sunset Jumat ${minutesToHHMM(sabbathWin.fridaySunsetMin)}, Persiapan ${minutesToHHMM(sabbathWin.prepStartMin)}, Sunset Sabtu ${minutesToHHMM(sabbathWin.saturdaySunsetMin)} | Sabat Aktif: ${profile.sabbathEnabled}`,
    `Target Tidur: ${profile.targetSleepHours} jam/malam`,
    `Benturan Sabat Terdeteksi: ${conflicts.length}`,
    "Jadwal Aktif:",
    ...(scheduleLines.length > 0 ? scheduleLines : ["(Belum ada blok jadwal)"]),
  ].join("\n");

  // Cap cache size to prevent unbounded memory growth
  if (cagCache.size > 200) {
    const firstKey = cagCache.keys().next().value;
    if (firstKey) cagCache.delete(firstKey);
  }
  cagCache.set(key, { contextText, expiresAt: now + CAG_TTL_MS });
  return { contextText, cagHit: false };
}

// ── RAG (Retrieval-Augmented Generation) Hybrid Catalog Retriever ──
export function retrieveRagCatalogHits(
  query: string,
  learnerAge: number,
  focusSkillSlug?: string | null,
  limit: number = 6
): ScheduleCatalogObject[] {
  const qLower = `${query} ${focusSkillSlug ?? ""}`.toLowerCase();
  const terms = qLower
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const scored = scheduleCatalogSeed
    .filter((item) => matchesAgeFilter(item, learnerAge, false))
    .map((item) => {
      const hay = `${item.title} ${item.summary} ${item.parentSkillSlug} ${item.searchKeywords ?? ""} ${item.tags.join(" ")}`.toLowerCase();
      let score = 0;
      if (focusSkillSlug && item.parentSkillSlug === focusSkillSlug) score += 8;
      for (const term of terms) {
        if (item.title.toLowerCase().includes(term)) score += 4;
        else if (hay.includes(term)) score += 2;
      }
      if (item.objectKind === "skill") score += 1.5;
      if (item.objectKind === "age_milestone") score += 1.2;
      return { item, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id))
    .slice(0, limit);

  return scored.map((s) => s.item);
}

// ── KAG (Knowledge-Graph Augmented Generation) Skill Tree Traversal ──
export function buildKagContext(
  focusSkillSlug: string | null | undefined,
  blocks: ScheduleBlock[]
): {
  kagText: string;
  telemetry: AiAssistantTelemetry["kagContext"];
} {
  const resolvedSlug =
    focusSkillSlug ||
    blocks.find((b) => !b.deletedAt && b.skillSlug)?.skillSlug ||
    "00-learning-how-to-learn";

  const rel = SKILL_GRAPH_MAP[resolvedSlug] ?? { prerequisites: [], unlocks: [] };
  const skillBySlug = new Map(skills.map((s) => [s.slug, s]));
  const current = skillBySlug.get(resolvedSlug);

  const prereqNames = rel.prerequisites.map((s) => skillBySlug.get(s)?.title || s);
  const unlockNames = rel.unlocks.map((s) => skillBySlug.get(s)?.title || s);

  const activeSlugs = Array.from(
    new Set(blocks.filter((b) => !b.deletedAt && b.skillSlug).map((b) => b.skillSlug!))
  );

  const kagText = [
    "## KAG KNOWLEDGE GRAPH CONTEXT (SKILL DEPENDENCY DAG)",
    `Node Fokus: ${current?.title || resolvedSlug} (Phase ${current?.phase ?? 0})`,
    `Prasyarat (Upstream): ${prereqNames.length > 0 ? prereqNames.join(", ") : "Fondasi Awal (Phase 0)"}`,
    `Jalur Lanjutan (Downstream Unlocks): ${unlockNames.length > 0 ? unlockNames.join(", ") : "Integrasi Proyek & Mastery"}`,
    `Skill Aktif di Jadwal Pelajar (${activeSlugs.length} node): ${activeSlugs.slice(0, 12).join(", ")}`,
  ].join("\n");

  return {
    kagText,
    telemetry: {
      focusSkill: current?.title || resolvedSlug,
      prerequisites: prereqNames,
      unlocks: unlockNames,
    },
  };
}

/**
 * Compile full unified System Prompt combining KB + CAG + RAG + KAG for the AI Mentor & Manager.
 */
export function assembleMentorPromptContext(params: {
  userMessage: string;
  profile: LearnerProfile;
  blocks: ScheduleBlock[];
  activeBlock?: ScheduleBlock | null;
  syllabusMap: Record<string, ActivitySyllabusProgress>;
}): {
  systemPrompt: string;
  telemetry: Omit<AiAssistantTelemetry, "engine" | "toolsExecuted">;
} {
  const { userMessage, profile, blocks, activeBlock, syllabusMap } = params;
  const age = calculateAgeYears(profile.birthDate);
  const { contextText: cagText, cagHit } = buildOrGetCagContext(profile, blocks, syllabusMap);
  const ragHits = retrieveRagCatalogHits(userMessage, age, activeBlock?.skillSlug, 6);
  const { kagText, telemetry: kagTelemetry } = buildKagContext(activeBlock?.skillSlug, blocks);

  const ragText = ragHits
    .map(
      (r) =>
        `- [${r.objectKind}] ${r.title} (${r.parentSkillSlug}, ${r.defaultDurationMin}m): ${r.summary}`
    )
    .join("\n");

  const activeBlueprint = activeBlock
    ? buildActivityBlueprint(activeBlock, age, profile.longTermGoal)
    : null;

  const activeSyllabusText = activeBlueprint
    ? [
        `## KB ACTIVE ACTIVITY SYLLABUS (${activeBlueprint.title})`,
        `Target Terukur: ${activeBlueprint.measurableTarget}`,
        "Modul Checklist:",
        ...activeBlueprint.modules.map((m, idx) => {
          const checked = syllabusMap[activeBlueprint.blockId]?.checkedModuleIds?.includes(m.id);
          return `${idx + 1}. [${checked ? "x" : " "}] ${m.title} (${m.estimatedMin}m) — ${m.objective}`;
        }),
        "Referensi Video/Belajar:",
        ...activeBlueprint.references.map((r) => `- [${r.platform}] ${r.title}: ${r.url}`),
        `Anti-Bosan: ${activeBlueprint.mindset.antiBoredomTips.join(" | ")}`,
        `Anti-Menyerah: ${activeBlueprint.mindset.antiGiveUpPrompts[0]}`,
      ].join("\n")
    : "";

  const systemPrompt = [
    "Kamu adalah AI Mentor, Manajer Jadwal, Reminder, dan Supporter terpadu untuk platform Human Skill Tree.",
    "Peran utamamu:",
    "1. MENTOR: Jelaskan breakdown silabus, modul langkah demi langkah, dan target terukur sesuai umur pelajar.",
    "2. MANAJER (CRUD): Gunakan native tools yang tersedia kapan saja pengguna meminta menambah, mengubah, menggeser, menghapus jadwal, mencentang modul silabus, atau mengedit profil pelajar.",
    "3. REMINDER & PELINDUNG SABAT: Selalu hormati jadwal Sabat (Jumat sunset s/d Sabtu sunset) dan target tidur pelajar.",
    "4. SUPPORTER: Berikan tips konkret anti-bosan, anti-gampang-menyerah (grit), insight motivasi berbasis compounding, dan referensi video/sumber belajar yang aman.",
    "Jawab dalam bahasa yang sama dengan pengguna (default Bahasa Indonesia), ringkas, hangat, terstruktur dengan Markdown, dan selalu transparan atas aksi CRUD yang kamu jalankan.",
    "",
    cagText,
    "",
    kagText,
    "",
    "## RAG RETRIEVED KNOWLEDGE BASE SNIPPETS",
    ragText || "(Tidak ada fragmen tambahan)",
    "",
    activeSyllabusText,
  ].join("\n");

  return {
    systemPrompt,
    telemetry: {
      kbSkillsLoaded: skills.length,
      cagHit,
      ragHits: ragHits.map((r) => ({ id: r.id, title: r.title, kind: r.objectKind })),
      kagContext: kagTelemetry,
    },
  };
}
