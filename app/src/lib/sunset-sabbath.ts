import type {
  LearnerProfile,
  SabbathConflict,
  ScheduleBlock,
  SunsetWindow,
} from "@/types/schedule";
import {
  FEATURED_CITY_PRESETS,
  formatUtcOffsetLabel,
  getTimezoneOffsetHoursForDate,
  resolveCoordinatesForTimezone,
  type CityCoordinatePreset,
} from "./world-timezones";

export type { CityCoordinatePreset };
export const CITY_PRESETS: CityCoordinatePreset[] = FEATURED_CITY_PRESETS;

export function formatTimezoneShort(
  offsetHours?: number,
  timezone?: string | null,
  date: Date = new Date()
): string {
  const tz = (timezone || "").trim();
  if (tz === "Asia/Jakarta" || tz === "Asia/Pontianak") return "WIB";
  if (tz === "Asia/Makassar" || tz === "Asia/Ujung_Pandang") return "WITA";
  if (tz === "Asia/Jayapura") return "WIT";

  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        timeZoneName: "short",
      }).formatToParts(date);
      const abbr = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
      // Use clean named abbreviations (EST, EDT, PST, GMT, BST, CET, JST, etc.)
      if (abbr && !/^GMT[+-]/i.test(abbr)) {
        return abbr;
      }
    } catch {
      // Fall through to clean UTC±H[:MM] formatting
    }
    const resolvedOff = getTimezoneOffsetHoursForDate(tz, date, offsetHours ?? 0);
    return formatCompactUtcOffset(resolvedOff);
  }

  if (offsetHours === 7) return "WIB";
  if (offsetHours === 8) return "WITA";
  if (offsetHours === 9) return "WIT";
  const n = Number.isFinite(offsetHours) ? Number(offsetHours) : 8;
  return formatCompactUtcOffset(n);
}

function formatCompactUtcOffset(offsetHours: number): string {
  const totalMins = Math.round(offsetHours * 60);
  if (totalMins === 0) return "UTC";
  const sign = totalMins > 0 ? "+" : "-";
  const absMins = Math.abs(totalMins);
  const h = Math.floor(absMins / 60);
  const m = absMins % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}

export { formatUtcOffsetLabel, getTimezoneOffsetHoursForDate };

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function minutesToHHMM(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  const h = String(Math.floor(clamped / 60)).padStart(2, "0");
  const m = String(clamped % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export function hhmmToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

/**
 * Pure astronomical NOAA solar sunset calculation (no external network API required).
 * Returns local sunset time in minutes from midnight (0..1439).
 */
export function computeSolarSunsetMinutes(
  date: Date,
  latitude: number,
  longitude: number,
  tzOffsetHours: number
): number {
  // Pure calendar day-of-year (UTC noon math prevents any local DST ±1 day shift)
  const dayOfYear = Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(date.getFullYear(), 0, 0)) /
      86400000
  );

  const degToRad = (deg: number) => (deg * Math.PI) / 180;
  const radToDeg = (rad: number) => (rad * 180) / Math.PI;

  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = degToRad(latitude);
  const zenithRad = degToRad(90.833);
  const cosHa =
    Math.cos(zenithRad) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);

  // Clamp for polar edge cases
  const clampedCosHa = Math.max(-0.999, Math.min(0.999, cosHa));
  const haDeg = radToDeg(Math.acos(clampedCosHa));

  // Sunset occurs at solar noon + hour angle
  const solarNoonUtcMin = 720 - 4 * longitude - eqTime;
  const sunsetUtcMin = solarNoonUtcMin + 4 * haDeg;
  const localSunsetMin = Math.round(sunsetUtcMin + tzOffsetHours * 60);

  return ((localSunsetMin % 1440) + 1440) % 1440;
}

/**
 * Given any date within a week, find the Monday (dayOfWeek=0) of that week,
 * then compute Friday (4) and Saturday (5) solar sunset times dynamically.
 */
export function computeWeeklySabbathWindow(
  referenceDate: Date,
  profile: Pick<
    LearnerProfile,
    "latitude" | "longitude" | "tzOffsetHours" | "sabbathStartDow" | "sabbathEndDow" | "sabbathBufferMin"
  > & { timezone?: string }
): SunsetWindow {
  // JS getDay(): 0=Sun..6=Sat -> convert to Mon=0..Sun=6
  const jsDay = referenceDate.getDay();
  const monOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + monOffset
  );

  const friday = new Date(monday);
  friday.setDate(monday.getDate() + profile.sabbathStartDow);

  const saturday = new Date(monday);
  saturday.setDate(monday.getDate() + profile.sabbathEndDow);

  // DST-aware offset lookup on each exact Friday & Saturday when an IANA timezone is set
  const fridayTzOffset = profile.timezone
    ? getTimezoneOffsetHoursForDate(profile.timezone, friday, profile.tzOffsetHours)
    : profile.tzOffsetHours;
  const saturdayTzOffset = profile.timezone
    ? getTimezoneOffsetHoursForDate(profile.timezone, saturday, profile.tzOffsetHours)
    : profile.tzOffsetHours;

  const fridaySunsetMin = computeSolarSunsetMinutes(
    friday,
    profile.latitude,
    profile.longitude,
    fridayTzOffset
  );
  const saturdaySunsetMin = computeSolarSunsetMinutes(
    saturday,
    profile.latitude,
    profile.longitude,
    saturdayTzOffset
  );

  return {
    fridayDate: formatLocalYmd(friday),
    saturdayDate: formatLocalYmd(saturday),
    fridaySunsetMin,
    saturdaySunsetMin,
    prepStartMin: Math.max(0, fridaySunsetMin - profile.sabbathBufferMin),
  };
}

const SUNSET_OPENING_RE = /sunset|pembukaan\s*sabat|sabbath\s*opening/i;
const SUNSET_CLOSING_RE = /sunset|penutupan\s*sabat|tutup\s*sabat|sabbath\s*closing/i;

/**
 * Reconciles a profile's coordinates & timezone offset against `CITY_PRESETS`
 * if `cityName` matches a known preset whose coordinates drifted.
 */
export function reconcileProfileCityCoordinates(profile: LearnerProfile): LearnerProfile {
  const norm = (profile.cityName || "").trim().toLowerCase();
  if (norm) {
    const preset = CITY_PRESETS.find(
      (c) => c.label.toLowerCase() === norm || norm.startsWith(c.id.toLowerCase())
    );
    if (preset) {
      const sameCoords =
        Math.abs(profile.latitude - preset.latitude) < 0.01 &&
        Math.abs(profile.longitude - preset.longitude) < 0.01 &&
        profile.tzOffsetHours === preset.tzOffsetHours &&
        profile.timezone === preset.timezone;
      if (sameCoords) return profile;
      return {
        ...profile,
        timezone: preset.timezone,
        tzOffsetHours: preset.tzOffsetHours,
        latitude: preset.latitude,
        longitude: preset.longitude,
      };
    }
  }

  // Global IANA timezone: keep DST-aware tzOffsetHours fresh & heal coordinates if missing/drifted
  if (profile.timezone) {
    const liveOff = getTimezoneOffsetHoursForDate(profile.timezone, new Date(), profile.tzOffsetHours);
    const hasValidCoords =
      Number.isFinite(profile.latitude) &&
      Number.isFinite(profile.longitude) &&
      !(Math.abs(profile.latitude) < 0.001 && Math.abs(profile.longitude) < 0.001);
    const fallbackCoords = hasValidCoords
      ? { latitude: profile.latitude, longitude: profile.longitude }
      : resolveCoordinatesForTimezone(profile.timezone, liveOff);

    if (
      Math.abs(profile.tzOffsetHours - liveOff) > 0.01 ||
      !hasValidCoords
    ) {
      return {
        ...profile,
        tzOffsetHours: liveOff,
        latitude: fallbackCoords.latitude,
        longitude: fallbackCoords.longitude,
      };
    }
  }

  return profile;
}

/**
 * Automatically aligns Friday "Sunset: Ibadah Pembukaan Sabat", Saturday "Sunset: Penutupan Sabat",
 * and any Saturday post-Sabbath activity to the astronomical sunset of the learner's selected city & timezone.
 * Returns only blocks whose startMin/endMin actually changed so saves remain minimal & idempotent.
 */
export function syncSabbathSunsetBlocks(
  blocks: ScheduleBlock[],
  sabbathWindow: SunsetWindow,
  profile: Pick<LearnerProfile, "sabbathEnabled" | "sabbathStartDow" | "sabbathEndDow">,
  nowIso: string = new Date().toISOString()
): { changedBlocks: ScheduleBlock[]; nextBlocks: ScheduleBlock[] } {
  if (!profile.sabbathEnabled) {
    return { changedBlocks: [], nextBlocks: blocks };
  }

  const changedBlocks: ScheduleBlock[] = [];
  const nextBlocks = blocks.map((b) => {
    if (b.deletedAt) return b;

    const title = b.objectTitle || "";

    // 1. Friday Sunset Opening block -> anchor startMin directly at fridaySunsetMin
    if (
      b.category === "sabbath" &&
      b.dayOfWeek === profile.sabbathStartDow &&
      SUNSET_OPENING_RE.test(title)
    ) {
      const dur = Math.max(30, Math.min(180, b.endMin - b.startMin || 60));
      const targetStart = sabbathWindow.fridaySunsetMin;
      const targetEnd = Math.min(23 * 60 + 55, targetStart + dur);
      if (b.startMin === targetStart && b.endMin === targetEnd) return b;
      const updated: ScheduleBlock = {
        ...b,
        startMin: targetStart,
        endMin: targetEnd,
        version: b.version + 1,
        updatedAt: nowIso,
      };
      changedBlocks.push(updated);
      return updated;
    }

    // 2. Saturday Sunset Closing block -> anchor 30m before saturdaySunsetMin through +15m after
    if (
      b.category === "sabbath" &&
      b.dayOfWeek === profile.sabbathEndDow &&
      SUNSET_CLOSING_RE.test(title)
    ) {
      const dur = Math.max(30, Math.min(120, b.endMin - b.startMin || 45));
      const targetStart = Math.max(15 * 60, sabbathWindow.saturdaySunsetMin - 30);
      const targetEnd = Math.min(23 * 60 + 55, targetStart + dur);
      if (b.startMin === targetStart && b.endMin === targetEnd) return b;
      const updated: ScheduleBlock = {
        ...b,
        startMin: targetStart,
        endMin: targetEnd,
        version: b.version + 1,
        updatedAt: nowIso,
      };
      changedBlocks.push(updated);
      return updated;
    }

    // 3. Saturday post-Sabbath protected block (e.g. evening family activity) that would now start before new sunset
    if (
      b.dayOfWeek === profile.sabbathEndDow &&
      b.sabbathPolicy === "protect" &&
      b.startMin >= 16 * 60 &&
      b.startMin < sabbathWindow.saturdaySunsetMin + 15
    ) {
      const dur = Math.max(30, b.endMin - b.startMin);
      const targetStart = Math.min(22 * 60, sabbathWindow.saturdaySunsetMin + 30);
      const targetEnd = Math.min(23 * 60 + 30, targetStart + dur);
      if (b.startMin === targetStart && b.endMin === targetEnd) return b;
      const updated: ScheduleBlock = {
        ...b,
        startMin: targetStart,
        endMin: targetEnd,
        version: b.version + 1,
        updatedAt: nowIso,
      };
      changedBlocks.push(updated);
      return updated;
    }

    return b;
  });

  return { changedBlocks, nextBlocks };
}

export function evaluateBlockAgainstSabbath(
  block: Pick<
    ScheduleBlock,
    "id" | "dayOfWeek" | "startMin" | "endMin" | "sabbathPolicy" | "objectTitle" | "deletedAt"
  >,
  sabbathWindow: SunsetWindow,
  profile: Pick<LearnerProfile, "sabbathEnabled" | "sabbathStartDow" | "sabbathEndDow" | "sabbathBufferMin">
): SabbathConflict | null {
  if (!profile.sabbathEnabled || block.deletedAt) return null;
  if (block.sabbathPolicy !== "protect") return null;

  if (block.dayOfWeek === profile.sabbathStartDow) {
    if (block.endMin > sabbathWindow.fridaySunsetMin) {
      return {
        blockId: block.id,
        severity: "high",
        reason: `"${block.objectTitle}" (${minutesToHHMM(block.startMin)}–${minutesToHHMM(
          block.endMin
        )}) melewati Sunset Jumat (${minutesToHHMM(sabbathWindow.fridaySunsetMin)}).`,
        suggestedEndMin: sabbathWindow.prepStartMin,
      };
    }
    if (profile.sabbathBufferMin > 0 && block.endMin > sabbathWindow.prepStartMin) {
      return {
        blockId: block.id,
        severity: "warn",
        reason: `"${block.objectTitle}" berakhir ${minutesToHHMM(
          block.endMin
        )}, terlalu dekat dengan Sunset (${minutesToHHMM(
          sabbathWindow.fridaySunsetMin
        )}). Disarankan selesai maksimal ${minutesToHHMM(
          sabbathWindow.prepStartMin
        )} untuk persiapan Sabat.`,
        suggestedEndMin: sabbathWindow.prepStartMin,
      };
    }
  }

  if (
    block.dayOfWeek === profile.sabbathEndDow &&
    block.startMin < sabbathWindow.saturdaySunsetMin
  ) {
    return {
      blockId: block.id,
      severity: "high",
      reason: `"${block.objectTitle}" (${minutesToHHMM(block.startMin)}–${minutesToHHMM(
        block.endMin
      )}) masuk ke jam Sabat sebelum Sunset Sabtu (${minutesToHHMM(
        sabbathWindow.saturdaySunsetMin
      )}).`,
      suggestedDayOfWeek: 6, // Move to Sunday
    };
  }

  return null;
}
