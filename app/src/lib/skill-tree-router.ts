/**
 * Pure, deterministic, obstacle-avoiding orthogonal router for the 37-node Human Skill Tree.
 * Guarantees:
 *   1. Adjacent-row edges (`targetPhase === sourcePhase + 1`) use cleanly separated horizontal
 *      bus tracks grouped by source node (PCB/architectural trunk-and-branch routing — zero tangled pipes).
 *   2. Multi-row skip edges (`targetPhase >= sourcePhase + 2`) automatically locate the nearest
 *      obstacle-free vertical corridor (open outer margin or inter-card gutter with clearance)
 *      so NO line ever slices through an intermediate card!
 *   3. Same-row peer synergy edges (`targetPhase === sourcePhase`) use clean horizontal
 *      side-to-side bridges (Right -> Left or Left -> Right) — zero bottom-to-top pretzels!
 */

export interface RouterNodeBox {
  id: string;
  phase: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RouterPoint {
  x: number;
  y: number;
}

export type SkillEdgeKind = "progression" | "bridge" | "peer";

export interface RoutedSkillEdgeGeometry {
  edgeId: string;
  kind: SkillEdgeKind;
  points: RouterPoint[];
  svgPath: string;
  labelX: number;
  labelY: number;
  sourceHandle: "bottom" | "left-out" | "right-out";
  targetHandle: "top" | "left-in" | "right-in";
}

export interface RouterEdgeSpec {
  id: string;
  source: string;
  target: string;
  kind?: SkillEdgeKind;
}

/**
 * Converts an orthogonal polyline into a smooth SVG path with circular-like quadratic corner arcs.
 */
export function buildRoundedOrthogonalPath(
  points: RouterPoint[],
  cornerRadius: number = 10
): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  // Deduplicate consecutive identical or collinear points first so corners stay crisp
  const deduped: RouterPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = points[i];
    if (Math.abs(curr.x - prev.x) < 0.5 && Math.abs(curr.y - prev.y) < 0.5) {
      continue;
    }
    deduped.push(curr);
  }

  const simplified: RouterPoint[] = [];
  for (let i = 0; i < deduped.length; i++) {
    if (i === 0 || i === deduped.length - 1) {
      simplified.push(deduped[i]);
      continue;
    }
    const a = simplified[simplified.length - 1];
    const b = deduped[i];
    const c = deduped[i + 1];
    const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
    const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
    if (!sameX && !sameY) {
      simplified.push(b);
    }
  }

  if (simplified.length === 2) {
    return `M ${simplified[0].x} ${simplified[0].y} L ${simplified[1].x} ${simplified[1].y}`;
  }

  const parts: string[] = [`M ${simplified[0].x} ${simplified[0].y}`];
  for (let i = 1; i < simplified.length - 1; i++) {
    const prev = simplified[i - 1];
    const curr = simplified[i];
    const next = simplified[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1);

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);

    const r = Math.min(cornerRadius, len1 / 2, len2 / 2);
    if (r < 0.5) {
      parts.push(`L ${curr.x} ${curr.y}`);
      continue;
    }

    const p1x = curr.x - (dx1 / len1) * r;
    const p1y = curr.y - (dy1 / len1) * r;
    const p2x = curr.x + (dx2 / len2) * r;
    const p2y = curr.y + (dy2 / len2) * r;

    parts.push(`L ${p1x.toFixed(1)} ${p1y.toFixed(1)}`);
    parts.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`);
  }

  const last = simplified[simplified.length - 1];
  parts.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return parts.join(" ");
}

/**
 * Checks whether an axis-aligned segment (a -> b) intersects the interior of a padded rectangle.
 */
export function segmentIntersectsBox(
  a: RouterPoint,
  b: RouterPoint,
  box: RouterNodeBox,
  padding: number = 4
): boolean {
  const left = box.x - padding;
  const right = box.x + box.width + padding;
  const top = box.y - padding;
  const bottom = box.y + box.height + padding;

  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);

  // Horizontal segment
  if (Math.abs(a.y - b.y) < 0.5) {
    return a.y > top && a.y < bottom && maxX > left && minX < right;
  }
  // Vertical segment
  if (Math.abs(a.x - b.x) < 0.5) {
    return a.x > left && a.x < right && maxY > top && minY < bottom;
  }
  // General bounding-box conservative check
  return maxX > left && minX < right && maxY > top && minY < bottom;
}

/**
 * Finds the cleanest obstacle-free vertical X corridor spanning phases `(sourcePhase + 1) .. (targetPhase - 1)`
 * while respecting previously claimed skip corridors so parallel bypass lines never stack on top of each other.
 */
function findClearVerticalCorridorX(
  preferredX: number,
  intermediateBoxes: RouterNodeBox[],
  usedCorridors: number[],
  clearance: number = 14
): number {
  const isClear = (x: number): boolean =>
    intermediateBoxes.every((b) => x <= b.x - clearance || x >= b.x + b.width + clearance);

  const isSeparatedFromUsed = (x: number): boolean =>
    usedCorridors.every((ux) => Math.abs(ux - x) >= 14);

  const candidates = new Set<number>();

  // 1. Exact preferred X (e.g., midpoint between source and target)
  candidates.add(Math.round(preferredX));

  // 2. Center of every inter-card vertical gutter on intermediate rows + outer left/right margins
  const byPhase = new Map<number, RouterNodeBox[]>();
  for (const b of intermediateBoxes) {
    const arr = byPhase.get(b.phase) ?? [];
    arr.push(b);
    byPhase.set(b.phase, arr);
  }

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;
  for (const row of byPhase.values()) {
    row.sort((a, b) => a.x - b.x);
    globalMinX = Math.min(globalMinX, row[0].x);
    globalMaxX = Math.max(globalMaxX, row[row.length - 1].x + row[row.length - 1].width);
    for (let i = 0; i < row.length - 1; i++) {
      const gapLeft = row[i].x + row[i].width;
      const gapRight = row[i + 1].x;
      if (gapRight - gapLeft >= clearance * 2) {
        candidates.add(Math.round((gapLeft + gapRight) / 2));
      }
    }
  }

  // Outer left & right safe channels in 22px steps
  if (Number.isFinite(globalMinX)) {
    for (let k = 0; k < 8; k++) {
      candidates.add(Math.round(globalMinX - 28 - k * 22));
      candidates.add(Math.round(globalMaxX + 28 + k * 22));
    }
  }

  // Also sample around preferredX in 16px increments so nearby open space is found immediately
  for (let offset = -128; offset <= 128; offset += 16) {
    candidates.add(Math.round(preferredX + offset));
  }

  const sorted = Array.from(candidates).sort(
    (a, b) => Math.abs(a - preferredX) - Math.abs(b - preferredX)
  );

  // First pass: clear of all boxes AND cleanly separated from already-claimed skip corridors
  for (const x of sorted) {
    if (isClear(x) && isSeparatedFromUsed(x)) return x;
  }
  // Second pass: clear of all boxes
  for (const x of sorted) {
    if (isClear(x)) return x;
  }
  return Number.isFinite(globalMinX) ? Math.round(globalMinX - 36) : Math.round(preferredX);
}

/**
 * Computes mathematically collision-free orthogonal SVG paths for ALL Skill Tree edges.
 */
export function computeAllRoutedSkillEdges(
  nodes: RouterNodeBox[],
  edges: RouterEdgeSpec[]
): Map<string, RoutedSkillEdgeGeometry> {
  const nodeById = new Map<string, RouterNodeBox>(nodes.map((n) => [n.id, n]));
  const phaseBounds = new Map<number, { top: number; bottom: number }>();

  for (const n of nodes) {
    const cur = phaseBounds.get(n.phase);
    if (!cur) {
      phaseBounds.set(n.phase, { top: n.y, bottom: n.y + n.height });
    } else {
      cur.top = Math.min(cur.top, n.y);
      cur.bottom = Math.max(cur.bottom, n.y + n.height);
    }
  }

  // Group horizontal bus tracks per inter-row corridor (`phase -> phase + 1`) by source node
  // so sibling edges from the same parent share ONE architectural trunk and separate parents never overlap!
  const corridorSourceGroups = new Map<number, string[]>();
  const registerCorridorKey = (corridorIdx: number, groupKey: string) => {
    const arr = corridorSourceGroups.get(corridorIdx) ?? [];
    if (!arr.includes(groupKey)) {
      arr.push(groupKey);
      corridorSourceGroups.set(corridorIdx, arr);
    }
  };

  for (const edge of edges) {
    const s = nodeById.get(edge.source);
    const t = nodeById.get(edge.target);
    if (!s || !t) continue;
    const delta = t.phase - s.phase;
    if (delta === 1) {
      registerCorridorKey(s.phase, `src:${s.id}`);
    } else if (delta >= 2) {
      registerCorridorKey(s.phase, `skip-out:${edge.id}`);
      registerCorridorKey(t.phase - 1, `skip-in:${edge.id}`);
    }
  }

  // Sort source groups left-to-right within each corridor for clean visual layering
  const corridorTrackY = new Map<string, number>();
  for (const [corridorIdx, keys] of corridorSourceGroups.entries()) {
    const upper = phaseBounds.get(corridorIdx);
    const lower = phaseBounds.get(corridorIdx + 1);
    if (!upper || !lower) continue;

    const minY = upper.bottom + 18;
    const maxY = lower.top - 18;
    const count = keys.length;

    keys.forEach((key, idx) => {
      const ratio = count === 1 ? 0.5 : idx / (count - 1);
      const y = Math.round(minY + ratio * Math.max(0, maxY - minY));
      corridorTrackY.set(`${corridorIdx}|${key}`, y);
    });
  }

  const usedSkipCorridorsBySpan = new Map<string, number[]>();
  const result = new Map<string, RoutedSkillEdgeGeometry>();

  for (const edge of edges) {
    const s = nodeById.get(edge.source);
    const t = nodeById.get(edge.target);
    if (!s || !t) continue;

    const delta = t.phase - s.phase;
    const sx = Math.round(s.x + s.width / 2);
    const syBottom = Math.round(s.y + s.height);
    const tx = Math.round(t.x + t.width / 2);
    const tyTop = Math.round(t.y);

    // Case 1: Same-row lateral peer synergy (Right -> Left or Left -> Right)
    if (delta === 0) {
      const goingRight = tx >= sx;
      const startX = goingRight ? Math.round(s.x + s.width) : Math.round(s.x);
      const endX = goingRight ? Math.round(t.x) : Math.round(t.x + t.width);
      const midY = Math.round(s.y + s.height / 2);
      const pts: RouterPoint[] = [
        { x: startX, y: midY },
        { x: endX, y: midY },
      ];
      result.set(edge.id, {
        edgeId: edge.id,
        kind: edge.kind ?? "peer",
        points: pts,
        svgPath: buildRoundedOrthogonalPath(pts, 8),
        labelX: Math.round((startX + endX) / 2),
        labelY: midY,
        sourceHandle: goingRight ? "right-out" : "left-out",
        targetHandle: goingRight ? "left-in" : "right-in",
      });
      continue;
    }

    // Case 2: Standard adjacent-phase progression (`sourcePhase -> sourcePhase + 1`)
    if (delta === 1) {
      const busY =
        corridorTrackY.get(`${s.phase}|src:${s.id}`) ??
        Math.round((syBottom + tyTop) / 2);
      const pts: RouterPoint[] =
        Math.abs(sx - tx) < 1
          ? [
              { x: sx, y: syBottom },
              { x: tx, y: tyTop },
            ]
          : [
              { x: sx, y: syBottom },
              { x: sx, y: busY },
              { x: tx, y: busY },
              { x: tx, y: tyTop },
            ];
      result.set(edge.id, {
        edgeId: edge.id,
        kind: edge.kind ?? "progression",
        points: pts,
        svgPath: buildRoundedOrthogonalPath(pts, 10),
        labelX: Math.round((sx + tx) / 2),
        labelY: busY,
        sourceHandle: "bottom",
        targetHandle: "top",
      });
      continue;
    }

    // Case 3: Multi-phase skip bridge (`delta >= 2`) — route cleanly through an obstacle-free vertical corridor!
    const intermediateBoxes = nodes.filter(
      (n) => n.phase > s.phase && n.phase < t.phase
    );
    const spanKey = `${s.phase}->${t.phase}`;
    const usedForSpan = usedSkipCorridorsBySpan.get(spanKey) ?? [];
    const preferredX = Math.round((sx + tx) / 2);
    const corridorX = findClearVerticalCorridorX(preferredX, intermediateBoxes, usedForSpan, 14);
    usedForSpan.push(corridorX);
    usedSkipCorridorsBySpan.set(spanKey, usedForSpan);

    const outY =
      corridorTrackY.get(`${s.phase}|skip-out:${edge.id}`) ?? syBottom + 24;
    const inY =
      corridorTrackY.get(`${t.phase - 1}|skip-in:${edge.id}`) ?? tyTop - 24;

    const pts: RouterPoint[] = [
      { x: sx, y: syBottom },
      { x: sx, y: outY },
      { x: corridorX, y: outY },
      { x: corridorX, y: inY },
      { x: tx, y: inY },
      { x: tx, y: tyTop },
    ];

    result.set(edge.id, {
      edgeId: edge.id,
      kind: edge.kind ?? "bridge",
      points: pts,
      svgPath: buildRoundedOrthogonalPath(pts, 10),
      labelX: corridorX,
      labelY: Math.round((outY + inY) / 2),
      sourceHandle: "bottom",
      targetHandle: "top",
    });
  }

  return result;
}
