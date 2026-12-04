import { describe, expect, it } from "vitest";
import { segmentIntersectsBox } from "@/lib/skill-tree-router";
import {
  initialEdges,
  initialNodes,
  NODE_PHASE_MAP,
  ROUTED_SKILL_EDGES,
  ROUTER_NODE_BOXES,
  SKILL_EDGE_SPECS,
  SKILL_GRAPH_MAP,
} from "@/lib/tree-config";

describe("skill-tree graph contextual integrity & zero-collision orthogonal routing", () => {
  it("contains all 37 unique skill nodes across Phases 0–6 with zero orphans and complete prerequisite/unlock continuity", () => {
    expect(initialNodes).toHaveLength(37);
    const uniqueIds = new Set(initialNodes.map((n) => n.id));
    expect(uniqueIds.size).toBe(37);

    // Formerly orphaned/dead-end skills must now be contextually connected
    const formerlyBroken = [
      "00-tutor-persona",
      "02-music-arts",
      "02-business-economics-tutor",
      "02-medical-health-tutor",
      "02-arts-design-tutor",
      "02-university-guide",
      "03-literature-review",
      "04-civil-service",
      "04-interview-prep",
      "04-finance-career",
      "04-tech-career",
      "05-cross-cultural",
      "05-emotional-intelligence",
    ];
    for (const slug of formerlyBroken) {
      const rel = SKILL_GRAPH_MAP[slug];
      expect(rel, `missing ${slug} in SKILL_GRAPH_MAP`).toBeDefined();
      expect(
        rel.prerequisites.length + rel.unlocks.length,
        `${slug} must not be orphaned`
      ).toBeGreaterThanOrEqual(2);
    }

    // Every Phase 0 node unlocks >= 1 node; every Phase 1-6 node has >= 1 prerequisite;
    // every Phase 0-5 node unlocks >= 1 downstream skill!
    for (const node of initialNodes) {
      const phase = NODE_PHASE_MAP[node.id];
      const rel = SKILL_GRAPH_MAP[node.id];
      expect(rel).toBeDefined();
      if (phase >= 1) {
        expect(
          rel.prerequisites.length,
          `Phase ${phase} node ${node.id} must have >= 1 prerequisite`
        ).toBeGreaterThanOrEqual(1);
      }
      if (phase <= 5) {
        expect(
          rel.unlocks.length,
          `Phase ${phase} node ${node.id} must unlock >= 1 downstream skill`
        ).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("forms a strict acyclic DAG (zero cycles) with valid node references and source-phase stroke alignment", () => {
    const nodeIds = new Set(initialNodes.map((n) => n.id));
    const inDegree = new Map<string, number>();
    const adj = new Map<string, string[]>();
    for (const id of nodeIds) {
      inDegree.set(id, 0);
      adj.set(id, []);
    }

    for (const edge of SKILL_EDGE_SPECS) {
      expect(nodeIds.has(edge.source), `invalid source ${edge.source}`).toBe(true);
      expect(nodeIds.has(edge.target), `invalid target ${edge.target}`).toBe(true);
      expect(edge.source).not.toBe(edge.target);
      expect(edge.relationId.trim().length).toBeGreaterThan(3);
      expect(edge.relationEn.trim().length).toBeGreaterThan(3);

      // No backward edges to an earlier phase
      expect(NODE_PHASE_MAP[edge.target]).toBeGreaterThanOrEqual(NODE_PHASE_MAP[edge.source]);

      adj.get(edge.source)!.push(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    }

    // Kahn's algorithm confirms 0 cycles across all 37 nodes
    const queue = Array.from(inDegree.entries())
      .filter(([, deg]) => deg === 0)
      .map(([id]) => id);
    let visited = 0;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      visited++;
      for (const nxt of adj.get(cur) ?? []) {
        const nextDeg = (inDegree.get(nxt) ?? 1) - 1;
        inDegree.set(nxt, nextDeg);
        if (nextDeg === 0) queue.push(nxt);
      }
    }
    expect(visited).toBe(37);

    // Every ReactFlow edge uses its true source phase CSS token (never mismatched phase colors)
    for (const rfEdge of initialEdges) {
      const srcPhase = NODE_PHASE_MAP[rfEdge.source];
      expect(rfEdge.style?.stroke).toBe(`var(--phase-${srcPhase}-edge)`);
      expect(rfEdge.type).toBe("smartSkill");
    }
  });

  it("routes EVERY edge with mathematically ZERO geometric intersections through any other skill card", () => {
    const collisions: string[] = [];

    for (const spec of SKILL_EDGE_SPECS) {
      const geom = ROUTED_SKILL_EDGES.get(spec.id);
      expect(geom, `missing routed geometry for ${spec.id}`).toBeDefined();
      const pts = geom!.points;
      expect(pts.length).toBeGreaterThanOrEqual(2);

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        for (const box of ROUTER_NODE_BOXES) {
          if (box.id === spec.source || box.id === spec.target) continue;
          if (segmentIntersectsBox(a, b, box, 4)) {
            collisions.push(
              `${spec.id} (${spec.source} -> ${spec.target}) seg[${i}] (${a.x},${a.y})->(${b.x},${b.y}) cuts through ${box.id} [x:${box.x}..${box.x + box.width}, y:${box.y}..${box.y + box.height}]`
            );
          }
        }
      }
    }

    expect(collisions).toEqual([]);
  });

  it("routes same-row Phase-6 peer synergy edges cleanly horizontally side-to-side (zero pretzels)", () => {
    const finVenture = ROUTED_SKILL_EDGES.get("e-finlit-venture")!;
    expect(finVenture.kind).toBe("peer");
    expect(finVenture.points).toHaveLength(2);
    expect(finVenture.points[0].y).toBe(finVenture.points[1].y);
    expect(finVenture.sourceHandle).toBe("left-out");
    expect(finVenture.targetHandle).toBe("right-in");

    const healthAth = ROUTED_SKILL_EDGES.get("e-health-athletics")!;
    expect(healthAth.kind).toBe("peer");
    expect(healthAth.points).toHaveLength(2);
    expect(healthAth.points[0].y).toBe(healthAth.points[1].y);
    expect(healthAth.sourceHandle).toBe("right-out");
    expect(healthAth.targetHandle).toBe("left-in");
  });
});
