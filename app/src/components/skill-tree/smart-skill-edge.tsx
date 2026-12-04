"use client";

import { memo } from "react";
import { BaseEdge, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import {
  buildRoundedOrthogonalPath,
  type RouterPoint,
  type SkillEdgeKind,
} from "@/lib/skill-tree-router";

export interface SmartSkillEdgeData extends Record<string, unknown> {
  kind?: SkillEdgeKind;
  points?: RouterPoint[];
  svgPath?: string;
  labelX?: number;
  labelY?: number;
  relationId?: string;
  relationEn?: string;
}

/**
 * Custom ReactFlow edge rendering precomputed, mathematically obstacle-free orthogonal paths
 * while snapping endpoints to live measured ReactFlow handle coordinates so arrowheads sit
 * sub-pixel flush against every card border across Light/Dark & zoom levels.
 */
function SmartSkillEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  data,
}: EdgeProps) {
  const edgeData = (data ?? {}) as SmartSkillEdgeData;
  const rawPts = Array.isArray(edgeData.points) ? edgeData.points : null;

  let path = "";
  if (edgeData.kind === "peer") {
    const midY = Math.round((sourceY + targetY) / 2);
    path = buildRoundedOrthogonalPath(
      [
        { x: sourceX, y: midY },
        { x: targetX, y: midY },
      ],
      6
    );
  } else if (rawPts && rawPts.length >= 2) {
    const snapped: RouterPoint[] = rawPts.map((p) => ({ ...p }));
    snapped[0] = { x: sourceX, y: sourceY };
    snapped[snapped.length - 1] = { x: targetX, y: targetY };
    if (snapped.length >= 4) {
      snapped[1].x = sourceX;
      snapped[snapped.length - 2].x = targetX;
    }
    path = buildRoundedOrthogonalPath(snapped, 10);
  } else if (typeof edgeData.svgPath === "string" && edgeData.svgPath.length > 0) {
    path = edgeData.svgPath;
  } else {
    path = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 10,
    })[0];
  }

  return (
    <BaseEdge
      id={id}
      path={path}
      markerEnd={markerEnd}
      style={style}
      interactionWidth={14}
    />
  );
}

export const SmartSkillEdge = memo(SmartSkillEdgeComponent);
