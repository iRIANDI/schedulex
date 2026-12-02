/**
 * Tier-1 Bilingual (Indonesian <-> English) Course & Activity Auto-Translate Engine.
 * Layer 1: Curated local dictionary (instant, offline-ready)
 * Layer 2: /api/translate (Google Translate server bridge)
 * Layer 3: Smart prefix/pattern fallback (never returns empty)
 */

const EXACT_PAIRS: Array<[string, string]> = [
  ["Les Berenang", "Swimming Lesson"],
  ["Latihan Berenang", "Swimming Practice"],
  ["Berenang", "Swimming"],
  ["Renang", "Swimming"],
  ["Les Piano", "Piano Lesson"],
  ["Les Piano Privat", "Private Piano Lesson"],
  ["Latihan Piano", "Piano Practice"],
  ["Les Biola", "Violin Lesson"],
  ["Les Gitar", "Guitar Lesson"],
  ["Les Drum", "Drum Lesson"],
  ["Les Vokal", "Vocal Lesson"],
  ["Les Musik", "Music Lesson"],
  ["Paduan Suara", "Choir Practice"],
  ["Les Badminton", "Badminton Lesson"],
  ["Latihan Badminton", "Badminton Practice"],
  ["Klub Badminton", "Badminton Club"],
  ["Les Bulutangkis", "Badminton Lesson"],
  ["Sepak Bola", "Soccer Practice"],
  ["Latihan Sepak Bola", "Soccer Practice"],
  ["Klub Basket", "Basketball Club"],
  ["Latihan Basket", "Basketball Practice"],
  ["Basket", "Basketball"],
  ["Les Balet", "Ballet Class"],
  ["Balet", "Ballet"],
  ["Les Taekwondo", "Taekwondo Class"],
  ["Taekwondo", "Taekwondo"],
  ["Les Karate", "Karate Class"],
  ["Karate", "Karate"],
  ["Klub Catur", "Chess Club"],
  ["Les Catur", "Chess Lesson"],
  ["Les Panahan", "Archery Lesson"],
  ["Les Bahasa Inggris", "English Class"],
  ["Les Inggris", "English Class"],
  ["Les Bahasa Mandarin", "Mandarin Class"],
  ["Les Mandarin", "Mandarin Class"],
  ["Les Bahasa Jepang", "Japanese Class"],
  ["Les Bahasa Korea", "Korean Class"],
  ["Les Matematika", "Math Tutoring"],
  ["Les IPA", "Science Tutoring"],
  ["Les Fisika", "Physics Tutoring"],
  ["Les Kimia", "Chemistry Tutoring"],
  ["Les Coding", "Coding Class"],
  ["Les Robotik", "Robotics Class"],
  ["Klub Robotik", "Robotics Club"],
  ["Les Menggambar", "Drawing Class"],
  ["Les Melukis", "Painting Class"],
  ["Les Seni", "Art Class"],
  ["Les Menari", "Dance Class"],
  ["Bimbingan Belajar", "Tutoring Session"],
  ["Bimbel", "Tutoring Session"],
  ["Pendalaman Alkitab", "Bible Study"],
  ["Sekolah Minggu", "Sunday School"],
  ["Ibadah Keluarga", "Family Worship"],
  ["Membaca Buku", "Book Reading"],
  ["Olahraga Pagi", "Morning Exercise"],
  ["Lari Pagi", "Morning Jogging"],
  ["Bersepeda", "Cycling"],
  ["Tidur Siang", "Afternoon Nap"],
  ["Tidur Siang & Pemulihan Energi", "Afternoon Nap & Power Rest"],
  ["Makan Siang", "Lunch"],
  ["Makan Siang & Istirahat", "Lunch & Rest"],
  ["Makan Malam", "Family Dinner"],
  ["Mandi Sore", "Afternoon Shower"],
  ["Doa Pagi & Sarapan", "Morning Prayer & Breakfast"],
];

import { ULTIMATE_GLOBAL_BILINGUAL_PAIRS } from "./ultimate-global-catalog-seed";

const ID_TO_EN = new Map<string, string>();
const EN_TO_ID = new Map<string, string>();
for (const [idStr, enStr] of [...EXACT_PAIRS, ...ULTIMATE_GLOBAL_BILINGUAL_PAIRS]) {
  ID_TO_EN.set(idStr.toLowerCase(), enStr);
  EN_TO_ID.set(enStr.toLowerCase(), idStr);
}

const WORD_ID_EN: Record<string, string> = {
  berenang: "Swimming",
  renang: "Swimming",
  piano: "Piano",
  biola: "Violin",
  gitar: "Guitar",
  vokal: "Vocal",
  menyanyi: "Singing",
  musik: "Music",
  matematika: "Math",
  inggris: "English",
  mandarin: "Mandarin",
  jepang: "Japanese",
  korea: "Korean",
  bahasa: "Language",
  menggambar: "Drawing",
  melukis: "Painting",
  menari: "Dance",
  robotik: "Robotics",
  pemrograman: "Coding",
  coding: "Coding",
  catur: "Chess",
  panahan: "Archery",
  tenis: "Tennis",
  badminton: "Badminton",
  bulutangkis: "Badminton",
  basket: "Basketball",
  sepakbola: "Soccer",
  fisika: "Physics",
  kimia: "Chemistry",
  biologi: "Biology",
  sains: "Science",
  privat: "Private",
  dasar: "Basic",
  lanjutan: "Advanced",
  anak: "Kids",
};

const WORD_EN_ID: Record<string, string> = {
  swimming: "Berenang",
  swim: "Berenang",
  piano: "Piano",
  violin: "Biola",
  guitar: "Gitar",
  vocal: "Vokal",
  singing: "Menyanyi",
  music: "Musik",
  math: "Matematika",
  mathematics: "Matematika",
  english: "Bahasa Inggris",
  mandarin: "Mandarin",
  chinese: "Mandarin",
  japanese: "Bahasa Jepang",
  korean: "Bahasa Korea",
  drawing: "Menggambar",
  painting: "Melukis",
  art: "Seni",
  dance: "Menari",
  ballet: "Balet",
  robotics: "Robotik",
  coding: "Coding",
  programming: "Pemrograman",
  chess: "Catur",
  archery: "Panahan",
  tennis: "Tenis",
  badminton: "Badminton",
  basketball: "Basket",
  soccer: "Sepak Bola",
  football: "Sepak Bola",
  physics: "Fisika",
  chemistry: "Kimia",
  biology: "Biologi",
  science: "Sains",
  private: "Privat",
  basic: "Dasar",
  advanced: "Lanjutan",
  kids: "Anak",
};

function titleCase(str: string): string {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Synchronous local dictionary & heuristic translator.
 * When `exactOnly` is true, returns null if not found in curated pairs (so server can call Google Translate).
 */
export function instantLocalTranslate(
  text: string,
  from: "id" | "en",
  to: "id" | "en",
  exactOnly: boolean = false
): string | null {
  const clean = text.trim();
  if (!clean || from === to) return clean;

  const lower = clean.toLowerCase();
  if (from === "id" && to === "en") {
    const exact = ID_TO_EN.get(lower);
    if (exact) return exact;
    if (exactOnly) return null;

    // Smart prefix rules: "Les X" -> "X Lesson", "Kelas X" -> "X Class", "Klub X" -> "X Club", "Latihan X" -> "X Practice"
    const m = /^(les|kelas|klub|latihan|kursus)\s+(.+)$/i.exec(clean);
    if (m) {
      const prefix = m[1].toLowerCase();
      const restWords = m[2]
        .trim()
        .split(/\s+/)
        .map((w) => WORD_ID_EN[w.toLowerCase()] ?? w)
        .join(" ");
      const suffix =
        prefix === "klub"
          ? "Club"
          : prefix === "kelas"
            ? "Class"
            : prefix === "latihan"
              ? "Practice"
              : "Lesson";
      return `${titleCase(restWords)} ${suffix}`;
    }
    return clean;
  }

  if (from === "en" && to === "id") {
    const exact = EN_TO_ID.get(lower);
    if (exact) return exact;
    if (exactOnly) return null;

    const m = /^(.+?)\s+(lesson|lessons|class|classes|club|practice|tutoring|course)$/i.exec(clean);
    if (m) {
      const restWords = m[1]
        .trim()
        .split(/\s+/)
        .map((w) => WORD_EN_ID[w.toLowerCase()] ?? w)
        .join(" ");
      const suffix = m[2].toLowerCase();
      const prefix =
        suffix === "club"
          ? "Klub"
          : suffix === "practice"
            ? "Latihan"
            : suffix.startsWith("class")
              ? "Kelas"
              : "Les";
      return `${prefix} ${titleCase(restWords)}`;
    }
    return clean;
  }

  return clean;
}

/**
 * Full async Tier-1 Auto-Translate (ID <-> EN).
 * Uses curated dictionary first, then live /api/translate (Google Translate), then offline heuristic.
 */
export async function autoTranslateTier1(
  text: string,
  from: "id" | "en",
  to: "id" | "en"
): Promise<{ translated: string; engine: string }> {
  const clean = text.trim();
  if (!clean || from === to) {
    return { translated: clean, engine: "passthrough" };
  }

  const exact = instantLocalTranslate(clean, from, to, true);
  if (exact) {
    return { translated: exact, engine: "curated-dictionary" };
  }

  try {
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clean, from, to }),
    });
    if (res.ok) {
      const data = (await res.json()) as { translated?: string; engine?: string };
      if (data.translated?.trim()) {
        return { translated: data.translated.trim(), engine: data.engine || "api" };
      }
    }
  } catch {
    // Offline fallback below
  }

  return {
    translated: instantLocalTranslate(clean, from, to, false) || clean,
    engine: "offline-heuristic",
  };
}

// Persistent client bilingual title registry so custom courses translate seamlessly across /id and /en
const STORAGE_KEY = "schedulex:bilingual-titles-v1";
const memoryPairs = new Map<string, { id: string; en: string }>();

function loadRegistry(): Record<string, { id: string; en: string }> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, { id: string; en: string }>;
  } catch {
    return {};
  }
}

export function registerBilingualTitle(idTitle: string, enTitle: string): void {
  const cleanId = idTitle.trim();
  const cleanEn = enTitle.trim();
  if (!cleanId || !cleanEn) return;
  const pair = { id: cleanId, en: cleanEn };
  memoryPairs.set(cleanId.toLowerCase(), pair);
  memoryPairs.set(cleanEn.toLowerCase(), pair);

  if (typeof window !== "undefined") {
    try {
      const reg = loadRegistry();
      reg[cleanId.toLowerCase()] = pair;
      reg[cleanEn.toLowerCase()] = pair;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reg));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function lookupBilingualTitle(
  rawTitle: string,
  locale: string,
  explicit?: { id?: string; en?: string }
): string | null {
  const target: "id" | "en" = locale === "id" ? "id" : "en";
  const key = rawTitle.trim().toLowerCase();
  if (!key) return null;

  if (explicit) {
    const idLow = explicit.id?.trim().toLowerCase() ?? "";
    const enLow = explicit.en?.trim().toLowerCase() ?? "";
    // Guard against stale i18nTitles after a user manually renames a block's objectTitle
    if (key === idLow || key === enLow) {
      const pick = target === "id" ? explicit.id : explicit.en;
      if (pick && pick.trim()) return pick.trim();
    }
  }

  const mem = memoryPairs.get(key);
  if (mem) return mem[target];

  const reg = loadRegistry();
  const stored = reg[key];
  if (stored) {
    memoryPairs.set(key, stored);
    return stored[target];
  }

  // Also check curated exact course pairs so "Les Berenang" automatically renders "Swimming Lesson" on /en!
  if (target === "en") {
    const hit = ID_TO_EN.get(key);
    if (hit) return hit;
  } else {
    const hit = EN_TO_ID.get(key);
    if (hit) return hit;
  }

  return null;
}
