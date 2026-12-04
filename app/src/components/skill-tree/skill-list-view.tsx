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
  GitBranch,
} from "lucide-react";
import { getSkillIndex } from "@/lib/skills-index";
import { PHASES } from "@/lib/constants";
import { SKILL_GRAPH_MAP } from "@/lib/tree-config";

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
  const isId = locale === "id";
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
                className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums"
                style={{
                  backgroundColor: phase.tintVar,
                  borderColor: phase.borderVar,
                  color: phase.accentVar,
                }}
              >
                {phase.shortCode} ({phaseSkills.length})
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {phaseSkills.map((skill) => {
                const rel = SKILL_GRAPH_MAP[skill.slug];
                const prereqCount = rel?.prerequisites.length ?? 0;
                const unlockCount = rel?.unlocks.length ?? 0;
                return (
                  <Link
                    key={skill.slug}
                    href={`/skill/${skill.slug}`}
                    className="group relative flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--node-border)] bg-[var(--node-surface)] p-3.5 transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-foreground/30 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold leading-snug text-foreground">
                          {skill.title}
                        </span>
                        <ArrowUpRight
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100"
                        />
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {skill.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <GitBranch className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {isId
                          ? `${prereqCount} prasyarat · ${unlockCount} lanjutan`
                          : `${prereqCount} prereqs · ${unlockCount} unlocks`}
                      </span>
                      <span
                        className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none"
                        style={{
                          backgroundColor: phase.tintVar,
                          borderColor: phase.borderVar,
                          color: phase.accentVar,
                        }}
                      >
                        {phase.shortCode}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
