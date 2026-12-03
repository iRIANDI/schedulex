"use client";

import { memo, useState, useEffect } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
  Check,
  ArrowUpRight,
} from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { getSkillIndexEntry } from "@/lib/skills-index";
import { PHASES } from "@/lib/constants";
import { SkillProgressBar } from "@/components/skill-progress-bar";
import { getSkillProgress } from "@/lib/learning-tracker";
import { useSkillTreeHighlight } from "./highlight-context";
import { useRouteTransition } from "@/components/route-transition-loader";

const PHASE_ICONS = [
  Brain,
  BookOpen,
  GraduationCap,
  FlaskConical,
  Briefcase,
  Users,
  Compass,
];

function SkillNodeComponent({ data }: NodeProps) {
  const router = useRouter();
  const { startRouteTransition } = useRouteTransition();
  const locale = useLocale();
  const slug = data.slug as string;
  const skill = getSkillIndexEntry(slug, locale);
  const { activePhase, hoveredSlug, relatedSet } = useSkillTreeHighlight();
  const [totalRounds, setTotalRounds] = useState(0);
  const [mastery, setMastery] = useState(0);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const progress = getSkillProgress(slug);
      setTotalRounds(progress.totalRounds);
      setMastery(progress.mastery);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  if (!skill) return null;

  const phase = PHASES[skill.phase] || PHASES[0];
  const PhaseIcon = PHASE_ICONS[skill.phase] || Compass;

  const dimmedByPhase = activePhase !== null && skill.phase !== activePhase;
  const dimmedByHover = relatedSet !== null && !relatedSet.has(slug);
  const isDimmed = dimmedByPhase || dimmedByHover;
  const isHighlighted =
    (hoveredSlug !== null && Boolean(relatedSet?.has(slug))) ||
    (activePhase !== null && skill.phase === activePhase);
  const isDirectlyHovered = hoveredSlug === slug;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${skill.title} — ${phase.name}`}
      onClick={() => {
        startRouteTransition(`/skill/${slug}`);
        router.push(`/skill/${slug}`);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          startRouteTransition(`/skill/${slug}`);
          router.push(`/skill/${slug}`);
        }
      }}
      className="group relative flex w-[224px] cursor-pointer overflow-hidden rounded-[10px] border transition-[opacity,border-color,background-color,box-shadow] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-ring"
      style={{
        backgroundColor: isDirectlyHovered
          ? "var(--node-surface-hover)"
          : "var(--node-surface)",
        borderColor: isHighlighted ? phase.accentVar : "var(--node-border)",
        opacity: isDimmed ? 0.24 : 1,
        boxShadow: isDirectlyHovered
          ? `0 0 0 1px ${phase.accentVar}, 0 6px 18px -6px rgba(0, 0, 0, 0.14)`
          : "none",
      }}
    >
      {/* Left Architectural Phase Rail */}
      <div
        aria-hidden="true"
        className="w-[3.5px] shrink-0"
        style={{ backgroundColor: phase.accentVar }}
      />

      <Handle
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-2 !border-[var(--node-surface)] !opacity-0 group-hover:!opacity-100"
        style={{ backgroundColor: phase.accentVar }}
      />

      <div className="flex min-w-0 flex-1 flex-col gap-2 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border"
              style={{
                backgroundColor: phase.tintVar,
                borderColor: phase.borderVar,
                color: phase.accentVar,
              }}
            >
              <PhaseIcon className="h-3.5 w-3.5" strokeWidth={1.8} />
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

          {totalRounds > 0 ? (
            <span
              className="inline-flex items-center gap-0.5 rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none"
              style={{
                backgroundColor: phase.accentVar,
                color: "var(--phase-on-accent)",
              }}
            >
              {mastery > 0 ? (
                `${mastery}%`
              ) : (
                <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
              )}
            </span>
          ) : (
            <ArrowUpRight
              aria-hidden="true"
              className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            />
          )}
        </div>

        <p
          className="text-[13px] font-semibold leading-snug tracking-[-0.01em]"
          style={{ color: "var(--node-ink)" }}
        >
          {skill.title}
        </p>

        <SkillProgressBar slug={slug} compact />
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-2 !border-[var(--node-surface)] !opacity-0 group-hover:!opacity-100"
        style={{ backgroundColor: phase.accentVar }}
      />
    </div>
  );
}

export const SkillNode = memo(SkillNodeComponent);
