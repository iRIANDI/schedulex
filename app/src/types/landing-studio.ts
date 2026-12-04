import type { ActivityLocationMode, ScheduleCategory } from "./schedule";

export interface GeneratedSyllabusModule {
  id: string;
  skillSlug: string | null;
  title: string;
  levelRange: string;
  objective: string;
  keyTopics: string[];
  weeklyMinutes: number;
  projectIdea: string;
}

export interface GeneratedScheduleSlot {
  dayOfWeek: number; // 0 = Mon .. 6 = Sun
  startMin: number;
  endMin: number;
  title: string;
  category: ScheduleCategory;
  skillSlug: string | null;
  locationMode?: ActivityLocationMode;
  travelBeforeMin?: number;
  travelAfterMin?: number;
  notes: string;
}

export interface GeneratedLandingPlan {
  engine: "ai" | "deterministic";
  providerUsed: string | null;
  computedAge: number;
  ageBandKey: string;
  ageBandLabel: string;
  gradeRecommendation: string;
  levelPackage: "explorer" | "scholar" | "mastery";
  headline: string;
  summary: string;
  totalWeeklyMinutes: number;
  syllabus: GeneratedSyllabusModule[];
  weeklySchedule: GeneratedScheduleSlot[];
}
