import { describe, expect, it } from "vitest";
import {
  findWorldTimezoneForProfile,
  formatUtcOffsetLabel,
  getAllWorldTimezones,
  getTimezoneOffsetHoursForDate,
  resolveCoordinatesForTimezone,
} from "@/lib/world-timezones";
import {
  computeWeeklySabbathWindow,
  formatTimezoneShort,
  minutesToHHMM,
} from "@/lib/sunset-sabbath";

describe("world-timezones global IANA catalog & DST sunset engine", () => {
  it("exposes all worldwide IANA timezones spanning UTC-12:00 through UTC+14:00 plus Indonesia presets", () => {
    const all = getAllWorldTimezones(new Date("2026-12-04T12:00:00Z"));
    expect(all.length).toBeGreaterThan(400);

    const hasNeg12 = all.some((o) => o.tzOffsetHours === -12);
    const hasPos14 = all.some((o) => o.tzOffsetHours === 14);
    const hasIndiaHalfHour = all.some(
      (o) =>
        (o.timezone === "Asia/Kolkata" || o.timezone === "Asia/Calcutta") &&
        o.tzOffsetHours === 5.5 &&
        o.offsetLabel === "UTC+05:30" &&
        o.searchText.includes("kolkata") &&
        o.searchText.includes("india")
    );
    const hasNepal45 = all.some(
      (o) =>
        (o.timezone === "Asia/Kathmandu" || o.timezone === "Asia/Katmandu") &&
        o.tzOffsetHours === 5.75 &&
        o.offsetLabel === "UTC+05:45" &&
        o.searchText.includes("kathmandu")
    );
    const hasJapanAlias = all.some(
      (o) => o.timezone === "Asia/Tokyo" && o.searchText.includes("jepang")
    );
    const hasNewfoundlandHalf = all.some(
      (o) => o.timezone === "America/St_Johns" && o.offsetLabel === "UTC-03:30"
    );
    const hasBaliFeatured = all.some(
      (o) => o.featured && o.id === "denpasar" && o.timezone === "Asia/Makassar"
    );

    expect(hasNeg12).toBe(true);
    expect(hasPos14).toBe(true);
    expect(hasIndiaHalfHour).toBe(true);
    expect(hasNepal45).toBe(true);
    expect(hasJapanAlias).toBe(true);
    expect(hasNewfoundlandHalf).toBe(true);
    expect(hasBaliFeatured).toBe(true);
  });

  it("computes DST-aware offsets and accurate local sunset across winter and summer", () => {
    // New York: EST (UTC-5) in December vs EDT (UTC-4) in June
    const dec = new Date("2026-12-04T12:00:00Z");
    const jun = new Date("2026-06-19T12:00:00Z");

    expect(getTimezoneOffsetHoursForDate("America/New_York", dec)).toBe(-5);
    expect(getTimezoneOffsetHoursForDate("America/New_York", jun)).toBe(-4);

    // London: GMT (UTC+0) in December vs BST (UTC+1) in June
    expect(getTimezoneOffsetHoursForDate("Europe/London", dec)).toBe(0);
    expect(getTimezoneOffsetHoursForDate("Europe/London", jun)).toBe(1);

    // Tokyo: JST (UTC+9) year-round; sunset around ~16:28 in December
    const tokyoCoords = resolveCoordinatesForTimezone("Asia/Tokyo", 9);
    const tokyoWin = computeWeeklySabbathWindow(dec, {
      latitude: tokyoCoords.latitude,
      longitude: tokyoCoords.longitude,
      timezone: "Asia/Tokyo",
      tzOffsetHours: 9,
      sabbathStartDow: 4,
      sabbathEndDow: 5,
      sabbathBufferMin: 30,
    });
    expect(tokyoWin.fridaySunsetMin).toBeGreaterThanOrEqual(16 * 60 + 20);
    expect(tokyoWin.fridaySunsetMin).toBeLessThanOrEqual(16 * 60 + 40);

    // New York summer sunset with DST active (~20:30 EDT)
    const nyCoords = resolveCoordinatesForTimezone("America/New_York", -4);
    const nyJuneWin = computeWeeklySabbathWindow(jun, {
      latitude: nyCoords.latitude,
      longitude: nyCoords.longitude,
      timezone: "America/New_York",
      tzOffsetHours: -5, // stale standard offset — engine auto-resolves live EDT (-4)!
      sabbathStartDow: 4,
      sabbathEndDow: 5,
      sabbathBufferMin: 30,
    });
    expect(minutesToHHMM(nyJuneWin.fridaySunsetMin)).toMatch(/^20:2[5-9]|^20:3[0-5]/);
  });

  it("formats fractional UTC offsets and short abbreviations cleanly", () => {
    expect(formatUtcOffsetLabel(5.5)).toBe("UTC+05:30");
    expect(formatUtcOffsetLabel(5.75)).toBe("UTC+05:45");
    expect(formatUtcOffsetLabel(-3.5)).toBe("UTC-03:30");
    expect(formatUtcOffsetLabel(0)).toBe("UTC+00:00");

    expect(formatTimezoneShort(8, "Asia/Makassar")).toBe("WITA");
    expect(formatTimezoneShort(7, "Asia/Jakarta")).toBe("WIB");
    expect(formatTimezoneShort(9, "Asia/Jayapura")).toBe("WIT");
    expect(formatTimezoneShort(-5, "America/New_York", new Date("2026-12-04T12:00:00Z"))).toBe("EST");
    expect(formatTimezoneShort(0, "Europe/London", new Date("2026-12-04T12:00:00Z"))).toBe("GMT");
    expect(formatTimezoneShort(5.5, "Asia/Kolkata")).toBe("UTC+5:30");
  });

  it("matches existing profiles to either curated Indonesia presets or global IANA zones", () => {
    const bali = findWorldTimezoneForProfile({
      cityName: "Denpasar / Bali (WITA)",
      timezone: "Asia/Makassar",
      tzOffsetHours: 8,
    });
    expect(bali.id).toBe("denpasar");

    const tokyo = findWorldTimezoneForProfile({
      cityName: "Tokyo (UTC+09:00)",
      timezone: "Asia/Tokyo",
      tzOffsetHours: 9,
    });
    expect(tokyo.timezone).toBe("Asia/Tokyo");
    expect(tokyo.tzOffsetHours).toBe(9);
  });
});
