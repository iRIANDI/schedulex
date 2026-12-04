import { describe, expect, it } from "vitest";
import {
  formatDetectedActivityChip,
  parsePromptTimingHints,
} from "@/lib/landing-prompt-parser";

describe("landing-prompt-parser single-source-of-truth prompt timing extraction", () => {
  it("accurately extracts all 4 activities, exact days, 16:00-18:00 WITA clock range, and total hours from user's exact prompt", () => {
    const userPrompt =
      "Anak saya ingin menguasai logika Matematika dan cepat mengerjakan berbagai tantangan rumus dan soal senin sampai jumat, latihan Piano rutin 30 menit senin sampai jumat, Les Badminton 2 jam Rabu dan Jumat pukul 16.00 WITA sampai 18.00 WITA dan pengenalan AI seru selama 6 jam per minggu di sore hari.";

    const parsed = parsePromptTimingHints(userPrompt, "id");

    expect(parsed.hasExplicitTiming).toBe(true);
    expect(parsed.detectedTimezone).toBe("WITA");
    expect(parsed.detectedActivities.length).toBe(4);

    // 1. Matematika: Mon-Fri (0..4)
    const math = parsed.detectedActivities.find((a) => a.category === "math");
    expect(math).toBeDefined();
    expect(math?.days).toEqual([0, 1, 2, 3, 4]);

    // 2. Piano: Mon-Fri (0..4), 30m per session
    const piano = parsed.detectedActivities.find((a) => a.category === "music");
    expect(piano).toBeDefined();
    expect(piano?.days).toEqual([0, 1, 2, 3, 4]);
    expect(piano?.sessionMinutes).toBe(30);

    // 3. Les Badminton: Wed & Fri (2, 4), 16:00–18:00 (960..1080), 120m
    const badminton = parsed.detectedActivities.find((a) => a.category === "sports");
    expect(badminton).toBeDefined();
    expect(badminton?.days).toEqual([2, 4]);
    expect(badminton?.startMin).toBe(16 * 60);
    expect(badminton?.endMin).toBe(18 * 60);
    expect(badminton?.sessionMinutes).toBe(120);
    expect(formatDetectedActivityChip(badminton!, "id")).toContain("16:00–18:00");

    // 4. AI: 6 hours per week (360m), afternoon window
    const ai = parsed.detectedActivities.find((a) => a.category === "ai_tech");
    expect(ai).toBeDefined();
    expect(ai?.weeklyMinutes).toBe(360);
    expect(ai?.preferredWindow).toBe("afternoon");

    // Total weekly commitment exceeds 6h (math 225m + piano 150m + badminton 240m + ai 360m = 975m = 16.25h)
    expect(parsed.estimatedTotalMinutes).toBeGreaterThanOrEqual(900);
  });

  it("reports hasExplicitTiming=false when prompt only describes goals without hours or days", () => {
    const parsed = parsePromptTimingHints(
      "Saya ingin memperdalam dasar matematika dan pengenalan AI untuk anak SD",
      "id"
    );
    expect(parsed.hasExplicitTiming).toBe(false);
    expect(parsed.estimatedTotalMinutes).toBe(0);
  });

  it("parses English prompts with weekdays, AM/PM times, and weekly hour budgets", () => {
    const parsed = parsePromptTimingHints(
      "Swimming practice Tuesday and Thursday 4:00pm to 5:30pm and Python AI coding 5 hours per week in the evening",
      "en"
    );
    expect(parsed.hasExplicitTiming).toBe(true);
    const swim = parsed.detectedActivities.find((a) => a.category === "sports");
    expect(swim?.days).toEqual([1, 3]);
    expect(swim?.startMin).toBe(16 * 60);
    expect(swim?.endMin).toBe(17 * 60 + 30);

    const ai = parsed.detectedActivities.find((a) => a.category === "ai_tech");
    expect(ai?.weeklyMinutes).toBe(300);
    expect(ai?.preferredWindow).toBe("evening");
  });
});
