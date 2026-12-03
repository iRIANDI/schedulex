import { describe, expect, it } from "vitest";
import {
  computeSolarSunsetMinutes,
  computeWeeklySabbathWindow,
  evaluateBlockAgainstSabbath,
  hhmmToMinutes,
  minutesToHHMM,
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
});
