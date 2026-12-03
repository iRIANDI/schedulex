import { describe, expect, it } from "vitest";
import type { LearnerProfile, ScheduleBlock } from "@/types/schedule";
import {
  CITY_PRESETS,
  computeSolarSunsetMinutes,
  computeWeeklySabbathWindow,
  evaluateBlockAgainstSabbath,
  formatTimezoneShort,
  hhmmToMinutes,
  minutesToHHMM,
  reconcileProfileCityCoordinates,
  syncSabbathSunsetBlocks,
} from "@/lib/sunset-sabbath";

describe("sunset-sabbath astronomical & conflict engine", () => {
  it("converts between HH:MM strings and minutes accurately", () => {
    expect(hhmmToMinutes("07:30")).toBe(450);
    expect(hhmmToMinutes("23:59")).toBe(1439);
    expect(minutesToHHMM(450)).toBe("07:30");
    expect(minutesToHHMM(0)).toBe("00:00");
    expect(minutesToHHMM(9999)).toBe("23:59");
  });

  it("computes realistic equatorial sunset times for Jakarta (WIB)", () => {
    const juneDate = new Date("2026-06-19T12:00:00Z");
    const sunsetMin = computeSolarSunsetMinutes(juneDate, -6.2088, 106.8456, 7);
    // Jakarta sunset is always between 17:30 (1050m) and 18:25 (1105m)
    expect(sunsetMin).toBeGreaterThanOrEqual(1050);
    expect(sunsetMin).toBeLessThanOrEqual(1105);
  });

  it("detects high-severity Friday post-sunset and Saturday pre-sunset Sabbath conflicts", () => {
    const profile = {
      latitude: -6.2088,
      longitude: 106.8456,
      tzOffsetHours: 7,
      sabbathEnabled: true,
      sabbathStartDow: 4,
      sabbathEndDow: 5,
      sabbathBufferMin: 30,
    };
    const win = computeWeeklySabbathWindow(new Date("2026-06-19T00:00:00Z"), profile);

    const fridayLate = evaluateBlockAgainstSabbath(
      {
        id: "b-fri",
        dayOfWeek: 4,
        startMin: win.fridaySunsetMin - 10,
        endMin: win.fridaySunsetMin + 30,
        sabbathPolicy: "protect",
        objectTitle: "Coding Club",
        deletedAt: null,
      },
      win,
      profile
    );
    expect(fridayLate?.severity).toBe("high");
    expect(fridayLate?.suggestedEndMin).toBe(win.prepStartMin);

    const saturdayMorning = evaluateBlockAgainstSabbath(
      {
        id: "b-sat",
        dayOfWeek: 5,
        startMin: 9 * 60,
        endMin: 10 * 60,
        sabbathPolicy: "protect",
        objectTitle: "Math Drill",
        deletedAt: null,
      },
      win,
      profile
    );
    expect(saturdayMorning?.severity).toBe("high");
    expect(saturdayMorning?.suggestedDayOfWeek).toBe(6);

    const sabbathAllowed = evaluateBlockAgainstSabbath(
      {
        id: "b-ok",
        dayOfWeek: 5,
        startMin: 9 * 60,
        endMin: 11 * 60,
        sabbathPolicy: "worship_allowed",
        objectTitle: "Ibadah Sabat",
        deletedAt: null,
      },
      win,
      profile
    );
    expect(sabbathAllowed).toBeNull();
  });

  it("computes accurate local WITA sunset for Denpasar / Bali (~18:27 Dec) vs Manado (~17:32 Dec) with local dates", () => {
    const dec4 = new Date(2026, 11, 4, 7, 0, 0);
    const denpasar = CITY_PRESETS.find((c) => c.id === "denpasar")!;
    const manado = CITY_PRESETS.find((c) => c.id === "manado")!;

    const denWin = computeWeeklySabbathWindow(dec4, {
      latitude: denpasar.latitude,
      longitude: denpasar.longitude,
      tzOffsetHours: denpasar.tzOffsetHours,
      sabbathStartDow: 4,
      sabbathEndDow: 5,
      sabbathBufferMin: 30,
    });
    const manWin = computeWeeklySabbathWindow(dec4, {
      latitude: manado.latitude,
      longitude: manado.longitude,
      tzOffsetHours: manado.tzOffsetHours,
      sabbathStartDow: 4,
      sabbathEndDow: 5,
      sabbathBufferMin: 30,
    });

    // Local YYYY-MM-DD must stay 2026-12-04 / 2026-12-05 (never UTC-shifted back a day!)
    expect(denWin.fridayDate).toBe("2026-12-04");
    expect(denWin.saturdayDate).toBe("2026-12-05");
    // Denpasar is ~55 min later than Manado in December even though both share WITA (UTC+8)
    expect(denWin.fridaySunsetMin - manWin.fridaySunsetMin).toBeGreaterThanOrEqual(50);
    expect(minutesToHHMM(denWin.fridaySunsetMin)).toBe("18:27");
    expect(minutesToHHMM(manWin.fridaySunsetMin)).toBe("17:32");
    expect(formatTimezoneShort(8)).toBe("WITA");
    expect(formatTimezoneShort(7)).toBe("WIB");
    expect(formatTimezoneShort(9)).toBe("WIT");
  });

  it("auto-syncs legacy Manado Sunset blocks to Denpasar / Bali WITA when city changes and stays idempotent", () => {
    const denpasar = CITY_PRESETS.find((c) => c.id === "denpasar")!;
    const driftedProfile = {
      id: "01J00000000000000000000000",
      displayName: "Maverick",
      birthDate: "2017-04-06",
      cityName: denpasar.label,
      timezone: "Asia/Makassar",
      tzOffsetHours: 8,
      latitude: 1.4748, // accidentally drifted Manado lat
      longitude: 124.8421, // accidentally drifted Manado lon
      sabbathEnabled: true,
      sabbathStartDow: 4,
      sabbathEndDow: 5,
      sabbathBufferMin: 30,
      targetSleepHours: 9,
      schoolWindows: [],
      version: 1,
      updatedAt: "2026-12-04T00:00:00Z",
    } as unknown as LearnerProfile;

    const healed = reconcileProfileCityCoordinates(driftedProfile);
    expect(healed.latitude).toBe(denpasar.latitude);
    expect(healed.longitude).toBe(denpasar.longitude);

    const win = computeWeeklySabbathWindow(new Date(2026, 11, 4, 7, 0, 0), healed);
    const legacyBlocks: ScheduleBlock[] = [
      {
        id: "b-open",
        profileId: healed.id,
        catalogObjectId: null,
        skillSlug: null,
        objectTitle: "Sunset: Ibadah Pembukaan Sabat",
        category: "sabbath",
        recurrenceType: "weekly",
        dayOfWeek: 4,
        startMin: 17 * 60 + 32,
        endMin: 18 * 60 + 32,
        modePreset: "normal",
        isLocked: true,
        sabbathPolicy: "worship_allowed",
        notes: "",
        targetAgeBand: "6-9",
        completedDates: [],
        version: 1,
        updatedAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "b-close",
        profileId: healed.id,
        catalogObjectId: null,
        skillSlug: null,
        objectTitle: "Sunset: Penutupan Sabat",
        category: "sabbath",
        recurrenceType: "weekly",
        dayOfWeek: 5,
        startMin: 17 * 60 + 3,
        endMin: 17 * 60 + 48,
        modePreset: "normal",
        isLocked: true,
        sabbathPolicy: "worship_allowed",
        notes: "",
        targetAgeBand: "6-9",
        completedDates: [],
        version: 1,
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ];

    const first = syncSabbathSunsetBlocks(legacyBlocks, win, healed, "2026-12-04T01:00:00Z");
    expect(first.changedBlocks).toHaveLength(2);
    expect(minutesToHHMM(first.nextBlocks[0].startMin)).toBe("18:27");
    expect(minutesToHHMM(first.nextBlocks[0].endMin)).toBe("19:27");
    expect(minutesToHHMM(first.nextBlocks[1].startMin)).toBe("17:58");
    expect(minutesToHHMM(first.nextBlocks[1].endMin)).toBe("18:43");

    // Second run must be a strict no-op (idempotent)
    const second = syncSabbathSunsetBlocks(first.nextBlocks, win, healed, "2026-12-04T01:05:00Z");
    expect(second.changedBlocks).toHaveLength(0);
  });
});
