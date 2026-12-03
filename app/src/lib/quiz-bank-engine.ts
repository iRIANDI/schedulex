/**
 * Skill Tree Question Bank & Weekly Competitive League Engine
 * Supports lazy/on-demand AI generation aligned to curriculum stages (TK -> Kuliah -> Kerja)
 * and difficulty levels 1..10 mapped to SaaS tiers (Lv 1-2 Free, Lv 3-5 Scholar, Lv 6-10 Mastery Pro).
 */

import { generateTextWithFallback } from "./ai-provider-router";
import { getAllSkills, getSkillBySlug } from "./skills";
import { generateUlid } from "./ulid";
import { getRequiredPlanForLevel } from "./rbac";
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
  if (skillSlug && getSkillBySlug(skillSlug, "en")) return skillSlug;
  const low = (title || "").toLowerCase();
  if (/piano|musik|music|gitar|biola|vokal|not balok/.test(low)) return "creative-arts";
  if (/matematika|math|aljabar|kalkulus|olimpiade/.test(low)) return "mathematics-tutor";
  if (/ai|coding|program|python|web|prompt|robot/.test(low)) return "ai-literacy";
  if (/renang|badminton|futsal|basket|lari|olahraga|gym|fisik/.test(low)) return "fitness-nutrition";
  if (/inggris|english|mandarin|bahasa|reading|membaca/.test(low)) return "language-learning";
  if (/keuangan|finansial|bisnis|saham|investasi|nabung/.test(low)) return "financial-literacy";
  if (/presentasi|debat|komunikasi|public speaking|negosiasi/.test(low)) return "communication-rhetoric";
  if (/sabat|ibadah|alkitab|karakter|doa|etika/.test(low)) return "mindfulness-emotion";

  const catMap: Record<string, string> = {
    math: "mathematics-tutor",
    music: "creative-arts",
    sports: "fitness-nutrition",
    ai_tech: "ai-literacy",
    finance_biz: "financial-literacy",
    communication: "communication-rhetoric",
    learning_meta: "learning-how-to-learn",
    wellness: "mindfulness-emotion",
    school: "learning-how-to-learn",
    sabbath: "mindfulness-emotion",
    play: "creative-arts",
    rest: "mindfulness-emotion",
  };
  const mapped = category ? catMap[category] : undefined;
  if (mapped && getSkillBySlug(mapped, "en")) return mapped;
  return getAllSkills("en")[0]?.slug || "learning-how-to-learn";
}

export interface QuizQuestionRecord {
  id: string;
  skillSlug: string;
  category: string;
  educationStage: EducationStage;
  minAge: number;
  maxAge: number;
  difficultyLevel: number;
  requiredPlan: "free" | "basic" | "pro";
  locale: string;
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  timeLimitSec: number;
  pointsBase: number;
  curriculumTag: string;
  source: "ai" | "admin" | "seed";
}

function extractJsonArray(raw: string): unknown[] {
  const cleaned = raw
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("AI response did not contain a valid JSON array");
  }
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed)) throw new Error("Parsed JSON is not an array");
  return parsed;
}

/**
 * Generates curriculum-relevant multiple-choice quiz questions on demand using the active Multi-Provider AI Router.
 */
export async function generateCurriculumQuestionsWithAi(params: {
  skillSlug: string;
  activityTitle?: string;
  category?: string;
  educationStage: EducationStage;
  difficultyLevel: number;
  count: number;
  locale: string;
}): Promise<{
  questions: QuizQuestionRecord[];
  providerUsed: string;
  modelUsed: string;
}> {
  const safeLocale = params.locale === "en" ? "en" : "id";
  const isId = safeLocale === "id";
  const safeCount = Math.min(Math.max(Math.round(params.count), 3), 10);
  const safeLevel = Math.min(Math.max(Math.round(params.difficultyLevel), 1), 10);
  const stageMeta =
    EDUCATION_STAGES.find((s) => s.id === params.educationStage) || EDUCATION_STAGES[2];
  const skill = getSkillBySlug(params.skillSlug, safeLocale) || getSkillBySlug(params.skillSlug, "en");
  const skillTitle = skill?.title || params.activityTitle || params.skillSlug;
  const skillDesc = skill?.description?.slice(0, 360) || "";
  const topicFocus = params.activityTitle
    ? `${params.activityTitle} (Skill Tree: ${skillTitle})`
    : skillTitle;

  const systemPrompt = isId
    ? `Anda adalah Perancang Kurikulum & Pembuat Bank Soal Pilihan Ganda Standar Internasional (Kurikulum Merdeka Indonesia + PISA + Era AI).
Buat tepat ${safeCount} soal pilihan ganda berkualitas tinggi, akurat secara faktual, menarik, menantang sesuai level, dan 100% dalam Bahasa Indonesia alami.
ATURAN KETAT:
- Kembalikan HANYA JSON Array valid tanpa teks pembuka/penutup.
- Setiap objek wajib memiliki field:
  "questionText": string (pertanyaan jelas & kontekstual),
  "options": [string, string, string, string] (TEPAT 4 pilihan jawaban berbeda dan masuk akal),
  "correctIndex": number (0, 1, 2, atau 3 — acak posisinya agar tidak selalu 0),
  "explanation": string (penjelasan singkat 1-2 kalimat kenapa jawaban benar),
  "timeLimitSec": number (antara 15 sampai 35 detik sesuai kompleksitas),
  "curriculumTag": string (label topik kurikulum singkat, maks 40 karakter).`
    : `You are an elite Curriculum Designer & Assessment Author creating accurate, engaging multiple-choice questions.
Produce exactly ${safeCount} high-quality multiple-choice questions in crisp English.
STRICT OUTPUT RULES:
- Return ONLY a valid JSON array with zero prose outside JSON.
- Every item must contain:
  "questionText": string,
  "options": [string, string, string, string] (EXACTLY 4 distinct plausible options),
  "correctIndex": number (0..3, varied across questions),
  "explanation": string (concise 1-2 sentence rationale),
  "timeLimitSec": number (15..35),
  "curriculumTag": string (short topic tag <= 40 chars).`;

  const userPrompt = isId
    ? `Topik / Jadwal: ${topicFocus}
Deskripsi Skill: ${skillDesc}
Jenjang Pendidikan: ${stageMeta.labelId} (Usia ${stageMeta.minAge}–${stageMeta.maxAge} tahun)
Panduan Kurikulum Jenjang: ${stageMeta.curriculumGuideId}
Tingkat Kesulitan: Level ${safeLevel} dari 10 (${safeLevel <= 2 ? "Dasar/Fondasi" : safeLevel <= 5 ? "Menengah/Penerapan" : "Mahir/Analisis & Studi Kasus Era AI"})
Jumlah Soal: ${safeCount}
Pastikan setiap soal relevan langsung dengan topik "${topicFocus}" dan usia ${stageMeta.minAge}–${stageMeta.maxAge} tahun.`
    : `Topic / Schedule: ${topicFocus}
Skill Context: ${skillDesc}
Education Stage: ${stageMeta.labelEn} (Ages ${stageMeta.minAge}–${stageMeta.maxAge})
Curriculum Guidance: ${stageMeta.curriculumGuideEn}
Difficulty Level: ${safeLevel}/10 (${safeLevel <= 2 ? "Foundational" : safeLevel <= 5 ? "Applied Intermediate" : "Advanced Mastery & AI-Era Case Study"})
Count: ${safeCount}`;

  const aiResult = await generateTextWithFallback({
    system: systemPrompt,
    prompt: userPrompt,
    temperature: 0.6,
    maxOutputTokens: 2800,
    abortSignal: AbortSignal.timeout(25_000),
  });

  const rawItems = extractJsonArray(aiResult.result.text);
  const requiredPlan = getRequiredPlanForLevel(safeLevel);
  const questions: QuizQuestionRecord[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const qText = String(obj.questionText || obj.question || "").trim();
    const rawOpts = Array.isArray(obj.options)
      ? obj.options.map((x) => String(x || "").trim()).filter(Boolean)
      : [];
    const correctIdx = Number(obj.correctIndex ?? obj.correct_index ?? 0);
    if (qText.length < 6 || rawOpts.length < 4 || Number.isNaN(correctIdx) || correctIdx < 0 || correctIdx > 3) {
      continue;
    }
    const timeLimit = Math.min(Math.max(Math.round(Number(obj.timeLimitSec || 20)), 10), 60);
    questions.push({
      id: generateUlid(),
      skillSlug: params.skillSlug,
      category: params.category || "learning_meta",
      educationStage: stageMeta.id,
      minAge: stageMeta.minAge,
      maxAge: stageMeta.maxAge,
      difficultyLevel: safeLevel,
      requiredPlan,
      locale: safeLocale,
      questionText: qText.slice(0, 600),
      options: rawOpts.slice(0, 4).map((o) => o.slice(0, 220)),
      correctIndex: correctIdx,
      explanation: String(obj.explanation || "").trim().slice(0, 500),
      timeLimitSec: timeLimit,
      pointsBase: 800 + safeLevel * 100,
      curriculumTag: String(obj.curriculumTag || stageMeta.labelId).trim().slice(0, 60),
      source: "ai",
    });
  }

  if (questions.length === 0) {
    throw new Error("AI tidak menghasilkan soal pilihan ganda valid. Coba ulangi sekali lagi.");
  }

  return {
    questions,
    providerUsed: aiResult.providerUsed,
    modelUsed: aiResult.modelUsed,
  };
}
