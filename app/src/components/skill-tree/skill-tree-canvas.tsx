"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type NodeTypes,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "next-themes";
import { initialNodes, initialEdges, SKILL_GRAPH_MAP } from "@/lib/tree-config";
import { PHASES } from "@/lib/constants";
import { SkillNode } from "./skill-node";
import { PhaseLegend } from "./phase-legend";
import { SkillTreeHighlightContext } from "./highlight-context";

const nodeTypes: NodeTypes = {
  skillNode: SkillNode,
};

const FIT_VIEW_OPTIONS = { padding: 0.2 };
const PRO_OPTIONS = { hideAttribution: true };
const CANVAS_STYLE = { backgroundColor: "var(--canvas-bg)" };
const MINIMAP_STYLE = { marginTop: 58, width: 176, height: 112 };

// Fast O(1) phase lookup per node id (avoids repeated O(N) array scans on hover)
const NODE_PHASE_MAP: Record<string, number> = Object.fromEntries(
  initialNodes.map((n) => [n.id, Number(n.data?.phase ?? 0)])
);

export function SkillTreeCanvas() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const [activePhase, setActivePhase] = useState<number | null>(null);
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);

  // Stateful ReactFlow nodes & edges preserve internal measured dimensions -> ZERO flicker & working MiniMap!
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const relatedSet = useMemo(() => {
    if (!hoveredSlug) return null;
    const rel = SKILL_GRAPH_MAP[hoveredSlug];
    const set = new Set<string>([hoveredSlug]);
    if (rel) {
      rel.prerequisites.forEach((id) => set.add(id));
      rel.unlocks.forEach((id) => set.add(id));
    }
    return set;
  }, [hoveredSlug]);

  const highlightValue = useMemo(
    () => ({ activePhase, hoveredSlug, relatedSet }),
    [activePhase, hoveredSlug, relatedSet]
  );

  // Update ONLY edge stroke/opacity without ever touching/resetting node measurement cache
  useEffect(() => {
    setEdges((prev) =>
      prev.map((edge) => {
        const srcPhase = NODE_PHASE_MAP[edge.source] ?? 0;
        const tgtPhase = NODE_PHASE_MAP[edge.target] ?? 0;
        const baseAnimated = edge.source === "00-learning-how-to-learn";

        const matchesHover =
          hoveredSlug !== null &&
          (edge.source === hoveredSlug || edge.target === hoveredSlug);
        const matchesPhase =
          activePhase !== null && (srcPhase === activePhase || tgtPhase === activePhase);

        const isDimmed =
          (hoveredSlug !== null && !matchesHover) ||
          (activePhase !== null && !matchesPhase);

        const accentVar = `var(--phase-${srcPhase}-accent)`;
        const edgeVar = `var(--phase-${srcPhase}-edge)`;

        return {
          ...edge,
          animated: Boolean(matchesHover || (baseAnimated && !isDimmed)),
          style: {
            stroke: matchesHover ? accentVar : edgeVar,
            strokeWidth: matchesHover ? 2.5 : 1.75,
            opacity: isDimmed ? 0.14 : matchesHover ? 1 : 0.9,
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
      </div>
    </SkillTreeHighlightContext.Provider>
  );
}
