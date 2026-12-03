/**
 * Client-safe quiz metadata: education stages, league divisions and schedule-to-skill mapping.
 * No AI SDK and no full skill content, so leaderboard / quiz UIs stay light.
 * quiz-bank-engine.ts re-exports everything here for server code.
 */

import { getSkillIndexEntry } from "./skills-index";
import type { ScheduleCategory } from "@/types/schedule";

export type EducationStage =
  | "tk"
  | "sd_awal"
  | "sd_atas"
  | "smp"
  | "sma"
  | "kuliah"
  | "kerja";

export type LeagueTier =
  | "bronze"
  | "silver"
  | "gold"
  | "sapphire"
  | "emerald"
  | "diamond"
  | "master"
  | "grandmaster";

export interface EducationStageMeta {
  id: EducationStage;
  labelId: string;
  labelEn: string;
  minAge: number;
  maxAge: number;
  curriculumGuideId: string;
  curriculumGuideEn: string;
}

export const EDUCATION_STAGES: EducationStageMeta[] = [
  {
    id: "tk",
    labelId: "TK / PAUD (4–6 thn)",
    labelEn: "Pre-K / Kindergarten (4–6)",
    minAge: 4,
    maxAge: 6,
    curriculumGuideId: "Bahasa sangat sederhana, konkret, berhitung dasar 1-20, pola warna/bentuk, kebiasaan baik & rasa ingin tahu.",
    curriculumGuideEn: "Very simple concrete wording, counting 1-20, colors/shapes/patterns, kindness & curiosity.",
  },
  {
    id: "sd_awal",
    labelId: "SD Kelas 1–3 (7–9 thn)",
    labelEn: "Early Elementary G1–3 (7–9)",
    minAge: 7,
    maxAge: 9,
    curriculumGuideId: "Kurikulum Merdeka SD Awal: penjumlahan/perkalian dasar, cerita pendek, logika sehari-hari, musik/olahraga dasar.",
    curriculumGuideEn: "Early elementary curriculum: basic arithmetic, short reading comprehension, everyday logic & habits.",
  },
  {
    id: "sd_atas",
    labelId: "SD Kelas 4–6 (10–12 thn)",
    labelEn: "Upper Elementary G4–6 (10–12)",
    minAge: 10,
    maxAge: 12,
    curriculumGuideId: "Kurikulum Merdeka SD Atas: pecahan, geometri dasar, eksperimen sains, literasi digital/AI aman, kolaborasi.",
    curriculumGuideEn: "Upper elementary curriculum: fractions, basic geometry, science reasoning, safe AI literacy & teamwork.",
  },
  {
    id: "smp",
    labelId: "SMP Kelas 7–9 (13–15 thn)",
    labelEn: "Middle School G7–9 (13–15)",
    minAge: 13,
    maxAge: 15,
    curriculumGuideId: "Kurikulum SMP: aljabar, penalaran ilmiah, berpikir kritis, presentasi, proyek coding/AI & manajemen waktu remaja.",
    curriculumGuideEn: "Middle school curriculum: algebra, scientific reasoning, critical thinking, coding/AI projects & self-management.",
  },
  {
    id: "sma",
    labelId: "SMA / SMK (16–18 thn)",
    labelEn: "High School G10–12 (16–18)",
    minAge: 16,
    maxAge: 18,
    curriculumGuideId: "Kurikulum SMA/UTBK & Olimpiade: kalkulus/statistika, analisis argumen, riset mini, finansial muda, rekayasa prompt AI.",
    curriculumGuideEn: "High school / Olympiad / SAT-level: statistics, analytical writing, prompt engineering, youth finance & research.",
  },
  {
    id: "kuliah",
    labelId: "Kuliah / Mahasiswa (19–22 thn)",
    labelEn: "University / College (19–22)",
    minAge: 19,
    maxAge: 22,
    curriculumGuideId: "Tingkat Universitas: studi kasus sistem kompleks, metodologi riset, arsitektur perangkat lunak/AI, negosiasi & kepemimpinan.",
    curriculumGuideEn: "University-level case studies, research methodology, systems thinking, AI engineering, economics & leadership.",
  },
  {
    id: "kerja",
    labelId: "Karier & Profesional Muda (23+ thn)",
    labelEn: "Career & Young Professionals (23+)",
    minAge: 23,
    maxAge: 99,
    curriculumGuideId: "Studi kasus dunia kerja & era AI: pengambilan keputusan strategis, produktivitas tinggi, bisnis/finansial, arsitektur AI & eksekusi tim.",
    curriculumGuideEn: "Real-world AI-era career scenarios: strategic trade-offs, leverage, business finance, AI workflows & executive clarity.",
  },
];

export interface LeagueDivisionMeta {
  id: LeagueTier;
  rankIndex: number;
  labelId: string;
  labelEn: string;
  minWeeklyXp: number;
  accentVar: string;
  tintVar: string;
  borderVar: string;
}

export const LEAGUE_DIVISIONS: LeagueDivisionMeta[] = [
  { id: "bronze", rankIndex: 0, labelId: "Perunggu", labelEn: "Bronze", minWeeklyXp: 0, accentVar: "var(--phase-4-accent)", tintVar: "var(--phase-4-tint)", borderVar: "var(--phase-4-border)" },
  { id: "silver", rankIndex: 1, labelId: "Perak", labelEn: "Silver", minWeeklyXp: 400, accentVar: "var(--cat-rest-accent)", tintVar: "var(--cat-rest-bg)", borderVar: "var(--cat-rest-border)" },
  { id: "gold", rankIndex: 2, labelId: "Emas", labelEn: "Gold", minWeeklyXp: 1200, accentVar: "var(--phase-3-accent)", tintVar: "var(--phase-3-tint)", borderVar: "var(--phase-3-border)" },
  { id: "sapphire", rankIndex: 3, labelId: "Safir", labelEn: "Sapphire", minWeeklyXp: 2500, accentVar: "var(--phase-1-accent)", tintVar: "var(--phase-1-tint)", borderVar: "var(--phase-1-border)" },
  { id: "emerald", rankIndex: 4, labelId: "Zamrud", labelEn: "Emerald", minWeeklyXp: 4500, accentVar: "var(--phase-2-accent)", tintVar: "var(--phase-2-tint)", borderVar: "var(--phase-2-border)" },
  { id: "diamond", rankIndex: 5, labelId: "Berlian", labelEn: "Diamond", minWeeklyXp: 7500, accentVar: "var(--cat-ai_tech-accent)", tintVar: "var(--cat-ai_tech-bg)", borderVar: "var(--cat-ai_tech-border)" },
  { id: "master", rankIndex: 6, labelId: "Master", labelEn: "Master", minWeeklyXp: 12000, accentVar: "var(--phase-5-accent)", tintVar: "var(--phase-5-tint)", borderVar: "var(--phase-5-border)" },
  { id: "grandmaster", rankIndex: 7, labelId: "Grandmaster", labelEn: "Grandmaster", minWeeklyXp: 20000, accentVar: "var(--phase-0-accent)", tintVar: "var(--phase-0-tint)", borderVar: "var(--phase-0-border)" },
];

export function inferEducationStageFromAge(age: number): EducationStage {
  if (age <= 6) return "tk";
  if (age <= 9) return "sd_awal";
  if (age <= 12) return "sd_atas";
  if (age <= 15) return "smp";
  if (age <= 18) return "sma";
  if (age <= 22) return "kuliah";
  return "kerja";
}

export function resolveLeagueTierFromXp(weeklyXp: number): LeagueTier {
  let current: LeagueTier = "bronze";
  for (const div of LEAGUE_DIVISIONS) {
    if (weeklyXp >= div.minWeeklyXp) current = div.id;
  }
  return current;
}

export function getCurrentLeagueWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function resolveSkillSlugForScheduleBlock(
  skillSlug?: string | null,
  category?: ScheduleCategory | string,
  title?: string
): string {
  if (skillSlug && getSkillIndexEntry(skillSlug, "en")) return skillSlug;
  const low = (title || "").toLowerCase();
  // Slugs below must exist in skills-index (verified at runtime by the final guard).
  if (/sabat|ibadah|alkitab|karakter|\bdoa\b|etika/.test(low)) return "05-emotional-intelligence";
  if (/piano|musik|music|gitar|biola|vokal|not balok/.test(low)) return "02-music-arts";
  if (/matematika|\bmath|aljabar|kalkulus|olimpiade/.test(low)) return "01-k12-mathematics";
  if (/\bai\b|coding|program|python|\bweb\b|prompt|robot/.test(low)) return "02-ai-ml-learning";
  if (/renang|badminton|futsal|basket|\blari\b|olahraga|\bgym\b|fisik/.test(low)) return "06-athletics-sports";
  if (/inggris|english|mandarin|bahasa|reading|membaca/.test(low)) return "01-k12-languages";
  if (/keuangan|finansial|bisnis|saham|investasi|nabung/.test(low)) return "06-financial-literacy";
  if (/presentasi|debat|komunikasi|public speaking|negosiasi/.test(low)) return "05-communication-skills";
  if (/sains|science|fisika|kimia|biologi/.test(low)) return "01-k12-sciences";

  const catMap: Record<string, string> = {
    math: "01-k12-mathematics",
    music: "02-music-arts",
    sports: "06-athletics-sports",
    ai_tech: "02-ai-ml-learning",
    finance_biz: "06-financial-literacy",
    communication: "05-communication-skills",
    learning_meta: "00-learning-how-to-learn",
    wellness: "06-health-wellness",
    school: "00-learning-how-to-learn",
    sabbath: "05-emotional-intelligence",
    play: "06-creativity-innovation",
    rest: "06-health-wellness",
  };
  const mapped = category ? catMap[category] : undefined;
  if (mapped && getSkillIndexEntry(mapped, "en")) return mapped;
  return "00-learning-how-to-learn";
}
