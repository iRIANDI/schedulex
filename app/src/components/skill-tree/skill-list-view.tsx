"use client";

import { Link } from "@/i18n/navigation";
import { useTranslations, useLocale } from "next-intl";
import {
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
  ArrowUpRight,
} from "lucide-react";
import { getSkillIndex } from "@/lib/skills-index";
import { PHASES } from "@/lib/constants";

const PHASE_ICONS = [
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
];

export function SkillListView() {
  const t = useTranslations("tree");
  const locale = useLocale();
  const skills = getSkillIndex(locale);

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6">
      {PHASES.map((phase) => {
        const phaseSkills = skills.filter((s) => s.phase === phase.id);
        if (phaseSkills.length === 0) return null;
        const Icon = PHASE_ICONS[phase.id] || Compass;
        return (
          <section key={phase.id} className="space-y-3">
            <div className="flex items-center gap-2.5 border-b border-border pb-2">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] border"
                style={{
                  backgroundColor: phase.tintVar,
                  borderColor: phase.borderVar,
                  color: phase.accentVar,
                }}
              >
                <Icon className="h-4 w-4" strokeWidth={1.8} />
              </span>
              <h2 className="text-base font-semibold text-foreground">
                {t(`phase${phase.id}`)}
              </h2>
              <span
                className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-medium"
                style={{
                  backgroundColor: phase.tintVar,
                  borderColor: phase.borderVar,
                  color: phase.accentVar,
                }}
              >
                {phase.shortCode} · {phaseSkills.length}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {phaseSkills.map((skill) => (
                <Link
                  key={skill.slug}
                  href={`/skill/${skill.slug}`}
                  className="group relative flex overflow-hidden rounded-[10px] border border-[var(--node-border)] bg-[var(--node-surface)] transition-[transform,border-color] duration-150 hover:-translate-y-0.5"
                >
                  <div
                    aria-hidden="true"
                    className="w-[3.5px] shrink-0"
                    style={{ backgroundColor: phase.accentVar }}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground leading-snug">
                        {skill.title}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100"
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2">
                      {skill.description}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
