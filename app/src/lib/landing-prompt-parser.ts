/**
 * Pure, deterministic Natural-Language Timing & Activity Extractor for the Landing AI Studio.
 * Parses Indonesian & English learning prompts (day ranges, specific days, clock windows like
 * "16.00 WITA sampai 18.00 WITA", per-session durations like "30 menit", and weekly budgets
 * like "6 jam per minggu") so:
 *   1) The UI shows a live single-source-of-truth summary instead of a contradicting 6h slider.
 *   2) Both the AI prompt and deterministic fallback honor exact days/times/hours without overlap.
 */

import type { ActivityLocationMode, ScheduleCategory } from "@/types/schedule";
import { minutesToHHMM } from "./sunset-sabbath";

export type PreferredTimeWindow = "morning" | "afternoon" | "evening" | "weekend";

export interface DetectedPromptActivity {
  title: string;
  category: ScheduleCategory;
  skillSlug: string | null;
  days: number[]; // 0 = Mon .. 6 = Sun
  startMin: number | null; // Explicit clock start, e.g. 960 (16:00)
  endMin: number | null; // Explicit clock end, e.g. 1080 (18:00)
  sessionMinutes: number | null; // e.g. 30 for "30 menit", 120 for "2 jam"
  weeklyMinutes: number | null; // e.g. 360 for "6 jam per minggu"
  preferredWindow: PreferredTimeWindow | null;
  locationMode: ActivityLocationMode;
  travelBeforeMin: number;
  travelAfterMin: number;
  rawClause: string;
}

export interface PromptTimingAnalysis {
  hasExplicitTiming: boolean;
  detectedTimezone: string | null;
  estimatedTotalMinutes: number;
  detectedActivities: DetectedPromptActivity[];
  preferredWindowsDetected: PreferredTimeWindow[];
  /** True when residential/venue address phrases were detected (auto-redacted before LLM calls per UU PDP No. 27/2022) */
  piiAddressDetected: boolean;
}

const RESIDENTIAL_PII_PATTERNS: RegExp[] = [
  // Indonesian home/residential address cues (keeps surrounding timing phrases intact!)
  /\b(?:rumah\s+(?:saya|kami|anak(?:\s+saya)?)|alamat(?:\s+rumah)?|tinggal|domisili)\s+(?:di|berada\s+di|dekat)\s+[^,.;\n]+/gi,
  /\b(?:jl\.?|jalan|gang|gg\.?|komplek|perumahan|banjar|br\.?|desa|kelurahan|kecamatan)\s+[a-z0-9\s./-]{3,45}/gi,
  // Off-site specific venue street/area cues (stops before timing/duration words!)
  /\b(?:tempat\s+(?:les|latihan|kursus|sekolah)(?:\s+[a-z]+)?|lokasi\s+(?:les|latihan|kursus))\s+(?:itu\s+)?(?:di|berada\s+di)\s+[^,.;\n]+/gi,
  // English residential address cues
  /\b(?:my\s+home|our\s+house|we\s+live|home\s+address)\s+(?:is\s+)?(?:at|in|near)\s+[^,.;\n]+/gi,
];

/**
 * UU PDP (UU No. 27/2022) Data-Minimization Redactor:
 * Strips specific residential street/village/venue address phrases before forwarding free-form
 * parent prompts to external LLM APIs, while preserving travel-time durations (e.g. "15 menit").
 */
export function redactResidentialAddressPii(text: string): {
  sanitized: string;
  redacted: boolean;
} {
  let sanitized = text;
  let redacted = false;
  for (const re of RESIDENTIAL_PII_PATTERNS) {
    const next = sanitized.replace(re, (match) => {
      // Preserve any trailing travel-duration phrase accidentally inside the clause
      const travelKeep = match.match(
        /(?:sekitar|kurang\s+lebih|jarak|perjalanan|butuh)?\s*\d{1,2}\s*(?:menit|mnt|mins?|minutes?)(?:\s+(?:dari\s+rumah|perjalanan|berangkat|drive|commute|away))?/i
      );
      redacted = true;
      return travelKeep
        ? `[LOKASI_DISAMARKAN_UU_PDP] (${travelKeep[0].trim()})`
        : "[LOKASI_DISAMARKAN_UU_PDP]";
    });
    sanitized = next;
  }
  return { sanitized, redacted };
}

/**
 * Extracts abstract departure travel time (integer minutes, 0..90) from natural language
 * without storing any address or GPS coordinates (e.g., "sekitar 15 menit dari rumah", "perjalanan 20 menit").
 */
function extractTravelMinutesFromText(text: string): number | null {
  const patterns = [
    /(?:perjalanan|berangkat|jeda\s+berangkat|jarak|waktu\s+tempuh|otw|commute|travel(?:\s+time)?|drive)\s*(?:sekitar|kira-kira|kurang\s+lebih|~)?\s*(\d{1,2})\s*(?:menit|mnt|mins?|minutes?)/i,
    /(?:sekitar|kurang\s+lebih|~)?\s*(\d{1,2})\s*(?:menit|mnt|mins?|minutes?)\s*(?:dari\s+rumah|perjalanan|berangkat|ke\s+lokasi|untuk\s+berangkat|away|drive|commute|travel)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 5 && n <= 90) {
        return Math.round(n);
      }
    }
  }
  return null;
}

const DAY_INDEX_MAP: Array<[RegExp, number]> = [
  [/\b(?:senin|sen|monday|mon)\b/i, 0],
  [/\b(?:selasa|sel|tuesday|tue)\b/i, 1],
  [/\b(?:rabu|rab|wednesday|wed)\b/i, 2],
  [/\b(?:kamis|kam|thursday|thu)\b/i, 3],
  [/\b(?:jumat|jum'at|jum|friday|fri)\b/i, 4],
  [/\b(?:sabtu|sab|saturday|sat)\b/i, 5],
  [/\b(?:minggu|ahad|sunday|sun)\b/i, 6],
];

const SHORT_DAYS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const SHORT_DAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function findDayIndex(word: string): number | null {
  for (const [re, idx] of DAY_INDEX_MAP) {
    if (re.test(word)) return idx;
  }
  return null;
}

function extractDaysFromClause(clause: string): number[] {
  const days = new Set<number>();

  // 1. Day range: "senin sampai jumat", "senin - jumat", "monday to friday", "mon-fri"
  const rangeRe =
    /\b(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\s*(?:sampai|hingga|s\/d|sd|to|through|[-–—])\s*(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = rangeRe.exec(clause)) !== null) {
    const start = findDayIndex(m[1]);
    const end = findDayIndex(m[2]);
    if (start !== null && end !== null) {
      if (start <= end) {
        for (let d = start; d <= end; d++) days.add(d);
      } else {
        for (let d = start; d <= 6; d++) days.add(d);
        for (let d = 0; d <= end; d++) days.add(d);
      }
    }
  }

  // 2. Collective phrases
  if (/\b(?:setiap\s+hari|tiap\s+hari|every\s*day|daily)\b/i.test(clause)) {
    for (let d = 0; d <= 6; d++) days.add(d);
  }
  if (/\b(?:hari\s+kerja|weekdays?)\b/i.test(clause)) {
    for (let d = 0; d <= 4; d++) days.add(d);
  }
  if (/\b(?:akhir\s+pekan|weekends?)\b/i.test(clause)) {
    days.add(5);
    days.add(6);
  }

  // 3. Individual named days (skip standalone "minggu" when used as "per minggu" / "seminggu")
  const cleanedForDays = clause.replace(/\b(?:per|dalam|tiap|setiap|se)\s*minggu\b/gi, "");
  for (const [re, idx] of DAY_INDEX_MAP) {
    if (re.test(cleanedForDays)) days.add(idx);
  }

  return Array.from(days).sort((a, b) => a - b);
}

function parseClockMinutes(hStr: string, mStr?: string, meridiem?: string): number | null {
  let h = Number(hStr);
  const m = mStr ? Number(mStr) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null;
  if (meridiem) {
    const mer = meridiem.toLowerCase();
    if (mer === "pm" && h < 12) h += 12;
    if (mer === "am" && h === 12) h = 0;
  }
  return h * 60 + m;
}

function extractTimeRangeFromClause(clause: string): { startMin: number | null; endMin: number | null } {
  // Explicit range: "pukul 16.00 WITA sampai 18.00 WITA", "16:00-18:00", "4pm to 6pm"
  const rangeRe =
    /(?:pukul|jam|at)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:wib|wita|wit)?\s*(?:sampai|hingga|s\/d|sd|to|[-–—])\s*(?:pukul|jam)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:wib|wita|wit)?/i;
  const rm = clause.match(rangeRe);
  if (rm && (rm[2] !== undefined || rm[3] !== undefined || rm[5] !== undefined || rm[6] !== undefined || /(?:pukul|jam|wib|wita|wit)/i.test(rm[0]))) {
    const s = parseClockMinutes(rm[1], rm[2], rm[3]);
    const e = parseClockMinutes(rm[4], rm[5], rm[6]);
    if (s !== null && e !== null && e > s && s >= 300 && e <= 1410) {
      return { startMin: s, endMin: e };
    }
  }

  // Single start time: "jam 15:30", "pukul 16.00"
  const singleRe = /(?:pukul|jam|at)\s*(\d{1,2})[:.](\d{2})\s*(am|pm)?/i;
  const sm = clause.match(singleRe);
  if (sm) {
    const s = parseClockMinutes(sm[1], sm[2], sm[3]);
    if (s !== null && s >= 300 && s <= 1350) {
      return { startMin: s, endMin: null };
    }
  }

  return { startMin: null, endMin: null };
}

function extractDurationsFromClause(clause: string): {
  sessionMinutes: number | null;
  weeklyMinutes: number | null;
} {
  let weeklyMinutes: number | null = null;
  let sessionMinutes: number | null = null;

  // Weekly budget: "6 jam per minggu", "6 jam seminggu", "8 hours/week", "10 hrs per week"
  const weeklyHrRe = /(\d+(?:[.,]\d+)?)\s*(?:jam|j|hours?|hrs?)\s*(?:per\s*minggu|\/\s*minggu|seminggu|per\s*week|\/\s*week|a\s*week|weekly)/i;
  const wm = clause.match(weeklyHrRe);
  if (wm) {
    const hrs = Number(wm[1].replace(",", "."));
    if (Number.isFinite(hrs) && hrs > 0 && hrs <= 50) {
      weeklyMinutes = Math.round(hrs * 60);
    }
  }

  // Strip weekly phrase so we don't double-count it as a per-session duration
  const withoutWeekly = wm ? clause.replace(wm[0], "") : clause;

  // Strip travel-duration phrases before parsing session duration so "perjalanan 15 menit" is not mistaken for session length
  const withoutTravel = withoutWeekly.replace(
    /(?:perjalanan|berangkat|jeda\s+berangkat|jarak|waktu\s+tempuh|otw|commute|travel(?:\s+time)?|drive)\s*(?:sekitar|kira-kira|kurang\s+lebih|~)?\s*\d{1,2}\s*(?:menit|mnt|mins?|minutes?)|(?:sekitar|kurang\s+lebih|~)?\s*\d{1,2}\s*(?:menit|mnt|mins?|minutes?)\s*(?:dari\s+rumah|perjalanan|berangkat|ke\s+lokasi|untuk\s+berangkat|away|drive|commute|travel)/gi,
    ""
  );

  // Per-session hours: "2 jam", "1.5 hours"
  const sessHrRe = /(\d+(?:[.,]\d+)?)\s*(?:jam|hours?|hrs?)\b/i;
  const shm = withoutTravel.match(sessHrRe);
  if (shm) {
    const hrs = Number(shm[1].replace(",", "."));
    if (Number.isFinite(hrs) && hrs >= 0.25 && hrs <= 8) {
      sessionMinutes = Math.round(hrs * 60);
    }
  }

  // Per-session minutes: "30 menit", "45 min"
  const sessMinRe = /(\d{2,3})\s*(?:menit|mnt|mins?|minutes?)\b/i;
  const smm = withoutTravel.match(sessMinRe);
  if (smm) {
    const mins = Number(smm[1]);
    if (Number.isFinite(mins) && mins >= 10 && mins <= 360) {
      sessionMinutes = sessionMinutes ? sessionMinutes + mins : mins;
    }
  }

  return { sessionMinutes, weeklyMinutes };
}

function extractPreferredWindowFromClause(clause: string): PreferredTimeWindow | null {
  if (/\b(?:pagi|morning)\b/i.test(clause)) return "morning";
  if (/\b(?:sore|siang|afternoon)\b/i.test(clause)) return "afternoon";
  if (/\b(?:malam|evening|night)\b/i.test(clause)) return "evening";
  if (/\b(?:akhir\s+pekan|weekend|sabtu|minggu|saturday|sunday)\b/i.test(clause)) return "weekend";
  return null;
}

const KNOWN_ACTIVITY_MATCHERS: Array<{
  pattern: RegExp;
  titleId: string;
  titleEn: string;
  category: ScheduleCategory;
  skillSlug: string | null;
}> = [
  {
    pattern: /\b(?:badminton|bulu\s*tangkis)\b/i,
    titleId: "Les Badminton",
    titleEn: "Badminton Training",
    category: "sports",
    skillSlug: null,
  },
  {
    pattern: /\b(?:berenang|renang|swimming|swim)\b/i,
    titleId: "Les Berenang",
    titleEn: "Swimming Practice",
    category: "sports",
    skillSlug: null,
  },
  {
    pattern: /\b(?:basket|basketball|futsal|sepak\s*bola|soccer|tennis|tenis|olahraga|sports?)\b/i,
    titleId: "Latihan Olahraga",
    titleEn: "Sports Training",
    category: "sports",
    skillSlug: null,
  },
  {
    pattern: /\b(?:piano|gitar|guitar|biola|violin|musik|music)\b/i,
    titleId: "Latihan Piano & Musik",
    titleEn: "Piano & Music Practice",
    category: "music",
    skillSlug: "02-music-arts",
  },
  {
    pattern: /\b(?:matematika|math(?:ematics)?|aljabar|algebra|geometri|kalkulus|calculus|rumus)\b/i,
    titleId: "Logika & Latihan Matematika",
    titleEn: "Mathematics & Problem Solving",
    category: "math",
    skillSlug: "01-k12-mathematics",
  },
  {
    pattern: /\b(?:ai|artificial\s+intelligence|machine\s+learning|coding|python|programming|pemrograman)\b/i,
    titleId: "Pengenalan AI & Logika Coding",
    titleEn: "AI & Coding Literacy",
    category: "ai_tech",
    skillSlug: "02-ai-ml-learning",
  },
  {
    pattern: /\b(?:sains|science|fisika|physics|kimia|chemistry|biologi|biology)\b/i,
    titleId: "Eksplorasi Sains",
    titleEn: "Science Mastery",
    category: "school",
    skillSlug: "01-k12-sciences",
  },
  {
    pattern: /\b(?:inggris|english|mandarin|bahasa|speaking|language)\b/i,
    titleId: "Bahasa & Komunikasi",
    titleEn: "Language & Speaking Practice",
    category: "communication",
    skillSlug: "01-k12-languages",
  },
  {
    pattern: /\b(?:finansial|keuangan|finance|investasi|bisnis|business)\b/i,
    titleId: "Literasi Keuangan & Bisnis",
    titleEn: "Financial & Business Literacy",
    category: "finance_biz",
    skillSlug: "06-financial-literacy",
  },
  {
    pattern: /\b(?:statistik|statistics|data\s+analysis|analisis\s+data)\b/i,
    titleId: "Analisis Data & Statistik",
    titleEn: "Data Analysis & Statistics",
    category: "math",
    skillSlug: "03-data-analysis-stats",
  },
];

/**
 * Splits a natural-language learning prompt into activity clauses without tearing apart
 * phrases like "Rabu dan Jumat" or "rumus dan soal".
 */
function splitIntoActivityClauses(prompt: string): string[] {
  const normalized = prompt.replace(/\r?\n/g, ", ").replace(/;/g, ",");
  const roughParts = normalized
    .split(/,\s*|\.\s+(?=[A-Z])/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 4);

  const clauses: string[] = [];
  for (const part of roughParts) {
    // Split on " dan " / " and " ONLY when followed by a clear new learning/activity cue (NOT "Rabu dan Jumat" or "rumus dan soal")
    const subParts = part
      .split(
        /\s+(?:dan|and|serta)\s+(?=(?:les|latihan|belajar|pengenalan|kursus|kelas|persiapan|meningkatkan|menguasai|practice|study|learn|coding|python|piano|music|math|ai\b|badminton|berenang|swimming|bahasa|english|sains|science|statistik|statistics|finansial|finance))/i
      )
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);
    clauses.push(...subParts);
  }
  return clauses;
}

/**
 * Main pure analyzer: extracts detected activities, days, clock ranges, durations, and total weekly load.
 */
export function parsePromptTimingHints(
  prompt: string,
  locale: "id" | "en" = "id"
): PromptTimingAnalysis {
  const trimmed = (prompt || "").trim();
  if (!trimmed) {
    return {
      hasExplicitTiming: false,
      detectedTimezone: null,
      estimatedTotalMinutes: 0,
      detectedActivities: [],
      preferredWindowsDetected: [],
      piiAddressDetected: false,
    };
  }

  const piiCheck = redactResidentialAddressPii(trimmed);
  const globalTravelMin = extractTravelMinutesFromText(trimmed);

  const tzMatch = trimmed.match(/\b(WIB|WITA|WIT|UTC[+-]\d{1,2}|SGT|JST|EST|PST|GMT)\b/i);
  const detectedTimezone = tzMatch ? tzMatch[1].toUpperCase() : null;

  const clauses = splitIntoActivityClauses(trimmed);
  const detectedActivities: DetectedPromptActivity[] = [];
  const prefWinSet = new Set<PreferredTimeWindow>();

  for (const clause of clauses) {
    const days = extractDaysFromClause(clause);
    const { startMin, endMin } = extractTimeRangeFromClause(clause);
    const { sessionMinutes, weeklyMinutes } = extractDurationsFromClause(clause);
    const preferredWindow = extractPreferredWindowFromClause(clause);
    if (preferredWindow) prefWinSet.add(preferredWindow);

    const matchedKnown = KNOWN_ACTIVITY_MATCHERS.find((m) => m.pattern.test(clause));
    const hasTimingSignal =
      days.length > 0 ||
      startMin !== null ||
      endMin !== null ||
      sessionMinutes !== null ||
      weeklyMinutes !== null;

    if (!matchedKnown && !hasTimingSignal) continue;

    const effectiveSessionMin =
      startMin !== null && endMin !== null
        ? endMin - startMin
        : sessionMinutes;

    const title = matchedKnown
      ? locale === "id"
        ? matchedKnown.titleId
        : matchedKnown.titleEn
      : clause
          .replace(/\b(?:anak\s+saya|saya\s+ingin|ingin|i\s+want\s+to)\b/gi, "")
          .trim()
          .slice(0, 48) || (locale === "id" ? "Sesi Belajar" : "Study Session");

    const category = matchedKnown?.category ?? "learning_meta";
    const clauseTravelMin = extractTravelMinutesFromText(clause);
    const isOnlineCue = /\b(?:online|zoom|daring|virtual)\b/i.test(clause);
    const isOnsiteCue =
      category === "sports" ||
      category === "school" ||
      clauseTravelMin !== null ||
      /\b(?:di\s+luar|lapangan|gor\b|kolam|klub|club|studio|gym|tempat\s+les)\b/i.test(clause);
    const locationMode: ActivityLocationMode = isOnlineCue
      ? "online"
      : isOnsiteCue
        ? "onsite"
        : "home";
    const travelBeforeMin =
      locationMode === "onsite"
        ? (clauseTravelMin ?? (category === "sports" && globalTravelMin ? globalTravelMin : 15))
        : 0;
    const travelAfterMin =
      locationMode === "onsite" && category === "sports" ? travelBeforeMin : 0;

    detectedActivities.push({
      title,
      category,
      skillSlug: matchedKnown?.skillSlug ?? null,
      days,
      startMin,
      endMin,
      sessionMinutes: effectiveSessionMin,
      weeklyMinutes,
      preferredWindow,
      locationMode,
      travelBeforeMin,
      travelAfterMin,
      rawClause: clause,
    });
  }

  // Compute realistic weekly total minutes across detected activities
  let estimatedTotalMinutes = 0;
  let anyExplicitTiming = false;
  for (const act of detectedActivities) {
    if (
      act.days.length > 0 ||
      act.startMin !== null ||
      act.sessionMinutes !== null ||
      act.weeklyMinutes !== null
    ) {
      anyExplicitTiming = true;
    }

    if (act.weeklyMinutes !== null) {
      estimatedTotalMinutes += act.weeklyMinutes;
    } else if (act.days.length > 0) {
      const perDay = act.sessionMinutes ?? 45;
      estimatedTotalMinutes += act.days.length * perDay;
    } else if (act.sessionMinutes !== null) {
      estimatedTotalMinutes += act.sessionMinutes * 2;
    }
  }

  // Also detect standalone weekly hour mention even without named activities
  if (!anyExplicitTiming) {
    const globalDur = extractDurationsFromClause(trimmed);
    const globalDays = extractDaysFromClause(trimmed);
    const globalTime = extractTimeRangeFromClause(trimmed);
    if (globalDur.weeklyMinutes !== null || globalDays.length > 0 || globalTime.startMin !== null) {
      anyExplicitTiming = true;
      estimatedTotalMinutes =
        globalDur.weeklyMinutes ??
        (globalDays.length > 0 ? globalDays.length * (globalDur.sessionMinutes ?? 45) : 0);
    }
  }

  return {
    hasExplicitTiming: anyExplicitTiming,
    detectedTimezone,
    estimatedTotalMinutes,
    detectedActivities,
    preferredWindowsDetected: Array.from(prefWinSet),
    piiAddressDetected: piiCheck.redacted,
  };
}

/** Formats a detected activity into a crisp UI chip label (e.g. "Les Badminton · Rab, Jum · 16:00–18:00 · Berangkat 15m") */
export function formatDetectedActivityChip(
  act: DetectedPromptActivity,
  locale: "id" | "en"
): string {
  const dayNames = locale === "id" ? SHORT_DAYS_ID : SHORT_DAYS_EN;
  const parts: string[] = [act.title];

  if (act.days.length === 5 && act.days[0] === 0 && act.days[4] === 4) {
    parts.push(locale === "id" ? "Sen–Jum" : "Mon–Fri");
  } else if (act.days.length === 7) {
    parts.push(locale === "id" ? "Setiap hari" : "Daily");
  } else if (act.days.length > 0) {
    parts.push(act.days.map((d) => dayNames[d]).join(", "));
  }

  if (act.startMin !== null && act.endMin !== null) {
    parts.push(`${minutesToHHMM(act.startMin)}–${minutesToHHMM(act.endMin)}`);
  } else if (act.weeklyMinutes !== null) {
    const hrs = +(act.weeklyMinutes / 60).toFixed(1);
    parts.push(locale === "id" ? `${hrs}j/mg` : `${hrs}h/wk`);
  } else if (act.sessionMinutes !== null) {
    parts.push(`${act.sessionMinutes}m`);
  }

  if (act.travelBeforeMin > 0) {
    parts.push(
      locale === "id" ? `Berangkat ${act.travelBeforeMin}m` : `${act.travelBeforeMin}m travel`
    );
  }

  return parts.join(" · ");
}
