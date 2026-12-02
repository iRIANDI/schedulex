"use client";

import { useTranslations } from "next-intl";
import {
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PHASES } from "@/lib/constants";
import { Skill } from "@/types/skill";
import { SkillProgressBar } from "@/components/skill-progress-bar";

const PHASE_ICONS = [
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
];

export function SkillHeader({ skill }: { skill: Skill }) {
  const t = useTranslations("tree");
  const phase = PHASES[skill.phase] || PHASES[0];
  const PhaseIcon = PHASE_ICONS[skill.phase] || Compass;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-[10px] border"
          style={{
            backgroundColor: phase.tintVar,
            borderColor: phase.borderVar,
            color: phase.accentVar,
          }}
        >
          <PhaseIcon className="h-5 w-5" strokeWidth={1.8} />
        </span>
        <Badge
          variant="outline"
          className="font-mono text-xs"
          style={{
            backgroundColor: phase.tintVar,
            borderColor: phase.borderVar,
            color: phase.accentVar,
          }}
        >
          {phase.shortCode} · {t(`phase${skill.phase}`)}
        </Badge>
      </div>
      <h1 className="text-3xl font-bold tracking-[-0.02em] text-foreground">
        {skill.title}
      </h1>
      <p className="leading-relaxed text-muted-foreground">{skill.description}</p>
      <SkillProgressBar slug={skill.slug} />
    </div>
  );
}
