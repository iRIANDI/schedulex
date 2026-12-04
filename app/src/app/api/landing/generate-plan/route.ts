/**
 * Landing Studio AI Syllabus & Schedule Generator (`POST /api/landing/generate-plan`).
 * Converts a visitor's learner profile (birthDate -> computed age & age band, nationality, gender),
 * multi-selected Skill Tree entries, Level Package (Explorer / Scholar / Mastery), weekly hours,
 * free-form learning idea prompt, and pre-converted Markdown attachments (MarkItDown / OCR)
 * into a structured age-adapted Syllabus + Weekly Schedule.
 *
 * IMPORTANT: Never ingests raw binary documents or images — ONLY clean Markdown text!
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { calculateAgeYears, getAgeBandForAge } from "@/lib/age-progression";
import { generateTextWithFallback } from "@/lib/ai-provider-router";
import {
  checkRequestRateAndIp,
  extractClientIp,
  inspectTextSecurity,
  isolateUntrustedDocumentForLlm,
  loadSecuritySettings,
} from "@/lib/ai-security-guard";
import { localizeAgeBand, inferExactGradeForAge } from "@/lib/schedule-i18n";
import { getSkillIndex } from "@/lib/skills-index";
import type { ScheduleCategory } from "@/types/schedule";
import type {
  GeneratedLandingPlan,
  GeneratedScheduleSlot,
  GeneratedSyllabusModule,
} from "@/types/landing-studio";

const AttachmentSchema = z.object({
  filename: z.string().min(1).max(180),
  source: z.enum(["markitdown", "ocr"]),
  markdown: z.string().max(18_000),
});

const GeneratePlanSchema = z.object({
  displayName: z.string().max(80).optional().default(""),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nationality: z.string().min(2).max(80).default("Indonesia"),
  gender: z.enum(["male", "female", "prefer_not_to_say"]).default("prefer_not_to_say"),
  selectedSkillSlugs: z.array(z.string().min(1).max(80)).max(12).default([]),
  levelPackage: z.enum(["explorer", "scholar", "mastery"]).default("scholar"),
  weeklyHours: z.number().min(1).max(40).default(6),
  preferredWindows: z
    .array(z.enum(["morning", "afternoon", "evening", "weekend"]))
    .min(1)
    .default(["afternoon", "weekend"]),
  prompt: z.string().max(4000).default(""),
  attachments: z.array(AttachmentSchema).max(5).default([]),
  locale: z.enum(["id", "en"]).default("id"),
});

const LEVEL_PACKAGE_META = {
  explorer: { range: "Lv 1–2", labelId: "Explorer (Fondasi Lv 1–2)", labelEn: "Explorer (Foundation Lv 1–2)" },
  scholar: { range: "Lv 1–5", labelId: "Scholar (Progresif Lv 1–5)", labelEn: "Scholar (Progressive Lv 1–5)" },
  mastery: { range: "Lv 1–10", labelId: "Mastery Pro (Komprehensif Lv 1–10)", labelEn: "Mastery Pro (Comprehensive Lv 1–10)" },
} as const;

function inferCategoryFromSkillSlug(slug: string | null, title: string): ScheduleCategory {
  const s = `${slug || ""} ${title}`.toLowerCase();
  if (/math|stat|data-analysis/.test(s)) return "math";
  if (/music|piano|arts-design/.test(s)) return "music";
  if (/ai-ml|stem|coding|tech-career/.test(s)) return "ai_tech";
  if (/business|finance|consulting/.test(s)) return "finance_biz";
  if (/language|communication|writing|interview|cross-cultural|negotiation|social|humanities/.test(s))
    return "communication";
  if (/health|medical|wellness/.test(s)) return "wellness";
  if (/sport|swim|badminton|fitness/.test(s)) return "sports";
  if (/exam|school|university|science/.test(s)) return "school";
  return "learning_meta";
}

function extractMarkdownTopics(attachments: Array<{ filename: string; markdown: string }>): string[] {
  const topics: string[] = [];
  for (const att of attachments) {
    const headings = att.markdown.match(/^#{1,3}\s+(.+)$/gm) ?? [];
    for (const h of headings) {
      const clean = h.replace(/^#{1,3}\s+/, "").trim();
      if (clean && clean.length <= 90 && !/^OCR:/i.test(clean)) {
        topics.push(clean);
      }
    }
    const bullets = att.markdown.match(/^-\s+(.+)$/gm) ?? [];
    for (const b of bullets.slice(0, 6)) {
      const clean = b.replace(/^-\s+/, "").replace(/\*\*/g, "").trim();
      if (clean && clean.length >= 4 && clean.length <= 80) {
        topics.push(clean);
      }
    }
  }
  return Array.from(new Set(topics)).slice(0, 10);
}

function buildDeterministicPlan(params: {
  displayName: string;
  age: number;
  ageBandKey: string;
  ageBandLabel: string;
  gradeRecommendation: string;
  nationality: string;
  levelPackage: "explorer" | "scholar" | "mastery";
  weeklyHours: number;
  preferredWindows: Array<"morning" | "afternoon" | "evening" | "weekend">;
  selectedSkills: Array<{ slug: string; title: string; description: string; phase: number }>;
  prompt: string;
  attachments: Array<{ filename: string; source: "markitdown" | "ocr"; markdown: string }>;
  locale: "id" | "en";
}): GeneratedLandingPlan {
  const {
    displayName,
    age,
    ageBandKey,
    ageBandLabel,
    gradeRecommendation,
    nationality,
    levelPackage,
    weeklyHours,
    preferredWindows,
    selectedSkills,
    prompt,
    attachments,
    locale,
  } = params;
  const isId = locale === "id";
  const levelInfo = LEVEL_PACKAGE_META[levelPackage];
  const totalMinutes = Math.round(weeklyHours * 60);
  const extractedTopics = extractMarkdownTopics(attachments);

  const effectiveSkills =
    selectedSkills.length > 0
      ? selectedSkills
      : [
          {
            slug: "00-learning-how-to-learn",
            title: isId ? "Belajar Cara Belajar & Fokus" : "Learning How to Learn",
            description: prompt || (isId ? "Membangun kebiasaan belajar efektif" : "Building effective study habits"),
            phase: 0,
          },
          {
            slug: "02-ai-ml-learning",
            title: isId ? "Literasi AI & Problem Solving" : "AI Literacy & Problem Solving",
            description: isId ? "Penerapan AI untuk produktivitas dan studi" : "Applying AI for study and productivity",
            phase: 2,
          },
        ];

  // Optimal session length adapted to exact age
  const idealSessionMin = age <= 9 ? 30 : age <= 12 ? 40 : age <= 15 ? 45 : 60;
  const perSkillWeeklyMin = Math.max(30, Math.round(totalMinutes / effectiveSkills.length));

  const syllabus: GeneratedSyllabusModule[] = effectiveSkills.map((sk, idx) => {
    const docTopic = extractedTopics[idx] || extractedTopics[0];
    const baseTopics = isId
      ? [
          `Konsep inti ${sk.title} (${ageBandLabel})`,
          `Latihan terpandu & Active Recall (${levelInfo.range})`,
          docTopic ? `Integrasi materi dokumen: ${docTopic}` : `Studi kasus nyata & evaluasi mingguan`,
        ]
      : [
          `Core concepts of ${sk.title} (${ageBandLabel})`,
          `Guided drills & Active Recall (${levelInfo.range})`,
          docTopic ? `Imported document focus: ${docTopic}` : `Applied mini-case & weekly review`,
        ];

    return {
      id: `mod-${idx + 1}`,
      skillSlug: sk.slug,
      title: sk.title,
      levelRange: levelInfo.range,
      objective: isId
        ? `Menguasai fondasi dan praktik ${sk.title} sesuai usia ${age} tahun (${gradeRecommendation}) pada jalur ${levelInfo.labelId}.`
        : `Master foundations and practical drills in ${sk.title} tailored for age ${age} (${gradeRecommendation}) on the ${levelInfo.labelEn} track.`,
      keyTopics: baseTopics,
      weeklyMinutes: perSkillWeeklyMin,
      projectIdea: isId
        ? `Proyek mini minggu ke-4: presentasi 3 menit & kuis evaluasi ${sk.title}`
        : `Week 4 mini-project: 3-minute Feynman teach-back & checkpoint quiz in ${sk.title}`,
    };
  });

  // Build non-overlapping candidate day+startMin slots from preferredWindows
  const windowStarts: Record<"morning" | "afternoon" | "evening" | "weekend", Array<{ day: number; start: number }>> = {
    morning: [
      { day: 0, start: 6 * 60 + 30 },
      { day: 2, start: 6 * 60 + 30 },
      { day: 4, start: 6 * 60 + 30 },
      { day: 1, start: 6 * 60 + 30 },
      { day: 3, start: 6 * 60 + 30 },
    ],
    afternoon: [
      { day: 0, start: 15 * 60 + 30 },
      { day: 1, start: 15 * 60 + 30 },
      { day: 2, start: 15 * 60 + 30 },
      { day: 3, start: 15 * 60 + 30 },
      { day: 4, start: 14 * 60 + 30 },
      { day: 0, start: 16 * 60 + 45 },
      { day: 2, start: 16 * 60 + 45 },
    ],
    evening: [
      { day: 0, start: 19 * 60 },
      { day: 1, start: 19 * 60 },
      { day: 2, start: 19 * 60 },
      { day: 3, start: 19 * 60 },
      { day: 6, start: 19 * 60 },
    ],
    weekend: [
      { day: 5, start: 9 * 60 },
      { day: 6, start: 9 * 60 },
      { day: 6, start: 15 * 60 },
      { day: 5, start: 15 * 60 },
    ],
  };

  const slotPool: Array<{ day: number; start: number }> = [];
  const seenKey = new Set<string>();
  for (const w of preferredWindows) {
    for (const s of windowStarts[w]) {
      const k = `${s.day}-${s.start}`;
      if (!seenKey.has(k)) {
        seenKey.add(k);
        slotPool.push(s);
      }
    }
  }
  // Top up from afternoon/evening/weekend if needed for high weeklyHours
  for (const fallbackW of ["afternoon", "evening", "weekend", "morning"] as const) {
    for (const s of windowStarts[fallbackW]) {
      const k = `${s.day}-${s.start}`;
      if (!seenKey.has(k)) {
        seenKey.add(k);
        slotPool.push(s);
      }
    }
  }

  const totalSessions = Math.max(
    effectiveSkills.length,
    Math.min(slotPool.length, Math.round(totalMinutes / idealSessionMin))
  );
  const sessionMin = Math.max(
    25,
    Math.min(90, Math.round(totalMinutes / totalSessions / 5) * 5)
  );

  const weeklySchedule: GeneratedScheduleSlot[] = [];
  for (let i = 0; i < totalSessions; i++) {
    const slot = slotPool[i % slotPool.length];
    const sk = effectiveSkills[i % effectiveSkills.length];
    const startMin = slot.start;
    const endMin = Math.min(22 * 60, startMin + sessionMin);
    weeklySchedule.push({
      dayOfWeek: slot.day,
      startMin,
      endMin,
      title: sk.title,
      category: inferCategoryFromSkillSlug(sk.slug, sk.title),
      skillSlug: sk.slug,
      notes:
        extractedTopics[i % Math.max(1, extractedTopics.length)]
          ? isId
            ? `Fokus sesi: ${extractedTopics[i % extractedTopics.length]} (${levelInfo.range})`
            : `Session focus: ${extractedTopics[i % extractedTopics.length]} (${levelInfo.range})`
          : isId
            ? `Sesi terarah ${sessionMin} menit (${ageBandLabel} · ${levelInfo.range})`
            : `Focused ${sessionMin}-min session (${ageBandLabel} · ${levelInfo.range})`,
    });
  }

  weeklySchedule.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMin - b.startMin);
  const actualTotalMin = weeklySchedule.reduce((acc, s) => acc + (s.endMin - s.startMin), 0);
  const nameTag = displayName.trim() ? `${displayName.trim()} · ` : "";

  return {
    engine: "deterministic",
    providerUsed: null,
    computedAge: age,
    ageBandKey,
    ageBandLabel,
    gradeRecommendation,
    levelPackage,
    headline: isId
      ? `${nameTag}Silabus & Jadwal Personal (${effectiveSkills.length} Skill · ${(actualTotalMin / 60).toFixed(1)}j/minggu)`
      : `${nameTag}Personal Syllabus & Schedule (${effectiveSkills.length} Skills · ${(actualTotalMin / 60).toFixed(1)}h/week)`,
    summary: isId
      ? `Dirancang khusus untuk usia ${age} tahun (${gradeRecommendation}, ${nationality}) pada paket ${levelInfo.labelId}.${attachments.length > 0 ? ` Memuat ekstraksi Markdown dari ${attachments.length} lampiran secara hemat token.` : ""}`
      : `Tailored for age ${age} (${gradeRecommendation}, ${nationality}) on the ${levelInfo.labelEn} track.${attachments.length > 0 ? ` Incorporates clean Markdown extracted from ${attachments.length} attachment(s) with zero raw-file token bloat.` : ""}`,
    totalWeeklyMinutes: actualTotalMin,
    syllabus,
    weeklySchedule,
  };
}

export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);
  const secSettings = await loadSecuritySettings();
  const rateVerdict = checkRequestRateAndIp(clientIp, "/api/landing/generate-plan", secSettings);
  if (!rateVerdict.allowed) {
    return NextResponse.json({ error: rateVerdict.reason }, { status: 429 });
  }

  const parsed = GeneratePlanSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data formulir belum lengkap atau tidak valid.", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const isId = input.locale === "id";

  // Security shield on free-form prompt
  let safePrompt = input.prompt.trim();
  if (safePrompt) {
    const promptVerdict = inspectTextSecurity(safePrompt, secSettings, "chat");
    if (!promptVerdict.allowed) {
      return NextResponse.json({ error: promptVerdict.reason }, { status: 403 });
    }
    safePrompt = promptVerdict.sanitizedText;
  }

  // Compute exact age, age band, and localized grade recommendation
  const age = calculateAgeYears(input.birthDate);
  const ageBand = getAgeBandForAge(age);
  const localizedBand = localizeAgeBand(ageBand.key, input.locale);
  const gradeRecommendation = inferExactGradeForAge(age, input.locale);

  // Resolve real selected skills from the 37-discipline Human Skill Tree
  const allSkills = getSkillIndex(input.locale);
  const selectedSkills = input.selectedSkillSlugs
    .map((slug) => allSkills.find((s) => s.slug === slug))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const fallbackPlan = buildDeterministicPlan({
    displayName: input.displayName,
    age,
    ageBandKey: ageBand.key,
    ageBandLabel: localizedBand.label,
    gradeRecommendation,
    nationality: input.nationality,
    levelPackage: input.levelPackage,
    weeklyHours: input.weeklyHours,
    preferredWindows: input.preferredWindows,
    selectedSkills,
    prompt: safePrompt,
    attachments: input.attachments,
    locale: input.locale,
  });

  // Build isolated Markdown context from pre-converted documents / OCR images (NEVER raw binaries!)
  const attachmentsBlock =
    input.attachments.length > 0
      ? input.attachments
          .map((a) =>
            isolateUntrustedDocumentForLlm(
              a.markdown.slice(0, 4500),
              `${a.filename} (${a.source === "ocr" ? "Image OCR" : "MarkItDown"})`
            )
          )
          .join("\n\n")
      : "";

  const levelMeta = LEVEL_PACKAGE_META[input.levelPackage];
  const systemPrompt = isId
    ? `Kamu adalah Arsitek Kurikulum & Jadwal Belajar AI ScheduleX.
Buat rencana belajar (silabus + jadwal mingguan) dalam JSON murni (TANPA blok kode markdown, TANPA teks di luar JSON).
Sesuaikan kedalaman materi dengan umur pasti pelajar, kewarganegaraan/konteks kurikulum, paket level, ide prompt, jam/minggu, dan lampiran Markdown (jika ada).
Format JSON wajib persis:
{
  "headline": "string singkat max 85 karakter",
  "summary": "string 2 kalimat jelas",
  "syllabus": [
    { "skillSlug": "slug-atau-null", "title": "string", "levelRange": "${levelMeta.range}", "objective": "string 1 kalimat", "keyTopics": ["topik 1", "topik 2", "topik 3"], "weeklyMinutes": 60, "projectIdea": "string 1 kalimat" }
  ],
  "weeklySchedule": [
    { "dayOfWeek": 0, "startMin": 930, "endMin": 990, "title": "string", "category": "math|music|sports|ai_tech|finance_biz|communication|learning_meta|wellness|school|play", "skillSlug": "slug-atau-null", "notes": "string singkat" }
  ]
}
Aturan: dayOfWeek 0=Senin..6=Minggu; startMin & endMin kelipatan 15 antara 360 (06:00) dan 1290 (21:30); jangan ada dua jadwal bentrok pada hari yang sama; total menit mingguan mendekati ${Math.round(input.weeklyHours * 60)} menit.`
    : `You are ScheduleX's AI Curriculum & Learning Schedule Architect.
Return ONLY valid raw JSON (NO markdown fences, NO prose outside JSON).
Adapt depth and session duration to the learner's exact age, nationality/curriculum context, level package, prompt idea, weekly hours, and pre-converted Markdown attachments (if any).
Required JSON schema:
{
  "headline": "concise string max 85 chars",
  "summary": "clear 2-sentence overview",
  "syllabus": [
    { "skillSlug": "slug-or-null", "title": "string", "levelRange": "${levelMeta.range}", "objective": "1-sentence goal", "keyTopics": ["topic 1", "topic 2", "topic 3"], "weeklyMinutes": 60, "projectIdea": "1-sentence applied milestone" }
  ],
  "weeklySchedule": [
    { "dayOfWeek": 0, "startMin": 930, "endMin": 990, "title": "string", "category": "math|music|sports|ai_tech|finance_biz|communication|learning_meta|wellness|school|play", "skillSlug": "slug-or-null", "notes": "concise focus note" }
  ]
}
Rules: dayOfWeek 0=Mon..6=Sun; startMin & endMin multiples of 15 between 360 and 1290; zero overlapping slots on the same day; total weekly minutes close to ${Math.round(input.weeklyHours * 60)} min.`;

  const userMessage = [
    `Learner: ${input.displayName || "Guest Learner"}`,
    `Exact Age: ${age} years old (${localizedBand.label}, ${gradeRecommendation}, Bloom: ${localizedBand.bloomStage})`,
    `Nationality: ${input.nationality}`,
    `Gender: ${input.gender}`,
    `Level Package: ${levelMeta.labelEn}`,
    `Weekly Target: ${input.weeklyHours} hours/week (${Math.round(input.weeklyHours * 60)} min)`,
    `Preferred Time Windows: ${input.preferredWindows.join(", ")}`,
    `Selected Skill Tree Disciplines (${selectedSkills.length}): ${
      selectedSkills.map((s) => `${s.slug} (${s.title})`).join("; ") || "Infer from prompt"
    }`,
    `Learning Idea Prompt: ${safePrompt || "(Use selected skills & attachments)"}`,
    attachmentsBlock ? `\nPre-Converted Reference Markdown:\n${attachmentsBlock}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const aiResp = await generateTextWithFallback({
      system: systemPrompt,
      prompt: userMessage,
      maxOutputTokens: 1600,
      temperature: 0.45,
    });

    const rawText = aiResp.result.text.trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json(fallbackPlan);
    }

    const parsedJson = JSON.parse(jsonMatch[0]) as {
      headline?: string;
      summary?: string;
      syllabus?: Array<Partial<GeneratedSyllabusModule>>;
      weeklySchedule?: Array<Partial<GeneratedScheduleSlot>>;
    };

    const validCategories = new Set<ScheduleCategory>([
      "math",
      "music",
      "sports",
      "ai_tech",
      "finance_biz",
      "communication",
      "learning_meta",
      "wellness",
      "school",
      "sabbath",
      "play",
      "rest",
    ]);

    const syllabus: GeneratedSyllabusModule[] =
      Array.isArray(parsedJson.syllabus) && parsedJson.syllabus.length > 0
        ? parsedJson.syllabus.slice(0, 10).map((m, idx) => ({
            id: `ai-mod-${idx + 1}`,
            skillSlug: typeof m.skillSlug === "string" ? m.skillSlug : null,
            title: String(m.title || `Module ${idx + 1}`).slice(0, 100),
            levelRange: String(m.levelRange || levelMeta.range).slice(0, 24),
            objective: String(m.objective || "").slice(0, 260),
            keyTopics: Array.isArray(m.keyTopics)
              ? m.keyTopics.map((x) => String(x).slice(0, 120)).slice(0, 5)
              : [],
            weeklyMinutes: Math.max(15, Math.min(600, Number(m.weeklyMinutes || 60))),
            projectIdea: String(m.projectIdea || "").slice(0, 220),
          }))
        : fallbackPlan.syllabus;

    const weeklySchedule: GeneratedScheduleSlot[] =
      Array.isArray(parsedJson.weeklySchedule) && parsedJson.weeklySchedule.length > 0
        ? parsedJson.weeklySchedule
            .slice(0, 24)
            .map((s) => {
              const day = Math.max(0, Math.min(6, Math.round(Number(s.dayOfWeek ?? 0))));
              const startMin = Math.max(300, Math.min(1320, Math.round(Number(s.startMin ?? 930) / 15) * 15));
              const rawEnd = Math.round(Number(s.endMin ?? startMin + 45) / 15) * 15;
              const endMin = Math.max(startMin + 15, Math.min(1380, rawEnd));
              const title = String(s.title || "Sesi Belajar").slice(0, 90);
              const rawCat = String(s.category || "") as ScheduleCategory;
              const category = validCategories.has(rawCat)
                ? rawCat
                : inferCategoryFromSkillSlug(typeof s.skillSlug === "string" ? s.skillSlug : null, title);
              return {
                dayOfWeek: day,
                startMin,
                endMin,
                title,
                category,
                skillSlug: typeof s.skillSlug === "string" ? s.skillSlug : null,
                notes: String(s.notes || "").slice(0, 200),
              };
            })
            .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMin - b.startMin)
        : fallbackPlan.weeklySchedule;

    const totalWeeklyMinutes = weeklySchedule.reduce((acc, s) => acc + (s.endMin - s.startMin), 0);

    const finalPlan: GeneratedLandingPlan = {
      engine: "ai",
      providerUsed: aiResp.providerUsed,
      computedAge: age,
      ageBandKey: ageBand.key,
      ageBandLabel: localizedBand.label,
      gradeRecommendation,
      levelPackage: input.levelPackage,
      headline: String(parsedJson.headline || fallbackPlan.headline).slice(0, 120),
      summary: String(parsedJson.summary || fallbackPlan.summary).slice(0, 400),
      totalWeeklyMinutes,
      syllabus,
      weeklySchedule,
    };

    return NextResponse.json(finalPlan);
  } catch {
    // Graceful high-craft deterministic plan if no AI provider key is configured or provider fails
    return NextResponse.json(fallbackPlan);
  }
}
