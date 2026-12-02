"use client";

import { useTranslations } from "next-intl";
import { PHASES } from "@/lib/constants";
import {
  SCHEDULE_SKILL_COUNT,
  SCHEDULE_CATALOG_COUNT,
} from "@/lib/schedule-catalog-meta";

const stats = [
  { value: String(SCHEDULE_SKILL_COUNT), key: "statSkills", phaseIdx: 0 },
  { value: String(PHASES.length), key: "statPhases", phaseIdx: 1 },
  { value: `${SCHEDULE_CATALOG_COUNT}+`, key: "statDisciplines", phaseIdx: 2 },
  { value: "100%", key: "statOpenSource", phaseIdx: 3 },
];

export function StatsSection() {
  const t = useTranslations("landing");

  return (
    <section className="mx-auto max-w-5xl px-4 py-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => {
          const phase = PHASES[s.phaseIdx] || PHASES[0];
          return (
            <div
              key={s.key}
              className="flex overflow-hidden rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] transition-[border-color] duration-150 hover:border-foreground/30"
            >
              <div
                aria-hidden="true"
                className="w-[3px] shrink-0"
                style={{ backgroundColor: phase.accentVar }}
              />
              <div className="flex-1 px-4 py-5 text-left">
                <p
                  className="font-mono text-3xl font-bold tracking-tight tabular-nums sm:text-4xl"
                  style={{ color: phase.accentVar }}
                >
                  {s.value}
                </p>
                <p className="mt-1.5 text-xs font-medium text-muted-foreground">
                  {t(s.key)}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
