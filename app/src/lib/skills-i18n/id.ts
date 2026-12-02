// Complete Tier-1 Indonesian (Bahasa Indonesia) translations for all 37 skills (all 8 sections each)
import type { Skill } from "@/types/skill";
import { idP0P1 } from "./id-p0-p1";
import { idP2 } from "./id-p2";
import { idP3P4 } from "./id-p3-p4";
import { idP5P6 } from "./id-p5-p6";

type SkillTranslation = Omit<Skill, "slug" | "phase">;

export const idTranslations: Record<string, SkillTranslation> = {
  ...idP0P1,
  ...idP2,
  ...idP3P4,
  ...idP5P6,
};
