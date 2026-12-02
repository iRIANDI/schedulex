import type {
  AgeBandConfig,
  AgeBandKey,
  ResolvedCatalogObject,
  ScheduleCatalogObject,
} from "@/types/schedule";
import { localizeAgeBand } from "./schedule-i18n";

export const AGE_BANDS: AgeBandConfig[] = [
  {
    key: "6-9",
    label: "6–9 Tahun",
    gradeLabel: "SD Awal–Tengah (Kelas 1–4)",
    minAge: 6,
    maxAge: 9,
    bloomStage: "Konkret, Bermain Terstruktur & Kebiasaan Dasar",
    recommendedSessionMin: 30,
    focusGuidance:
      "Gunakan contoh nyata, permainan/Scratch, active recall lisan 5 menit, dan sesi pendek 25–30 menit.",
  },
  {
    key: "10-12",
    label: "10–12 Tahun",
    gradeLabel: "SD Akhir (Kelas 5–6) & Persiapan SMP",
    minAge: 10,
    maxAge: 12,
    bloomStage: "Aplikasi Terpandu & Proyek Mini Mandiri",
    recommendedSessionMin: 40,
    focusGuidance:
      "Mulai Python/web dasar, pencatatan untung-rugi sederhana, presentasi 5 menit, dan refleksi kesalahan.",
  },
  {
    key: "13-15",
    label: "13–15 Tahun",
    gradeLabel: "SMP (Kelas 7–9)",
    minAge: 13,
    maxAge: 15,
    bloomStage: "Analisis Sistem, Proyek Digital & Kepemimpinan",
    recommendedSessionMin: 50,
    focusGuidance:
      "Bangun proyek nyata dengan AI Socratic co-pilot, simulasi investasi majemuk, debat/negosiasi BATNA, dan manajemen proyek.",
  },
  {
    key: "16-18",
    label: "16–18 Tahun",
    gradeLabel: "SMA & Persiapan Universitas/Venture",
    minAge: 16,
    maxAge: 18,
    bloomStage: "Evaluasi Kritis, MVP Produk & Kompetisi Nasional/Global",
    recommendedSessionMin: 60,
    focusGuidance:
      "Rilis produk/riset nyata, analisis unit economics, persiapan olimpiade/portofolio global, dan kepemimpinan tim.",
  },
  {
    key: "19+",
    label: "19–25+ Tahun",
    gradeLabel: "Universitas, Riset & Builder Skala Global",
    minAge: 19,
    maxAge: 99,
    bloomStage: "Kreasi Skala Besar, Leverage Modal/AI & Mentoring",
    recommendedSessionMin: 75,
    focusGuidance:
      "Skalakan sistem distribusi, alokasi modal, riset mendalam, negosiasi lintas budaya, dan membimbing generasi berikutnya.",
  },
];

const BAND_BY_KEY: Record<Exclude<AgeBandKey, "all">, AgeBandConfig> =
  Object.fromEntries(AGE_BANDS.map((b) => [b.key, b])) as Record<
    Exclude<AgeBandKey, "all">,
    AgeBandConfig
  >;

/**
 * Dynamically calculate chronological age in whole years from an ISO birthDate (YYYY-MM-DD).
 * Falls back cleanly if birthDate is malformed.
 */
export function calculateAgeYears(
  birthDateIso: string,
  referenceDate: Date = new Date()
): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDateIso.trim());
  if (!match) return 9;
  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]) - 1;
  const birthDay = Number(match[3]);

  let age = referenceDate.getFullYear() - birthYear;
  const monthDiff = referenceDate.getMonth() - birthMonth;
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getDate() < birthDay)
  ) {
    age--;
  }
  return Math.max(4, Math.min(99, age));
}

export function getAgeBandForAge(age: number): AgeBandConfig {
  for (const band of AGE_BANDS) {
    if (age >= band.minAge && age <= band.maxAge) {
      return band;
    }
  }
  return age < AGE_BANDS[0].minAge
    ? AGE_BANDS[0]
    : AGE_BANDS[AGE_BANDS.length - 1];
}

export function getNextAgeBand(
  currentKey: Exclude<AgeBandKey, "all">
): AgeBandConfig | null {
  const idx = AGE_BANDS.findIndex((b) => b.key === currentKey);
  if (idx < 0 || idx + 1 >= AGE_BANDS.length) return null;
  return AGE_BANDS[idx + 1];
}

/**
 * Dynamically adapt ANY catalog object (Skill, Methodology, Module, or Custom)
 * to the learner's current age without hardcoding per-user rules.
 */
export function resolveCatalogObjectForAge(
  item: ScheduleCatalogObject,
  age: number,
  locale: string = "en"
): ResolvedCatalogObject {
  const activeBand = getAgeBandForAge(age);
  const nextBand = getNextAgeBand(activeBand.key);
  const locActive = localizeAgeBand(activeBand.key, locale);
  const locNext = nextBand ? localizeAgeBand(nextBand.key, locale) : null;
  const isId = locale === "id";

  const explicitGuidance = item.ageGuidance?.[activeBand.key];
  const adaptedGuidance =
    explicitGuidance ||
    (isId
      ? `${locActive.bloomStage}: Terapkan "${item.title}" sesuai tahap ${locActive.gradeLabel} — ${locActive.focusGuidance}`
      : `${locActive.bloomStage}: Apply "${item.title}" for ${locActive.gradeLabel} — ${locActive.focusGuidance}`);

  const nextExplicit = nextBand ? item.ageGuidance?.[nextBand.key] : undefined;
  const nextAgePreview =
    nextBand && locNext
      ? `${isId ? "Tahap berikutnya" : "Next stage"} (${locNext.label}): ${
          nextExplicit || `${locNext.bloomStage} (${locNext.gradeLabel})`
        }`
      : null;

  // Scale duration gently upward with age while respecting explicitly configured items
  const baseDur = item.defaultDurationMin || activeBand.recommendedSessionMin;
  const recommendedDurationMin =
    item.objectKind === "skill" || item.objectKind === "module"
      ? Math.max(baseDur, Math.min(90, activeBand.recommendedSessionMin))
      : baseDur;

  return {
    ...item,
    activeAgeBand: activeBand,
    adaptedGuidance,
    nextAgePreview,
    recommendedDurationMin,
  };
}

export function matchesAgeFilter(
  item: Pick<ScheduleCatalogObject, "minAge" | "maxAge">,
  age: number | null | undefined,
  includeAllAges: boolean = false
): boolean {
  if (includeAllAges || age === null || age === undefined) return true;
  return age >= item.minAge && age <= item.maxAge;
}

export function getBandBounds(
  key: AgeBandKey
): { minAge: number; maxAge: number } {
  if (key === "all") return { minAge: 6, maxAge: 99 };
  const band = BAND_BY_KEY[key];
  return band ? { minAge: band.minAge, maxAge: band.maxAge } : { minAge: 6, maxAge: 99 };
}
