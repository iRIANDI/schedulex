"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
  Layers,
  ChevronDown,
} from "lucide-react";
import { PHASES } from "@/lib/constants";
import { initialNodes } from "@/lib/tree-config";

const PHASE_ICONS = [
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
];

const PHASE_NODE_COUNTS: Record<number, number> = (() => {
  const counts: Record<number, number> = {};
  for (const n of initialNodes) {
    const p = Number(n.data?.phase ?? 0);
    counts[p] = (counts[p] ?? 0) + 1;
  }
  return counts;
})();

interface PhaseLegendProps {
  activePhase: number | null;
  onSelectPhase: (phaseId: number | null) => void;
}

export function PhaseLegend({ activePhase, onSelectPhase }: PhaseLegendProps) {
  const t = useTranslations("tree");
  const locale = useLocale();
  const isId = locale === "id";
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      aria-label={t("phases")}
      className="absolute bottom-4 left-4 z-10 w-52 rounded-[10px] border border-[var(--node-border)] bg-[var(--node-surface)]/95 p-2 backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-1.5 px-1 py-0.5">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          className="inline-flex flex-1 cursor-pointer items-center gap-1.5 text-left text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Layers className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          <span>{t("phases")}</span>
          <ChevronDown
            className={`ml-auto h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 ${
              collapsed ? "-rotate-90" : ""
            }`}
            aria-hidden="true"
          />
        </button>
        {activePhase !== null && (
          <button
            type="button"
            onClick={() => onSelectPhase(null)}
            className="cursor-pointer rounded px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {t("reset")}
          </button>
        )}
      </div>

      {!collapsed && (
        <>
          <div className="mt-1.5 space-y-0.5 border-t border-border pt-1.5">
            {PHASES.map((phase) => {
              const Icon = PHASE_ICONS[phase.id] || Compass;
              const isActive = activePhase === phase.id;
              const count = PHASE_NODE_COUNTS[phase.id] ?? 0;
              return (
                <button
                  key={phase.id}
                  type="button"
                  onClick={() => onSelectPhase(isActive ? null : phase.id)}
                  aria-pressed={isActive}
                  className={`flex w-full cursor-pointer items-center gap-1.5 rounded-[6px] px-1.5 py-1 text-left text-[11.5px] transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    isActive
                      ? "bg-accent font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[4px] border"
                    style={{
                      backgroundColor: phase.tintVar,
                      borderColor: phase.borderVar,
                      color: phase.accentVar,
                    }}
                  >
                    <Icon className="h-2.5 w-2.5" strokeWidth={1.9} />
                  </span>
                  <span className="flex-1 truncate">{t(`phase${phase.id}`)}</span>
                  <span className="font-mono text-[9.5px] tabular-nums text-muted-foreground">
                    {phase.shortCode} ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Edge Semantics Legend */}
          <div className="mt-1.5 space-y-1 border-t border-border pt-1.5 text-[10px] text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-[2px] w-4 shrink-0 rounded-full bg-[var(--phase-1-accent)]"
              />
              <span>{isId ? "Solid: Prasyarat → Lanjutan" : "Solid: Prereq → Next"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-0 w-4 shrink-0 border-t-2 border-dashed border-[var(--phase-6-accent)]"
              />
              <span>{isId ? "Putus: Lintas fase / sinergi" : "Dashed: Bridge / synergy"}</span>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
