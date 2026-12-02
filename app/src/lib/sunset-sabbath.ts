import type {
  LearnerProfile,
  SabbathConflict,
  ScheduleBlock,
  SunsetWindow,
} from "@/types/schedule";

export interface CityCoordinatePreset {
  id: string;
  label: string;
  timezone: string;
  tzOffsetHours: number;
  latitude: number;
  longitude: number;
}

export const CITY_PRESETS: CityCoordinatePreset[] = [
  { id: "manado", label: "Manado (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: 1.4748, longitude: 124.8421 },
  { id: "makassar", label: "Makassar (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -5.1477, longitude: 119.4327 },
  { id: "balikpapan", label: "Balikpapan (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -1.2379, longitude: 116.8529 },
  { id: "denpasar", label: "Denpasar / Bali (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -8.6705, longitude: 115.2126 },
  { id: "kupang", label: "Kupang (WITA)", timezone: "Asia/Makassar", tzOffsetHours: 8, latitude: -10.1772, longitude: 123.607 },
  { id: "jakarta", label: "Jakarta (WIB)", timezone: "Asia/Jakarta", tzOffsetHours: 7, latitude: -6.2088, longitude: 106.8456 },
  { id: "jayapura", label: "Jayapura (WIT)", timezone: "Asia/Jayapura", tzOffsetHours: 9, latitude: -2.5916, longitude: 140.669 },
];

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
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const diffMs = date.getTime() - startOfYear.getTime();
  const dayOfYear = Math.floor(diffMs / 86400000);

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
  >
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

  const fridaySunsetMin = computeSolarSunsetMinutes(
    friday,
    profile.latitude,
    profile.longitude,
    profile.tzOffsetHours
  );
  const saturdaySunsetMin = computeSolarSunsetMinutes(
    saturday,
    profile.latitude,
    profile.longitude,
    profile.tzOffsetHours
  );

  return {
    fridayDate: friday.toISOString().slice(0, 10),
    saturdayDate: saturday.toISOString().slice(0, 10),
    fridaySunsetMin,
    saturdaySunsetMin,
    prepStartMin: Math.max(0, fridaySunsetMin - profile.sabbathBufferMin),
  };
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
