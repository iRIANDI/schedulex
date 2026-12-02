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
  Layers,
} from "lucide-react";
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

interface PhaseLegendProps {
  activePhase: number | null;
  onSelectPhase: (phaseId: number | null) => void;
}

export function PhaseLegend({ activePhase, onSelectPhase }: PhaseLegendProps) {
  const t = useTranslations("tree");

  return (
    <aside
      aria-label={t("phases")}
      className="absolute bottom-4 left-4 z-10 w-56 rounded-[10px] border border-[var(--node-border)] bg-[var(--node-surface)]/95 p-2.5 backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between border-b border-border pb-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Layers className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {t("phases")}
        </span>
        {activePhase !== null && (
          <button
            type="button"
            onClick={() => onSelectPhase(null)}
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {t("reset")}
          </button>
        )}
      </div>

      <div className="space-y-0.5">
        {PHASES.map((phase) => {
          const Icon = PHASE_ICONS[phase.id] || Compass;
          const isActive = activePhase === phase.id;
          return (
            <button
              key={phase.id}
              type="button"
              onClick={() => onSelectPhase(isActive ? null : phase.id)}
              aria-pressed={isActive}
              className={`flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-xs transition-colors ${
                isActive
                  ? "bg-accent font-semibold text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
              }`}
            >
              <span
                aria-hidden="true"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border"
                style={{
                  backgroundColor: phase.tintVar,
                  borderColor: phase.borderVar,
                  color: phase.accentVar,
                }}
              >
                <Icon className="h-3 w-3" strokeWidth={1.8} />
              </span>
              <span className="truncate flex-1">{t(`phase${phase.id}`)}</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                {phase.shortCode}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
