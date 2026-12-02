import type { Skill } from "@/types/skill";
import type {
  AgeBandKey,
  ScheduleCatalogObject,
  ScheduleCategory,
} from "@/types/schedule";
import { getBandBounds } from "./age-progression";
import { registerBilingualTitle } from "./bilingual-translate";
import { deterministicUlid, generateUlid } from "./ulid";

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "your", "you",
  "are", "how", "what", "when", "who", "use", "using", "dan", "yang", "untuk",
  "dengan", "dari", "pada", "atau", "akan", "bisa", "dalam", "cara",
]);

/**
 * Bilingual (Indonesian + English) search keyword enrichment per canonical skill slug
 * so every priority skill & sub-concept is instantly discoverable in both languages.
 */
const SKILL_SEARCH_SYNONYMS: Record<string, string[]> = {
  "00-learning-how-to-learn": [
    "cara belajar cepat", "meta-skill", "active recall", "spaced repetition",
    "feynman", "leitner", "tutup buku", "jelaskan ulang", "memori", "fokus",
  ],
  "00-tutor-persona": [
    "tutor socratic", "mentor ai", "karakter belajar", "petunjuk", "motivasi",
  ],
  "01-k12-mathematics": [
    "matematika", "logika kuantitatif", "pecahan", "perkalian", "aljabar",
    "geometri", "probabilitas", "olimpiade",
  ],
  "01-k12-languages": [
    "bahasa inggris", "english", "membaca", "menulis", "storytelling", "vocabulary",
    "presentasi", "bilingual",
  ],
  "01-k12-sciences": [
    "sains", "ipa", "fisika", "kimia", "biologi", "eksperimen",
  ],
  "01-k12-humanities": [
    "ips", "sejarah", "geografi", "ppkn", "wawasan dunia",
  ],
  "01-k12-exam-systems": [
    "ujian", "sekolah", "persiapan ujian", "tryout", "snbt", "sat",
  ],
  "02-ai-ml-learning": [
    "literasi ai", "3 layers of ai literacy", "socratic tutor", "prompt engineering",
    "scratch", "python", "machine learning", "llm", "produk digital", "leverage",
  ],
  "02-music-arts": [
    "piano", "musik", "seni", "pola", "tangga nada", "deliberate practice",
    "ritme", "kreativitas",
  ],
  "02-business-economics-tutor": [
    "bisnis", "ekonomi", "kewirausahaan", "eksperimen bisnis mini", "modal",
    "biaya", "untung", "profit", "unit economics", "miliarder",
  ],
  "04-tech-career": [
    "coding", "scratch", "python", "logika pemrograman", "produk digital",
    "software engineering", "karir teknologi", "leverage",
  ],
  "04-fullstack-webapp": [
    "pembuatan produk digital", "aplikasi web", "fullstack", "coding", "software",
    "leverage", "saas", "nextjs", "react", "pwa", "offline",
  ],
  "05-communication-skills": [
    "komunikasi", "storytelling", "presentasi 5 menit", "public speaking",
    "meyakinkan tim", "pitching", "membangun tim",
  ],
  "05-negotiation-persuasion": [
    "negosiasi", "persuasi", "win-win", "solusi menang-menang", "batna", "kesepakatan",
  ],
  "05-emotional-intelligence": [
    "empati", "kecerdasan emosi", "eq", "regulasi emosi", "resilience", "mental bangkit",
  ],
  "05-social-intelligence": [
    "kecerdasan sosial", "relasi", "kerja tim", "kolaborasi", "kebutuhan orang lain",
    "kepemimpinan",
  ],
  "05-cross-cultural": [
    "lintas budaya", "global", "etika internasional", "bahasa budaya",
  ],
  "06-athletics-sports": [
    "olahraga", "badminton", "bulutangkis", "berenang", "renang", "stamina",
    "footwork", "daya tahan fisik", "resilience",
  ],
  "06-creativity-innovation": [
    "inovasi", "kreativitas", "scamper", "1 masalah per minggu", "solusi kreatif",
    "design thinking", "ide produk",
  ],
  "06-critical-thinking": [
    "berpikir kritis", "logika", "verifikasi fakta", "bias kognitif", "first principles",
  ],
  "06-financial-literacy": [
    "literasi keuangan", "compound interest", "bunga majemuk", "persepuluhan",
    "berbagi", "tabungan", "investasi", "belanja", "aset vs liabilitas", "uang saku",
  ],
  "06-entrepreneurship-leverage": [
    "kewirausahaan", "miliarder", "leverage", "compound interest", "eksperimen bisnis mini",
    "modal biaya untung", "persepuluhan", "aset", "startup", "produk skala besar",
  ],
  "06-health-wellness": [
    "manajemen energi", "kesehatan", "tidur 9 jam", "istirahat", "nutrisi",
    "sabat", "pemulihan otak", "energi",
  ],
};

/**
 * Generate normalized prefix + whole-word search tokens for O(log N) IndexedDB multiEntry lookup.
 */
export function tokenizeSearchText(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const tokens = new Set<string>();
  for (const word of words) {
    tokens.add(word);
    // Add prefixes (len 2..6) so substring/prefix search works via IDBKeyRange without full-table scan
    const maxPref = Math.min(word.length, 6);
    for (let len = 2; len < maxPref; len++) {
      tokens.add(word.slice(0, len));
    }
    if (tokens.size >= 80) break;
  }
  return Array.from(tokens);
}

/**
 * Accurately classify skill category using slug-first priority + word-boundary matching
 * (fixes false matches like "system" matching "stem").
 */
export function inferCategoryFromSkill(slug: string, text: string): ScheduleCategory {
  const lowSlug = slug.toLowerCase();

  // 1. Deterministic slug-first rules
  if (lowSlug.includes("learning-how-to-learn") || lowSlug.includes("tutor-persona") || lowSlug.includes("critical") || lowSlug.includes("creativity")) {
    return "learning_meta";
  }
  if (lowSlug.includes("math") || lowSlug.includes("stem") || lowSlug.includes("data-analysis-stats")) {
    return "math";
  }
  if (lowSlug.includes("music") || lowSlug.includes("arts-design")) {
    return "music";
  }
  if (lowSlug.includes("athletics") || lowSlug.includes("sports")) {
    return "sports";
  }
  if (lowSlug.includes("ai-ml") || lowSlug.includes("fullstack") || lowSlug.includes("tech-career")) {
    return "ai_tech";
  }
  if (
    lowSlug.includes("financial") ||
    lowSlug.includes("entrepreneur") ||
    lowSlug.includes("business") ||
    lowSlug.includes("finance") ||
    lowSlug.includes("consulting")
  ) {
    return "finance_biz";
  }
  if (
    lowSlug.includes("communication") ||
    lowSlug.includes("languages") ||
    lowSlug.includes("negotiation") ||
    lowSlug.includes("social") ||
    lowSlug.includes("emotional") ||
    lowSlug.includes("cross-cultural") ||
    lowSlug.includes("interview")
  ) {
    return "communication";
  }
  if (lowSlug.includes("health") || lowSlug.includes("wellness") || lowSlug.includes("medical")) {
    return "wellness";
  }
  if (
    lowSlug.includes("k12") ||
    lowSlug.includes("exam") ||
    lowSlug.includes("university") ||
    lowSlug.includes("academic") ||
    lowSlug.includes("research") ||
    lowSlug.includes("literature") ||
    lowSlug.includes("civil-service") ||
    lowSlug.includes("humanities")
  ) {
    return "school";
  }

  // 2. Word-boundary text fallback for custom objects
  const lowText = text.toLowerCase();
  if (/\b(math|matematika|algebra|calculus|statistics|stem)\b/.test(lowText)) return "math";
  if (/\b(piano|music|musik|arts|design)\b/.test(lowText)) return "music";
  if (/\b(badminton|swim|renang|berenang|sport|olahraga|athletics)\b/.test(lowText)) return "sports";
  if (/\b(ai|ml|coding|python|scratch|software|fullstack|webapp)\b/.test(lowText)) return "ai_tech";
  if (/\b(finance|financial|keuangan|bisnis|business|entrepreneur|invest|investasi|compound)\b/.test(lowText)) return "finance_biz";
  if (/\b(communication|komunikasi|english|inggris|negotiation|negosiasi|empathy|empati|storytelling)\b/.test(lowText)) return "communication";
  if (/\b(health|wellness|tidur|sleep|energy|nutrisi|medis)\b/.test(lowText)) return "wellness";
  return "learning_meta";
}

function defaultAgeRangeForPhase(phase: number): { minAge: number; maxAge: number; ageBandKey: AgeBandKey } {
  // Every skill in the tree is now designed with 5-band progressive age concepts (6-9 through 19+),
  // so learners of any age can discover age-adapted versions cleanly.
  if (phase === 1) return { minAge: 6, maxAge: 18, ageBandKey: "all" };
  return { minAge: 6, maxAge: 99, ageBandKey: "all" };
}

function parseMarkdownBulletItems(section: string): { title: string; summary: string }[] {
  const items: { title: string; summary: string }[] = [];
  for (const rawLine of section.split("\n")) {
    const line = rawLine.trim();
    if (!line.startsWith("- ")) continue;
    const body = line.slice(2).trim();
    const boldMatch = /^\*\*([^*]+)\*\*\s*(?:(?:[—–:]|\s-\s)\s*)?(.*)$/.exec(body);
    if (boldMatch) {
      items.push({
        title: boldMatch[1].trim(),
        summary: (boldMatch[2] || boldMatch[1]).trim(),
      });
    } else if (body.length > 6) {
      // Split ONLY on spaced dashes/em-dashes or colons — NEVER mid-word hyphens like SM-2 or Self-Determination
      const parts = body.split(/(?:\s+[—–-]\s+|:\s+)/);
      const cleanTitle = parts[0].trim();
      items.push({
        title: cleanTitle.length <= 84 ? cleanTitle : `${cleanTitle.slice(0, 81).trim()}…`,
        summary: body,
      });
    }
  }
  return items;
}

function parseInstructionHeadings(section: string): { title: string; summary: string }[] {
  const results: { title: string; summary: string }[] = [];
  const lines = section.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^#{3,4}\s+(.+)$/.exec(lines[i].trim());
    if (!m) continue;
    const title = m[1].replace(/\*\*/g, "").trim();
    if (
      title.toLowerCase().includes("core behavior") ||
      title.toLowerCase().includes("core principles") ||
      title.toLowerCase().includes("progress tracking") ||
      title.toLowerCase().includes("what not to do")
    ) {
      continue;
    }
    const snippetLines: string[] = [];
    for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
      const next = lines[j].trim();
      if (next.startsWith("#")) break;
      if (next) snippetLines.push(next.replace(/\*\*/g, ""));
    }
    results.push({
      title,
      summary: snippetLines.join(" ").slice(0, 220) || title,
    });
  }
  return results;
}

function parseAgeProgressionLines(
  section?: string
): Partial<Record<Exclude<AgeBandKey, "all">, string>> {
  const guidance: Partial<Record<Exclude<AgeBandKey, "all">, string>> = {};
  if (!section) return guidance;

  const bandPatterns: Array<{ key: Exclude<AgeBandKey, "all">; pattern: RegExp }> = [
    { key: "6-9", pattern: /\b6\s*[-–]\s*9\b/ },
    { key: "10-12", pattern: /\b10\s*[-–]\s*12\b/ },
    { key: "13-15", pattern: /\b13\s*[-–]\s*15\b/ },
    { key: "16-18", pattern: /\b16\s*[-–]\s*18\b/ },
    { key: "19+", pattern: /\b19\s*(?:[-–]\s*25)?\+/ },
  ];

  for (const rawLine of section.split("\n")) {
    const line = rawLine.trim();
    if (!line.startsWith("- ")) continue;
    for (const { key, pattern } of bandPatterns) {
      if (pattern.test(line)) {
        const clean = line
          .replace(/^-\s*\*\*[^*]+\*\*\s*:?\s*/, "")
          .replace(/^-\s*/, "")
          .trim();
        guidance[key] = clean;
      }
    }
  }
  return guidance;
}

/**
 * Dynamically expand a parsed Skill into searchable Schedule Catalog Objects
 * with deterministic 26-char ULID PKs ordered cleanly by (kind tier, phase).
 */
export function buildCatalogObjectsFromSkill(
  skill: Skill,
  nowIso: string = new Date().toISOString()
): ScheduleCatalogObject[] {
  const objects: ScheduleCatalogObject[] = [];
  const category = inferCategoryFromSkill(skill.slug, `${skill.title} ${skill.description}`);
  const ageRange = defaultAgeRangeForPhase(skill.phase);
  const ageGuidance = parseAgeProgressionLines(skill.ageProgression);
  const synonyms = SKILL_SEARCH_SYNONYMS[skill.slug] ?? [];
  const keywordBlob = synonyms.join(" ");
  const sabbathAllowed =
    category === "wellness" ||
    skill.slug.includes("music") ||
    skill.slug.includes("emotional") ||
    skill.slug.includes("health");

  const makeEntry = (
    catalogKey: string,
    kindTier: number,
    entry: Omit<ScheduleCatalogObject, "id" | "catalogKey" | "tokens" | "searchKeywords">
  ): ScheduleCatalogObject => {
    // Deterministic monotonic timestamp bucket ensures O(1) keyset browse shows Skills -> Age Milestones -> Modules -> Methodologies
    const orderBucketMs = 1700000000000 + kindTier * 10000000 + skill.phase * 100000;
    const id = deterministicUlid(catalogKey, orderBucketMs);
    const searchKeywords = [keywordBlob, ...entry.tags].filter(Boolean).join(" ");
    const tokens = tokenizeSearchText(
      `${entry.title} ${entry.summary} ${entry.parentSkillSlug} ${searchKeywords}`
    );
    return {
      ...entry,
      id,
      catalogKey,
      searchKeywords,
      tokens,
    };
  };

  // 1. Root Skill Object (Tier 0)
  objects.push(
    makeEntry(`skill:${skill.slug}`, 0, {
      slug: skill.slug,
      parentSkillSlug: skill.slug,
      phase: skill.phase,
      objectKind: "skill",
      title: skill.title,
      summary: skill.description.slice(0, 280),
      category,
      ...ageRange,
      defaultDurationMin: 30,
      sabbathAllowed,
      tags: Array.from(new Set([skill.slug, `phase-${skill.phase}`, category, ...synonyms.slice(0, 6)])),
      ageGuidance: Object.keys(ageGuidance).length > 0 ? ageGuidance : undefined,
      version: 1,
      updatedAt: nowIso,
    })
  );

  // 2. Explicit Age-Band Milestone Objects (Tier 1)
  for (const [bandKey, desc] of Object.entries(ageGuidance)) {
    const typedKey = bandKey as Exclude<AgeBandKey, "all">;
    const bounds = getBandBounds(typedKey);
    objects.push(
      makeEntry(`age:${skill.slug}:${typedKey}`, 1, {
        slug: `${skill.slug}-age-${typedKey}`,
        parentSkillSlug: skill.slug,
        phase: skill.phase,
        objectKind: "age_milestone",
        title: `${skill.title} [${typedKey} thn]`,
        summary: desc || "",
        category,
        minAge: bounds.minAge,
        maxAge: bounds.maxAge,
        ageBandKey: typedKey,
        defaultDurationMin: 30,
        sabbathAllowed,
        tags: [skill.slug, `age-${typedKey}`, category, ...synonyms.slice(0, 3)],
        ageGuidance: { [typedKey]: desc },
        version: 1,
        updatedAt: nowIso,
      })
    );
  }

  // 3. Instruction Module Elements (Tier 2)
  const modules = parseInstructionHeadings(skill.instructions);
  modules.forEach((mod, idx) => {
    objects.push(
      makeEntry(`mod:${skill.slug}:${idx}`, 2, {
        slug: `${skill.slug}-mod-${idx}`,
        parentSkillSlug: skill.slug,
        phase: skill.phase,
        objectKind: "module",
        title: `${mod.title} — ${skill.title}`,
        summary: mod.summary,
        category,
        ...ageRange,
        defaultDurationMin: 30,
        sabbathAllowed,
        tags: [skill.slug, "module", category, ...synonyms.slice(0, 3)],
        ageGuidance: Object.keys(ageGuidance).length > 0 ? ageGuidance : undefined,
        version: 1,
        updatedAt: nowIso,
      })
    );
  });

  // 4. Methodology Elements (Tier 3)
  const methItems = parseMarkdownBulletItems(skill.methodology);
  methItems.forEach((item, idx) => {
    objects.push(
      makeEntry(`meth:${skill.slug}:${idx}`, 3, {
        slug: `${skill.slug}-meth-${idx}`,
        parentSkillSlug: skill.slug,
        phase: skill.phase,
        objectKind: "methodology",
        title: `${item.title} (${skill.title})`,
        summary: item.summary.slice(0, 240),
        category,
        ...ageRange,
        defaultDurationMin: 25,
        sabbathAllowed,
        tags: [skill.slug, "methodology", category, ...synonyms.slice(0, 3)],
        ageGuidance: Object.keys(ageGuidance).length > 0 ? ageGuidance : undefined,
        version: 1,
        updatedAt: nowIso,
      })
    );
  });

  return objects;
}

/**
 * Create a brand-new dynamic custom Schedule Catalog Object at runtime with a fresh ULID PK (zero hardcode).
 */
export function createCustomCatalogObject(input: {
  title: string;
  i18nTitles?: { id: string; en: string };
  summary: string;
  parentSkillSlug?: string;
  phase?: number;
  category: ScheduleCategory;
  minAge?: number;
  maxAge?: number;
  defaultDurationMin?: number;
  sabbathAllowed?: boolean;
  tags?: string[];
  ageGuidance?: Partial<Record<Exclude<AgeBandKey, "all">, string>>;
}): ScheduleCatalogObject {
  const nowIso = new Date().toISOString();
  const cleanSlug =
    input.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "custom-skill";

  const minAge = input.minAge ?? 6;
  const maxAge = input.maxAge ?? 99;
  const extraTags = input.tags ?? [];
  const id = generateUlid();

  const bilingualTitles = input.i18nTitles
    ? {
        id: input.i18nTitles.id.trim() || input.title.trim(),
        en: input.i18nTitles.en.trim() || input.title.trim(),
      }
    : undefined;
  if (bilingualTitles) {
    registerBilingualTitle(bilingualTitles.id, bilingualTitles.en);
  }

  const bilingualSearchChunk = bilingualTitles
    ? `${bilingualTitles.id} ${bilingualTitles.en}`
    : "";
  const searchKeywords = ["custom", input.category, bilingualSearchChunk, ...extraTags]
    .filter(Boolean)
    .join(" ");

  return {
    id,
    catalogKey: `custom:${cleanSlug}:${id}`,
    slug: cleanSlug,
    parentSkillSlug: input.parentSkillSlug || "custom",
    phase: input.phase ?? 6,
    objectKind: "custom",
    title: input.title.trim(),
    i18nTitles: bilingualTitles,
    summary: input.summary.trim() || input.title.trim(),
    category: input.category,
    minAge,
    maxAge,
    ageBandKey: "all",
    defaultDurationMin: input.defaultDurationMin ?? 30,
    sabbathAllowed: input.sabbathAllowed ?? false,
    tags: ["custom", input.category, ...extraTags],
    searchKeywords,
    tokens: tokenizeSearchText(`${input.title} ${bilingualSearchChunk} ${input.summary} ${searchKeywords}`),
    ageGuidance: input.ageGuidance,
    isCustom: true,
    version: 1,
    updatedAt: nowIso,
  };
}
