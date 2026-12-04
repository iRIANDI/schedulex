"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  useNodesState,
  useEdgesState,
  type EdgeTypes,
  type NodeTypes,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "next-themes";
import { useLocale } from "next-intl";
import { ArrowRight, GitBranch } from "lucide-react";
import {
  initialNodes,
  initialEdges,
  NODE_PHASE_MAP,
  SKILL_EDGE_SPECS,
  SKILL_GRAPH_MAP,
} from "@/lib/tree-config";
import { PHASES } from "@/lib/constants";
import { getSkillIndexEntry } from "@/lib/skills-index";
import type { SkillEdgeKind } from "@/lib/skill-tree-router";
import { SkillNode } from "./skill-node";
import { SmartSkillEdge } from "./smart-skill-edge";
import { PhaseLegend } from "./phase-legend";
import { SkillTreeHighlightContext } from "./highlight-context";

const nodeTypes: NodeTypes = {
  skillNode: SkillNode,
};

const edgeTypes: EdgeTypes = {
  smartSkill: SmartSkillEdge,
};

const FIT_VIEW_OPTIONS = { padding: 0.22 };
const PRO_OPTIONS = { hideAttribution: true };
const CANVAS_STYLE = { backgroundColor: "var(--canvas-bg)" };
const MINIMAP_STYLE = { marginTop: 58, width: 176, height: 112 };
const EMPTY_SET = new Set<string>();

export function SkillTreeCanvas() {
  const { resolvedTheme } = useTheme();
  const locale = useLocale();
  const isId = locale === "id";
  const isDark = resolvedTheme === "dark";
  const [activePhase, setActivePhase] = useState<number | null>(null);
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);

  // Stateful ReactFlow nodes & edges preserve internal measured dimensions -> ZERO flicker & working MiniMap!
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const { relatedSet, prereqSet, unlockSet } = useMemo(() => {
    if (!hoveredSlug) {
      return {
        relatedSet: null as Set<string> | null,
        prereqSet: EMPTY_SET,
        unlockSet: EMPTY_SET,
      };
    }
    const rel = SKILL_GRAPH_MAP[hoveredSlug];
    const prereqs = new Set<string>(rel?.prerequisites ?? []);
    const unlocks = new Set<string>(rel?.unlocks ?? []);
    const all = new Set<string>([hoveredSlug, ...prereqs, ...unlocks]);
    return { relatedSet: all, prereqSet: prereqs, unlockSet: unlocks };
  }, [hoveredSlug]);

  const highlightValue = useMemo(
    () => ({ activePhase, hoveredSlug, relatedSet, prereqSet, unlockSet }),
    [activePhase, hoveredSlug, relatedSet, prereqSet, unlockSet]
  );

  // Update ONLY edge stroke/opacity/markerEnd/zIndex without resetting node measurement cache
  useEffect(() => {
    setEdges((prev) =>
      prev.map((edge) => {
        const srcPhase = NODE_PHASE_MAP[edge.source] ?? 0;
        const tgtPhase = NODE_PHASE_MAP[edge.target] ?? 0;
        const kind = (edge.data?.kind as SkillEdgeKind | undefined) ?? "progression";
        const baseAnimated = edge.source === "00-learning-how-to-learn";

        const isIncoming = hoveredSlug !== null && edge.target === hoveredSlug;
        const isOutgoing = hoveredSlug !== null && edge.source === hoveredSlug;
        const matchesHover = isIncoming || isOutgoing;
        const matchesPhase =
          activePhase !== null &&
          (srcPhase === activePhase || tgtPhase === activePhase);

        const isDimmed =
          (hoveredSlug !== null && !matchesHover) ||
          (activePhase !== null && !matchesPhase);

        const accentVar = `var(--phase-${srcPhase}-accent)`;
        const edgeVar = `var(--phase-${srcPhase}-edge)`;
        const strokeColor = matchesHover ? accentVar : edgeVar;

        return {
          ...edge,
          zIndex: matchesHover ? 20 : 1,
          animated: Boolean(
            (matchesHover && kind !== "peer") ||
              (baseAnimated && !isDimmed && hoveredSlug === null)
          ),
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: matchesHover ? 14 : 12,
            height: matchesHover ? 14 : 12,
            color: strokeColor,
          },
          style: {
            stroke: strokeColor,
            strokeWidth: matchesHover
              ? 2.6
              : kind === "peer"
                ? 1.85
                : kind === "bridge"
                  ? 1.5
                  : 1.65,
            opacity: isDimmed ? 0.1 : matchesHover ? 1 : kind === "bridge" ? 0.65 : 0.88,
            ...(kind === "peer"
              ? { strokeDasharray: "4 3" }
              : kind === "bridge" && !matchesHover
                ? { strokeDasharray: "6 4" }
                : {}),
          },
        };
      })
    );
  }, [activePhase, hoveredSlug, setEdges]);

  const handleNodeMouseEnter = useCallback((_: React.MouseEvent, node: Node) => {
    setHoveredSlug((prev) => (prev === node.id ? prev : node.id));
  }, []);

  const handleNodeMouseLeave = useCallback(() => {
    setHoveredSlug(null);
  }, []);

  const minimapNodeColor = useCallback(
    (node: Node) => {
      const phaseIdx = Number(node.data?.phase ?? 0);
      const phase = PHASES[phaseIdx] || PHASES[0];
      return isDark ? phase.color : phase.lightColor;
    },
    [isDark]
  );

  // Contextual relationship inspector payload for the currently hovered skill
  const hoveredInfo = useMemo(() => {
    if (!hoveredSlug) return null;
    const skill = getSkillIndexEntry(hoveredSlug, locale);
    if (!skill) return null;
    const phase = PHASES[skill.phase] || PHASES[0];
    const incomingEdges = SKILL_EDGE_SPECS.filter((e) => e.target === hoveredSlug);
    const outgoingEdges = SKILL_EDGE_SPECS.filter((e) => e.source === hoveredSlug);
    return {
      skill,
      phase,
      incoming: incomingEdges.map((e) => ({
        id: e.id,
        title: getSkillIndexEntry(e.source, locale)?.title ?? e.source,
        kind: e.kind,
        reason: isId ? e.relationId : e.relationEn,
      })),
      outgoing: outgoingEdges.map((e) => ({
        id: e.id,
        title: getSkillIndexEntry(e.target, locale)?.title ?? e.target,
        kind: e.kind,
        reason: isId ? e.relationId : e.relationEn,
      })),
    };
  }, [hoveredSlug, locale, isId]);

  return (
    <SkillTreeHighlightContext.Provider value={highlightValue}>
      <div
        className="relative h-[calc(100vh-64px)] w-full"
        style={CANVAS_STYLE}
        data-onboarding="skill-tree"
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          fitView
          fitViewOptions={FIT_VIEW_OPTIONS}
          minZoom={0.28}
          maxZoom={1.9}
          proOptions={PRO_OPTIONS}
          onNodeMouseEnter={handleNodeMouseEnter}
          onNodeMouseLeave={handleNodeMouseLeave}
          style={CANVAS_STYLE}
        >
          <Background
            variant={BackgroundVariant.Dots}
            color="var(--canvas-dot)"
            gap={24}
            size={1.25}
          />
          <Controls position="bottom-right" showInteractive={false} />
          <MiniMap
            position="top-right"
            pannable
            zoomable
            nodeColor={minimapNodeColor}
            nodeStrokeWidth={2}
            maskColor={isDark ? "rgba(0, 0, 0, 0.52)" : "rgba(24, 24, 27, 0.08)"}
            style={MINIMAP_STYLE}
          />
        </ReactFlow>

        <PhaseLegend activePhase={activePhase} onSelectPhase={setActivePhase} />

        {/* Contextual Dependency Inspector Pill — Phase-aware docking (top when inspecting P4–P6, bottom when inspecting P0–P3) so highlighted cards & lines are NEVER covered! */}
        {hoveredInfo && (
          <div
            data-skill-relation-inspector
            data-dock={hoveredInfo.skill.phase >= 4 ? "top" : "bottom"}
            role="status"
            aria-live="polite"
            className={`pointer-events-none absolute left-1/2 z-20 hidden w-[min(620px,calc(100vw-30rem))] -translate-x-1/2 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]/95 px-4 py-3 shadow-lg backdrop-blur-md lg:block ${
              hoveredInfo.skill.phase >= 4 ? "top-4" : "bottom-4"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none"
                  style={{
                    backgroundColor: hoveredInfo.phase.tintVar,
                    borderColor: hoveredInfo.phase.borderVar,
                    color: hoveredInfo.phase.accentVar,
                  }}
                >
                  {hoveredInfo.phase.shortCode}
                </span>
                <span className="truncate text-xs font-bold text-foreground">
                  {hoveredInfo.skill.title}
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
                <GitBranch className="h-3 w-3" aria-hidden="true" />
                {isId
                  ? `${hoveredInfo.incoming.length} prasyarat · ${hoveredInfo.outgoing.length} lanjutan`
                  : `${hoveredInfo.incoming.length} prereqs · ${hoveredInfo.outgoing.length} unlocks`}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-3 text-[11px]">
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-muted-foreground">
                  {isId ? "Prasyarat (Masuk)" : "Prerequisites (Upstream)"}
                </p>
                {hoveredInfo.incoming.length > 0 ? (
                  <ul className="space-y-0.5 text-foreground">
                    {hoveredInfo.incoming.slice(0, 3).map((item) => (
                      <li key={item.id} className="truncate">
                        <span className="font-medium">{item.title}</span>
                        <span className="text-muted-foreground"> — {item.reason}</span>
                      </li>
                    ))}
                    {hoveredInfo.incoming.length > 3 && (
                      <li className="text-muted-foreground">
                        +{hoveredInfo.incoming.length - 3} {isId ? "lainnya" : "more"}
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">
                    {isId ? "Fondasi awal (Phase 0)" : "Core entry foundation (Phase 0)"}
                  </p>
                )}
              </div>

              <div className="min-w-0 space-y-1 border-l border-border/60 pl-3">
                <p className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  {isId ? "Membuka Skill (Lanjutan)" : "Unlocks Next (Downstream)"}
                </p>
                {hoveredInfo.outgoing.length > 0 ? (
                  <ul className="space-y-0.5 text-foreground">
                    {hoveredInfo.outgoing.slice(0, 3).map((item) => (
                      <li key={item.id} className="truncate">
                        <span className="font-medium">{item.title}</span>
                        <span className="text-muted-foreground"> — {item.reason}</span>
                      </li>
                    ))}
                    {hoveredInfo.outgoing.length > 3 && (
                      <li className="text-muted-foreground">
                        +{hoveredInfo.outgoing.length - 3} {isId ? "lainnya" : "more"}
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">
                    {isId
                      ? "Puncak integrasi keterampilan hidup"
                      : "Lifelong mastery capstone"}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </SkillTreeHighlightContext.Provider>
  );
}
