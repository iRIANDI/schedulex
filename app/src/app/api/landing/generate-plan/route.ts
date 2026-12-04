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
import {
  formatDetectedActivityChip,
  parsePromptTimingHints,
  redactResidentialAddressPii,
  type PromptTimingAnalysis,
} from "@/lib/landing-prompt-parser";
import {
  getEffectiveTravelAfterMin,
  getEffectiveTravelBeforeMin,
  inferDefaultLocationMode,
} from "@/lib/schedule-timeline";
import type { ActivityLocationMode, ScheduleCategory } from "@/types/schedule";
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
  timingMode: z.enum(["auto_prompt", "manual"]).default("auto_prompt"),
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
  timingMode: "auto_prompt" | "manual";
  promptTiming: PromptTimingAnalysis;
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
    timingMode,
    promptTiming,
    weeklyHours,
    preferredWindows,
    selectedSkills,
    prompt,
    attachments,
    locale,
  } = params;
  const isId = locale === "id";
  const levelInfo = LEVEL_PACKAGE_META[levelPackage];
  const extractedTopics = extractMarkdownTopics(attachments);
  const idealSessionMin = age <= 9 ? 30 : age <= 12 ? 40 : age <= 15 ? 45 : 60;

  // Track occupied intervals per day so generated sessions NEVER overlap
  const occupiedByDay: Array<Array<[number, number]>> = Array.from({ length: 7 }, () => []);
  const fitsOnDay = (day: number, s: number, e: number): boolean => {
    if (s < 360 || e > 1320 || e <= s) return false;
    return !occupiedByDay[day].some(([os, oe]) => s < oe && e > os);
  };
  const reserveOnDay = (day: number, s: number, e: number) => {
    occupiedByDay[day].push([s, e]);
  };
  const findFreeStart = (
    day: number,
    durationMin: number,
    winPref: "morning" | "afternoon" | "evening" | "weekend" | null
  ): number | null => {
    const candidateWindows: Array<[number, number]> =
      winPref === "morning"
        ? [[6 * 60 + 30, 11 * 60], [15 * 60, 19 * 60], [19 * 60, 21 * 60 + 30]]
        : winPref === "evening"
          ? [[18 * 60 + 30, 21 * 60 + 30], [15 * 60, 18 * 60 + 30], [9 * 60, 12 * 60]]
          : winPref === "weekend"
            ? [[9 * 60, 12 * 60], [14 * 60 + 30, 18 * 60], [19 * 60, 21 * 60]]
            : [[14 * 60 + 30, 18 * 60 + 30], [18 * 60 + 30, 21 * 60], [6 * 60 + 30, 10 * 60]];

    for (const [wStart, wEnd] of candidateWindows) {
      for (let t = wStart; t + durationMin <= wEnd; t += 15) {
        if (fitsOnDay(day, t, t + durationMin)) return t;
      }
    }
    return null;
  };

  const weeklySchedule: GeneratedScheduleSlot[] = [];

  // Branch A: Honor explicit prompt activities (exact days, clock ranges, durations, weekly hours!)
  if (promptTiming.hasExplicitTiming && promptTiming.detectedActivities.length > 0) {
    // 1. Place fixed-clock activities first (e.g. Les Badminton Wed & Fri 16:00-18:00)
    //    AND reserve their UU PDP travel departure/return buffer so home lessons never collide!
    for (const act of promptTiming.detectedActivities) {
      if (act.startMin !== null && act.endMin !== null) {
        const targetDays = act.days.length > 0 ? act.days : [2, 4];
        const tb = act.travelBeforeMin;
        const ta = act.travelAfterMin;
        for (const d of targetDays) {
          reserveOnDay(d, Math.max(360, act.startMin - tb), Math.min(1320, act.endMin + ta));
          weeklySchedule.push({
            dayOfWeek: d,
            startMin: act.startMin,
            endMin: act.endMin,
            title: act.title,
            category: act.category,
            skillSlug: act.skillSlug,
            locationMode: act.locationMode,
            ...(tb > 0 ? { travelBeforeMin: tb } : {}),
            ...(ta > 0 ? { travelAfterMin: ta } : {}),
            notes: isId
              ? `Sesuai jadwal prompt${promptTiming.detectedTimezone ? ` (${promptTiming.detectedTimezone})` : ""}${tb > 0 ? ` · Jeda berangkat ${tb}m` : ""}`
              : `Exact prompt slot${promptTiming.detectedTimezone ? ` (${promptTiming.detectedTimezone})` : ""}${tb > 0 ? ` · ${tb}m travel buffer` : ""}`,
          });
        }
      }
    }

    // 2. Place remaining prompt activities (day-range or weekly-hour budget) without overlap or travel-buffer squeeze
    for (const act of promptTiming.detectedActivities) {
      if (act.startMin !== null && act.endMin !== null) continue;
      const tb = act.travelBeforeMin;
      const ta = act.travelAfterMin;

      if (act.weeklyMinutes !== null) {
        const sessDur = act.sessionMinutes ?? (act.weeklyMinutes >= 240 ? 60 : idealSessionMin);
        const count = Math.max(1, Math.min(7, Math.round(act.weeklyMinutes / sessDur)));
        const candidateDays =
          act.days.length > 0 ? act.days : [0, 1, 2, 3, 4, 5, 6].slice(0, Math.max(count, 5));
        let placed = 0;
        for (let pass = 0; pass < 2 && placed < count; pass++) {
          for (const d of candidateDays) {
            if (placed >= count) break;
            const s = findFreeStart(d, sessDur + tb + ta, act.preferredWindow ?? preferredWindows[0] ?? "afternoon");
            if (s !== null) {
              const realStart = s + tb;
              reserveOnDay(d, s, realStart + sessDur + ta);
              weeklySchedule.push({
                dayOfWeek: d,
                startMin: realStart,
                endMin: realStart + sessDur,
                title: act.title,
                category: act.category,
                skillSlug: act.skillSlug,
                locationMode: act.locationMode,
                ...(tb > 0 ? { travelBeforeMin: tb } : {}),
                ...(ta > 0 ? { travelAfterMin: ta } : {}),
                notes: isId
                  ? `Target ${(act.weeklyMinutes / 60).toFixed(1)}j/minggu (${levelInfo.range})`
                  : `Target ${(act.weeklyMinutes / 60).toFixed(1)}h/week (${levelInfo.range})`,
              });
              placed++;
            }
          }
        }
      } else {
        const targetDays = act.days.length > 0 ? act.days : [0, 2, 4];
        const sessDur = act.sessionMinutes ?? idealSessionMin;
        for (const d of targetDays) {
          const s = findFreeStart(d, sessDur + tb + ta, act.preferredWindow ?? preferredWindows[0] ?? "afternoon");
          if (s !== null) {
            const realStart = s + tb;
            reserveOnDay(d, s, realStart + sessDur + ta);
            weeklySchedule.push({
              dayOfWeek: d,
              startMin: realStart,
              endMin: realStart + sessDur,
              title: act.title,
              category: act.category,
              skillSlug: act.skillSlug,
              locationMode: act.locationMode,
              ...(tb > 0 ? { travelBeforeMin: tb } : {}),
              ...(ta > 0 ? { travelAfterMin: ta } : {}),
              notes: isId
                ? `Sesi rutin ${sessDur} menit (${ageBandLabel} · ${levelInfo.range})`
                : `Routine ${sessDur}-min session (${ageBandLabel} · ${levelInfo.range})`,
            });
          }
        }
      }
    }
  }

  // Merge syllabus sources: prompt activities + selected Skill Tree entries (deduplicated)
  const syllabusSources: Array<{
    slug: string | null;
    title: string;
    weeklyMinutes: number;
  }> = [];
  const seenTitleKey = new Set<string>();

  if (weeklySchedule.length > 0) {
    const minsByTitle = new Map<string, { slug: string | null; title: string; mins: number }>();
    for (const slot of weeklySchedule) {
      const cur = minsByTitle.get(slot.title);
      const dur = slot.endMin - slot.startMin;
      if (cur) cur.mins += dur;
      else minsByTitle.set(slot.title, { slug: slot.skillSlug, title: slot.title, mins: dur });
    }
    for (const entry of minsByTitle.values()) {
      seenTitleKey.add(entry.slug || entry.title.toLowerCase());
      syllabusSources.push({
        slug: entry.slug,
        title: entry.title,
        weeklyMinutes: entry.mins,
      });
    }
  }

  const fallbackSkills =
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

  const totalMinutesFallback = Math.round(weeklyHours * 60);
  const perSkillFallbackMin = Math.max(30, Math.round(totalMinutesFallback / fallbackSkills.length));
  for (const sk of fallbackSkills) {
    if (!seenTitleKey.has(sk.slug) && !seenTitleKey.has(sk.title.toLowerCase())) {
      seenTitleKey.add(sk.slug);
      syllabusSources.push({
        slug: sk.slug,
        title: sk.title,
        weeklyMinutes: perSkillFallbackMin,
      });
    }
  }

  const syllabus: GeneratedSyllabusModule[] = syllabusSources.map((sk, idx) => {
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
      weeklyMinutes: sk.weeklyMinutes,
      projectIdea: isId
        ? `Proyek mini minggu ke-4: presentasi 3 menit & kuis evaluasi ${sk.title}`
        : `Week 4 mini-project: 3-minute Feynman teach-back & checkpoint quiz in ${sk.title}`,
    };
  });

  // Branch B: No explicit prompt timing -> allocate selected skills across preferredWindows
  if (weeklySchedule.length === 0) {
    const targetMin = timingMode === "manual" ? totalMinutesFallback : Math.max(180, totalMinutesFallback);
    const totalSessions = Math.max(
      fallbackSkills.length,
      Math.min(18, Math.round(targetMin / idealSessionMin))
    );
    const sessionMin = Math.max(25, Math.min(90, Math.round(targetMin / totalSessions / 5) * 5));
    const prefDays = preferredWindows.includes("weekend")
      ? [0, 1, 2, 3, 4, 5, 6]
      : [0, 1, 2, 3, 4];

    for (let i = 0; i < totalSessions; i++) {
      const sk = fallbackSkills[i % fallbackSkills.length];
      const day = prefDays[i % prefDays.length];
      const prefWin = preferredWindows[i % preferredWindows.length] ?? "afternoon";
      const s = findFreeStart(day, sessionMin, prefWin);
      if (s !== null) {
        reserveOnDay(day, s, s + sessionMin);
        weeklySchedule.push({
          dayOfWeek: day,
          startMin: s,
          endMin: s + sessionMin,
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
    }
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
      ? `${nameTag}Silabus & Jadwal Personal (${syllabus.length} Topik · ${(actualTotalMin / 60).toFixed(1)}j/minggu)`
      : `${nameTag}Personal Syllabus & Schedule (${syllabus.length} Tracks · ${(actualTotalMin / 60).toFixed(1)}h/week)`,
    summary: isId
      ? `Dirancang khusus untuk usia ${age} tahun (${gradeRecommendation}, ${nationality}) pada paket ${levelInfo.labelId}.${promptTiming.hasExplicitTiming ? " Seluruh hari & jam spesifik dari prompt Anda diprioritaskan tanpa bentrok." : ""}${attachments.length > 0 ? ` Memuat ekstraksi Markdown dari ${attachments.length} lampiran secara hemat token.` : ""}`
      : `Tailored for age ${age} (${gradeRecommendation}, ${nationality}) on the ${levelInfo.labelEn} track.${promptTiming.hasExplicitTiming ? " All explicit days & clock times from your prompt are honored conflict-free." : ""}${attachments.length > 0 ? ` Incorporates clean Markdown from ${attachments.length} attachment(s).` : ""}`,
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

  // Parse explicit days, clock times, durations, travel buffers, and weekly commitments from prompt
  const promptTiming = parsePromptTimingHints(safePrompt, input.locale);
  // UU PDP (UU No. 27/2022) Data Minimization: redact residential/venue address phrases BEFORE sending to external AI APIs
  const llmSafePrompt = redactResidentialAddressPii(safePrompt).sanitized;

  const fallbackPlan = buildDeterministicPlan({
    displayName: input.displayName,
    age,
    ageBandKey: ageBand.key,
    ageBandLabel: localizedBand.label,
    gradeRecommendation,
    nationality: input.nationality,
    levelPackage: input.levelPackage,
    timingMode: input.timingMode,
    promptTiming,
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
  const timingInstructionId = promptTiming.hasExplicitTiming
    ? `PRIORITAS UTAMA: ikuti secara persis hari, jam mulai-selesai, dan durasi yang tertulis di prompt user (${promptTiming.detectedActivities.map((a) => formatDetectedActivityChip(a, "id")).join("; ")}). JANGAN memotong jadwal ke 6 jam jika total kegiatan di prompt lebih besar!`
    : `Total menit mingguan mendekati ${Math.round(input.weeklyHours * 60)} menit pada jendela waktu: ${input.preferredWindows.join(", ")}.`;
  const timingInstructionEn = promptTiming.hasExplicitTiming
    ? `TOP PRIORITY: honor exact days, clock ranges, durations, and weekly hours written in the user's prompt (${promptTiming.detectedActivities.map((a) => formatDetectedActivityChip(a, "en")).join("; ")}). NEVER trim explicit prompt schedules down to 6 hours!`
    : `Total weekly minutes close to ${Math.round(input.weeklyHours * 60)} min in preferred windows: ${input.preferredWindows.join(", ")}.`;

  const systemPrompt = isId
    ? `Kamu adalah Arsitek Kurikulum & Jadwal Belajar AI ScheduleX.
Buat rencana belajar (silabus + jadwal mingguan) dalam JSON murni (TANPA blok kode markdown, TANPA teks di luar JSON).
Sesuaikan kedalaman materi dengan umur pasti pelajar, kewarganegaraan/konteks kurikulum, paket level, ide prompt, dan lampiran Markdown (jika ada).
Format JSON wajib persis:
{
  "headline": "string singkat max 85 karakter",
  "summary": "string 2 kalimat jelas",
  "syllabus": [
    { "skillSlug": "slug-atau-null", "title": "string", "levelRange": "${levelMeta.range}", "objective": "string 1 kalimat", "keyTopics": ["topik 1", "topik 2", "topik 3"], "weeklyMinutes": 60, "projectIdea": "string 1 kalimat" }
  ],
  "weeklySchedule": [
    { "dayOfWeek": 0, "startMin": 930, "endMin": 990, "title": "string", "category": "math|music|sports|ai_tech|finance_biz|communication|learning_meta|wellness|school|play", "skillSlug": "slug-atau-null", "locationMode": "home|onsite|online", "travelBeforeMin": 0, "notes": "string singkat" }
  ]
}
Aturan: dayOfWeek 0=Senin..6=Minggu; startMin & endMin kelipatan 15 antara 360 (06:00) dan 1290 (21:30); jangan ada dua jadwal bentrok pada hari yang sama; WAJIB sisakan jeda berangkat minimal 15 menit (atau sesuai prompt) sebelum aktivitas di luar rumah ("onsite" seperti Les Badminton/Berenang); patuh UU PDP (JANGAN pernah menyimpan atau menulis alamat jalan rumah / koordinat GPS anak). ${timingInstructionId}`
    : `You are ScheduleX's AI Curriculum & Learning Schedule Architect.
Return ONLY valid raw JSON (NO markdown fences, NO prose outside JSON).
Adapt depth and session duration to the learner's exact age, nationality/curriculum context, level package, prompt idea, and pre-converted Markdown attachments (if any).
Required JSON schema:
{
  "headline": "concise string max 85 chars",
  "summary": "clear 2-sentence overview",
  "syllabus": [
    { "skillSlug": "slug-or-null", "title": "string", "levelRange": "${levelMeta.range}", "objective": "1-sentence goal", "keyTopics": ["topic 1", "topic 2", "topic 3"], "weeklyMinutes": 60, "projectIdea": "1-sentence applied milestone" }
  ],
  "weeklySchedule": [
    { "dayOfWeek": 0, "startMin": 930, "endMin": 990, "title": "string", "category": "math|music|sports|ai_tech|finance_biz|communication|learning_meta|wellness|school|play", "skillSlug": "slug-or-null", "locationMode": "home|onsite|online", "travelBeforeMin": 0, "notes": "concise focus note" }
  ]
}
Rules: dayOfWeek 0=Mon..6=Sun; startMin & endMin multiples of 15 between 360 and 1290; zero overlapping slots on the same day; ALWAYS leave at least a 15-minute departure travel buffer before off-site ("onsite") venues like sports/swimming/clubs; privacy-by-design (NEVER include home street addresses or GPS coordinates). ${timingInstructionEn}`;

  const userMessage = [
    `Learner: ${input.displayName || "Guest Learner"}`,
    `Exact Age: ${age} years old (${localizedBand.label}, ${gradeRecommendation}, Bloom: ${localizedBand.bloomStage})`,
    `Nationality: ${input.nationality}`,
    `Gender: ${input.gender}`,
    `Level Package: ${levelMeta.labelEn}`,
    `Timing Source: ${input.timingMode === "auto_prompt" ? "Auto-extract directly from prompt" : `Manual override (${input.weeklyHours}h/week, windows: ${input.preferredWindows.join(", ")})`}`,
    promptTiming.hasExplicitTiming
      ? `Explicit Prompt Schedule Constraints: ${promptTiming.detectedActivities
          .map((a) => formatDetectedActivityChip(a, "en"))
          .join("; ")}`
      : "",
    `Selected Skill Tree Disciplines (${selectedSkills.length}): ${
      selectedSkills.map((s) => `${s.slug} (${s.title})`).join("; ") || "Infer from prompt"
    }`,
    `Learning Idea Prompt: ${llmSafePrompt || "(Use selected skills & attachments)"}`,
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
              const rawLoc = String(s.locationMode || "") as ActivityLocationMode;
              const locMode: ActivityLocationMode =
                rawLoc === "home" || rawLoc === "onsite" || rawLoc === "online"
                  ? rawLoc
                  : inferDefaultLocationMode({ category, objectTitle: title });
              const tb =
                typeof s.travelBeforeMin === "number" && Number.isFinite(s.travelBeforeMin)
                  ? Math.max(0, Math.min(90, Math.round(s.travelBeforeMin)))
                  : getEffectiveTravelBeforeMin({ category, objectTitle: title, locationMode: locMode });
              const ta =
                typeof s.travelAfterMin === "number" && Number.isFinite(s.travelAfterMin)
                  ? Math.max(0, Math.min(90, Math.round(s.travelAfterMin)))
                  : getEffectiveTravelAfterMin({ category, objectTitle: title, locationMode: locMode });
              return {
                dayOfWeek: day,
                startMin,
                endMin,
                title,
                category,
                skillSlug: typeof s.skillSlug === "string" ? s.skillSlug : null,
                locationMode: locMode,
                ...(tb > 0 ? { travelBeforeMin: tb } : {}),
                ...(ta > 0 ? { travelAfterMin: ta } : {}),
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
