import type {
  LearnerProfile,
  ScheduleBlock,
  ScheduleCatalogObject,
  ScheduleCategory,
  SabbathPolicy,
} from "@/types/schedule";
import { hhmmToMinutes, minutesToHHMM } from "./sunset-sabbath";
import { generateUlid, isValidUlid } from "./ulid";

const DAY_NAMES_ID = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
];

const ICS_BYDAY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

function csvCell(val: string | number | boolean | null | undefined): string {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
  }
  return rows;
}

/**
 * Serialize weekly schedule blocks into Google Sheets-compatible CSV (RFC 4180).
 */
export function exportScheduleBlocksToGoogleSheetsCSV(
  blocks: ScheduleBlock[]
): string {
  const headers = [
    "ID",
    "Day_Index",
    "Day_Name",
    "Start_Local",
    "End_Local",
    "Object_Title",
    "Catalog_Object_ID",
    "Skill_Slug",
    "Category",
    "Mode_Preset",
    "Is_Locked",
    "Sabbath_Policy",
    "Target_Age_Band",
    "Notes",
    "Completed_Dates",
    "Updated_At",
  ];

  const lines = [headers.join(",")];
  const sorted = [...blocks]
    .filter((b) => !b.deletedAt)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMin - b.startMin);

  for (const b of sorted) {
    lines.push(
      [
        b.id,
        b.dayOfWeek,
        DAY_NAMES_ID[b.dayOfWeek] ?? "Senin",
        minutesToHHMM(b.startMin),
        minutesToHHMM(b.endMin),
        b.objectTitle,
        b.catalogObjectId ?? "",
        b.skillSlug ?? "",
        b.category,
        b.modePreset,
        b.isLocked ? "TRUE" : "FALSE",
        b.sabbathPolicy,
        b.targetAgeBand ?? "all",
        b.notes,
        (b.completedDates || []).join(";"),
        b.updatedAt,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return lines.join("\n");
}

/**
 * Parse rows exported/edited in Google Sheets back into ULID-keyed ScheduleBlock objects.
 */
export function parseScheduleBlocksFromGoogleSheetsCSV(
  csvText: string,
  profileId: string
): ScheduleBlock[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const headerMap = new Map<string, number>();
  rows[0].forEach((h, i) => headerMap.set(h.trim().toLowerCase(), i));

  const get = (row: string[], key: string, fallback = ""): string => {
    const idx = headerMap.get(key);
    return idx !== undefined && row[idx] !== undefined ? row[idx].trim() : fallback;
  };

  const nowIso = new Date().toISOString();
  const parsed: ScheduleBlock[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const title = get(row, "object_title");
    if (!title) continue;

    const dayIdxRaw = Number(get(row, "day_index", "0"));
    const dayOfWeek = Number.isNaN(dayIdxRaw)
      ? Math.max(0, DAY_NAMES_ID.indexOf(get(row, "day_name")))
      : Math.max(0, Math.min(6, dayIdxRaw));

    const startMin = hhmmToMinutes(get(row, "start_local", "08:00"));
    let endMin = hhmmToMinutes(get(row, "end_local", "08:30"));
    if (endMin <= startMin) endMin = Math.min(1439, startMin + 30);

    const sabbathRaw = get(row, "sabbath_policy", "protect") as SabbathPolicy;
    const sabbathPolicy: SabbathPolicy = ["protect", "worship_allowed", "rest_allowed"].includes(
      sabbathRaw
    )
      ? sabbathRaw
      : "protect";

    const rawId = get(row, "id");
    const completedRaw = get(row, "completed_dates");
    parsed.push({
      id: isValidUlid(rawId) ? rawId : generateUlid(),
      profileId,
      catalogObjectId: get(row, "catalog_object_id") || null,
      skillSlug: get(row, "skill_slug") || null,
      objectTitle: title,
      category: (get(row, "category", "learning_meta") as ScheduleCategory) || "learning_meta",
      recurrenceType: "weekly",
      dayOfWeek,
      startMin,
      endMin,
      modePreset: get(row, "mode_preset", "normal") || "normal",
      isLocked: get(row, "is_locked").toUpperCase() === "TRUE",
      sabbathPolicy,
      notes: get(row, "notes"),
      targetAgeBand: (get(row, "target_age_band", "all") as ScheduleBlock["targetAgeBand"]) || "all",
      completedDates: completedRaw ? completedRaw.split(";").filter(Boolean) : [],
      version: 1,
      updatedAt: get(row, "updated_at") || nowIso,
    });
  }

  return parsed;
}

/**
 * Export age-progressed Skill Catalog summary to CSV for Google Sheets planning.
 */
export function exportCatalogObjectsToCSV(items: ScheduleCatalogObject[]): string {
  const headers = [
    "ID",
    "Catalog_Key",
    "Parent_Skill",
    "Phase",
    "Kind",
    "Title",
    "Category",
    "Min_Age",
    "Max_Age",
    "Duration_Min",
    "Sabbath_Allowed",
    "Summary",
  ];
  const lines = [headers.join(",")];
  for (const item of items) {
    lines.push(
      [
        item.id,
        item.catalogKey ?? "",
        item.parentSkillSlug,
        item.phase,
        item.objectKind,
        item.title,
        item.category,
        item.minAge,
        item.maxAge,
        item.defaultDurationMin,
        item.sabbathAllowed ? "TRUE" : "FALSE",
        item.summary,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return lines.join("\n");
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Export weekly recurring schedule blocks to standard RFC 5545 .ics (Google Calendar / Apple Calendar).
 */
export function exportScheduleBlocksToICS(
  blocks: ScheduleBlock[],
  profile: LearnerProfile,
  referenceDate: Date = new Date()
): string {
  const jsDay = referenceDate.getDay();
  const monOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + monOffset
  );

  const fmtDate = (d: Date, mins: number): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const h = String(Math.floor(mins / 60)).padStart(2, "0");
    const min = String(mins % 60).padStart(2, "0");
    return `${y}${m}${day}T${h}${min}00`;
  };

  const dtStamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const tzid = profile.timezone || "Asia/Makassar";

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Human Skill Tree//Dynamic Schedule OS//ID",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(`Jadwal Skill Tree - ${profile.displayName}`)}`,
    `X-WR-TIMEZONE:${tzid}`,
  ];

  const active = blocks
    .filter((b) => !b.deletedAt)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMin - b.startMin);

  for (const b of active) {
    const eventDay = new Date(monday);
    eventDay.setDate(monday.getDate() + b.dayOfWeek);
    const byDay = ICS_BYDAY[b.dayOfWeek] ?? "MO";

    lines.push(
      "BEGIN:VEVENT",
      `UID:${b.id}@humanskilltree.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;TZID=${tzid}:${fmtDate(eventDay, b.startMin)}`,
      `DTEND;TZID=${tzid}:${fmtDate(eventDay, b.endMin)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
      `SUMMARY:${escapeIcsText(b.objectTitle)}`,
      `DESCRIPTION:${escapeIcsText(
        [b.notes, b.skillSlug ? `Skill: ${b.skillSlug}` : "", `Mode: ${b.modePreset}`]
          .filter(Boolean)
          .join(" | ")
      )}`,
      `CATEGORIES:${escapeIcsText(b.category)}`,
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export interface WorkspaceBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  profile: LearnerProfile;
  blocks: ScheduleBlock[];
  customCatalogObjects?: ScheduleCatalogObject[];
}

export function exportScheduleWorkspaceJSON(payload: WorkspaceBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function parseScheduleWorkspaceJSON(raw: string): WorkspaceBackupPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceBackupPayload>;
    if (!parsed || !parsed.profile || !Array.isArray(parsed.blocks)) return null;
    return {
      schemaVersion: Number(parsed.schemaVersion || 1),
      exportedAt: String(parsed.exportedAt || new Date().toISOString()),
      profile: parsed.profile,
      blocks: parsed.blocks,
      customCatalogObjects: Array.isArray(parsed.customCatalogObjects)
        ? parsed.customCatalogObjects
        : [],
    };
  } catch {
    return null;
  }
}
