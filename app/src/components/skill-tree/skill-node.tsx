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
  const isId = locale === "id";
  const slug = data.slug as string;
  const skill = getSkillIndexEntry(slug, locale);
  const { activePhase, hoveredSlug, relatedSet, prereqSet, unlockSet } =
    useSkillTreeHighlight();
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
  const isDirectlyHovered = hoveredSlug === slug;
  const isPrereqOfHovered = hoveredSlug !== null && prereqSet.has(slug);
  const isUnlockOfHovered = hoveredSlug !== null && unlockSet.has(slug);
  const isHighlighted =
    isDirectlyHovered ||
    isPrereqOfHovered ||
    isUnlockOfHovered ||
    (activePhase !== null && skill.phase === activePhase);

  return (
    <div
      role="button"
      tabIndex={0}
      data-skill-node={slug}
      data-phase={skill.phase}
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
      className="group relative flex h-[96px] w-[224px] cursor-pointer flex-col justify-between overflow-hidden rounded-[10px] border px-3 py-2.5 transition-[opacity,border-color,background-color,box-shadow,transform] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-ring"
      style={{
        backgroundColor: isDirectlyHovered
          ? "var(--node-surface-hover)"
          : "var(--node-surface)",
        borderColor: isHighlighted ? phase.accentVar : "var(--node-border)",
        opacity: isDimmed ? 0.34 : 1,
        boxShadow: isDirectlyHovered
          ? `0 0 0 1.5px ${phase.accentVar}, 0 8px 20px -8px rgba(0, 0, 0, 0.18)`
          : isHighlighted && hoveredSlug !== null
            ? "0 4px 12px -6px rgba(0, 0, 0, 0.12)"
            : "none",
      }}
    >
      {/* Top & Bottom Progression Handles */}
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-2 !border-[var(--node-surface)] !opacity-0 group-hover:!opacity-100"
        style={{ backgroundColor: phase.accentVar }}
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-2 !border-[var(--node-surface)] !opacity-0 group-hover:!opacity-100"
        style={{ backgroundColor: phase.accentVar }}
      />

      {/* Side Handles for Clean Horizontal Peer Synergy Bridges (Zero Bottom-to-Top Pretzels) */}
      <Handle
        id="left-in"
        type="target"
        position={Position.Left}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      <Handle
        id="left-out"
        type="source"
        position={Position.Left}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      <Handle
        id="right-in"
        type="target"
        position={Position.Right}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />
      <Handle
        id="right-out"
        type="source"
        position={Position.Right}
        className="!h-1.5 !w-1.5 !border-0 !opacity-0"
      />

      <div className="flex items-center justify-between gap-1.5">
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

        <div className="flex items-center gap-1">
          {isPrereqOfHovered && (
            <span
              className="rounded-[4px] border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none"
              style={{
                backgroundColor: phase.tintVar,
                borderColor: phase.borderVar,
                color: phase.accentVar,
              }}
            >
              {isId ? "Prasyarat" : "Prereq"}
            </span>
          )}
          {isUnlockOfHovered && !isPrereqOfHovered && (
            <span
              className="rounded-[4px] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none"
              style={{
                backgroundColor: phase.accentVar,
                color: "var(--phase-on-accent)",
              }}
            >
              {isId ? "Lanjutan" : "Unlocks"}
            </span>
          )}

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
          ) : !isPrereqOfHovered && !isUnlockOfHovered ? (
            <ArrowUpRight
              aria-hidden="true"
              className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            />
          ) : null}
        </div>
      </div>

      <p
        className="line-clamp-2 text-[12.5px] font-semibold leading-[1.3] tracking-[-0.01em]"
        style={{ color: "var(--node-ink)" }}
      >
        {skill.title}
      </p>

      <SkillProgressBar slug={slug} compact />
    </div>
  );
}

export const SkillNode = memo(SkillNodeComponent);
