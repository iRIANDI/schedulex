import { describe, expect, it } from "vitest";
import {
  formatUserGradeLabel,
  inferExactGradeForAge,
  localizeScheduleBlockTitle,
} from "@/lib/schedule-i18n";

describe("schedule-i18n exact grade & regression guards", () => {
  it("maps ages to exact single grade labels without band ranges like 'Kelas 1-4'", () => {
    expect(inferExactGradeForAge(7, "id")).toBe("Kelas 2");
    expect(inferExactGradeForAge(9, "id")).toBe("Kelas 4");
    expect(inferExactGradeForAge(9, "en")).toBe("Grade 4");
    expect(inferExactGradeForAge(12, "id")).toBe("SMP Kelas 7");
    expect(inferExactGradeForAge(13, "id")).toBe("SMP Kelas 8");
    expect(inferExactGradeForAge(16, "en")).toBe("Grade 11");
  });

  it("formats user grade labels cleanly across ID and EN", () => {
    expect(formatUserGradeLabel("4", "id")).toBe("Kelas 4");
    expect(formatUserGradeLabel("Kelas 4", "en")).toBe("Grade 4");
    expect(formatUserGradeLabel("SD Kelas 5", "id")).toBe("SD Kelas 5");
  });

  it("overrides stale cached 'Sekolah · Kelas 1–4' i18nTitles with exact profile grade", () => {
    const staleCache = {
      id: "Sekolah · Kelas 1–4",
      en: "School · Grades 1–4",
    };

    const localizedId = localizeScheduleBlockTitle(
      "Sekolah · SD Kelas 1–4",
      "id",
      staleCache,
      "Kelas 4",
      9
    );
    const localizedEn = localizeScheduleBlockTitle(
      "Sekolah · SD Kelas 1–4",
      "en",
      staleCache,
      "Kelas 4",
      9
    );
    const fallbackByAge = localizeScheduleBlockTitle(
      "Sekolah (Jumat) · SD Kelas 1–4",
      "id",
      { id: "Sekolah (Jumat) · Kelas 1–4", en: "School (Friday) · Grades 1–4" },
      "",
      9
    );

    expect(localizedId).toBe("Sekolah · Kelas 4");
    expect(localizedEn).toBe("School · Grade 4");
    expect(fallbackByAge).toBe("Sekolah Jumat · Kelas 4");
    expect(localizedId).not.toMatch(/1[\u2013-]4/);
  });
});
