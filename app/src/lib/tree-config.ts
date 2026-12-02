import { Node, Edge } from "@xyflow/react";

// Architectural Grid Layout (4px grid aligned, generous breathing room for crisp legibility)
const NODE_WIDTH = 224;
const NODE_HEIGHT = 86;
const X_GAP = 256;
const Y_GAP = 168;

function centerRow(slugs: string[], y: number, phase: number): Node[] {
  const totalWidth = slugs.length * NODE_WIDTH + (slugs.length - 1) * (X_GAP - NODE_WIDTH);
  const startX = -totalWidth / 2;
  return slugs.map((slug, i) => ({
    id: slug,
    type: "skillNode",
    position: { x: Math.round((startX + i * X_GAP) / 4) * 4, y },
    initialWidth: NODE_WIDTH,
    initialHeight: NODE_HEIGHT,
    data: { slug, phase },
  }));
}

// Phase 0: Foundation (2 nodes)
const phase0 = centerRow(
  ["00-learning-how-to-learn", "00-tutor-persona"],
  0,
  0
);

// Phase 1: K-12 (5 nodes)
const phase1 = centerRow(
  [
    "01-k12-exam-systems",
    "01-k12-humanities",
    "01-k12-languages",
    "01-k12-mathematics",
    "01-k12-sciences",
  ],
  Y_GAP,
  1
);

// Phase 2: University (8 nodes)
const phase2 = centerRow(
  [
    "02-ai-ml-learning",
    "02-arts-design-tutor",
    "02-business-economics-tutor",
    "02-humanities-social-tutor",
    "02-medical-health-tutor",
    "02-music-arts",
    "02-stem-tutor",
    "02-university-guide",
  ],
  Y_GAP * 2,
  2
);

// Phase 3: Research (4 nodes)
const phase3 = centerRow(
  [
    "03-academic-writing",
    "03-data-analysis-stats",
    "03-literature-review",
    "03-research-methodology",
  ],
  Y_GAP * 3,
  3
);

// Phase 4: Career (7 nodes)
const phase4 = centerRow(
  [
    "04-career-navigator",
    "04-civil-service",
    "04-consulting-career",
    "04-finance-career",
    "04-fullstack-webapp",
    "04-interview-prep",
    "04-tech-career",
  ],
  Y_GAP * 4,
  4
);

// Phase 5: Soft Skills (5 nodes)
const phase5 = centerRow(
  [
    "05-communication-skills",
    "05-cross-cultural",
    "05-emotional-intelligence",
    "05-negotiation-persuasion",
    "05-social-intelligence",
  ],
  Y_GAP * 5,
  5
);

// Phase 6: Life Skills & Leverage (6 nodes)
const phase6 = centerRow(
  [
    "06-athletics-sports",
    "06-creativity-innovation",
    "06-critical-thinking",
    "06-entrepreneurship-leverage",
    "06-financial-literacy",
    "06-health-wellness",
  ],
  Y_GAP * 6,
  6
);

export const initialNodes: Node[] = [
  ...phase0,
  ...phase1,
  ...phase2,
  ...phase3,
  ...phase4,
  ...phase5,
  ...phase6,
];

function makeEdge(
  id: string,
  source: string,
  target: string,
  phaseIdx: number,
  animated: boolean = false
): Edge {
  return {
    id,
    source,
    target,
    type: "smoothstep",
    animated,
    style: {
      stroke: `var(--phase-${phaseIdx}-edge)`,
      strokeWidth: 1.75,
    },
  };
}

// Orthogonal smoothstep edges using CSS theme variables (high-contrast parity in light & dark modes)
export const initialEdges: Edge[] = [
  // Phase 0 -> Phase 1
  ...phase1.map((n) =>
    makeEdge(`00-learning-how-to-learn->${n.id}`, "00-learning-how-to-learn", n.id, 0, true)
  ),
  // Phase 1 -> Phase 2 (subject alignment)
  makeEdge("e-hum-hum", "01-k12-humanities", "02-humanities-social-tutor", 1),
  makeEdge("e-sci-stem", "01-k12-sciences", "02-stem-tutor", 1),
  makeEdge("e-math-stem", "01-k12-mathematics", "02-stem-tutor", 1),
  makeEdge("e-lang-arts", "01-k12-languages", "02-arts-design-tutor", 1),
  makeEdge("e-exam-guide", "01-k12-exam-systems", "02-university-guide", 1),
  makeEdge("e-sci-med", "01-k12-sciences", "02-medical-health-tutor", 1),
  makeEdge("e-math-biz", "01-k12-mathematics", "02-business-economics-tutor", 1),
  makeEdge("e-math-aiml", "01-k12-mathematics", "02-ai-ml-learning", 1),
  // Phase 2 -> Phase 3
  makeEdge("e-stem-research", "02-stem-tutor", "03-research-methodology", 2),
  makeEdge("e-stem-data", "02-stem-tutor", "03-data-analysis-stats", 2),
  makeEdge("e-aiml-data", "02-ai-ml-learning", "03-data-analysis-stats", 2),
  makeEdge("e-hum-writing", "02-humanities-social-tutor", "03-academic-writing", 2),
  makeEdge("e-hum-lit", "02-humanities-social-tutor", "03-literature-review", 2),
  // Phase 3 -> Phase 4
  makeEdge("e-research-tech", "03-research-methodology", "04-tech-career", 3),
  makeEdge("e-aiml-tech", "02-ai-ml-learning", "04-tech-career", 2),
  makeEdge("e-aiml-fullstack", "02-ai-ml-learning", "04-fullstack-webapp", 2),
  makeEdge("e-data-finance", "03-data-analysis-stats", "04-finance-career", 3),
  makeEdge("e-writing-consulting", "03-academic-writing", "04-consulting-career", 3),
  makeEdge("e-research-career", "03-research-methodology", "04-career-navigator", 3),
  // Phase 4 -> Phase 5
  makeEdge("e-career-comm", "04-career-navigator", "05-communication-skills", 4),
  makeEdge("e-consulting-nego", "04-consulting-career", "05-negotiation-persuasion", 4),
  makeEdge("e-interview-social", "04-interview-prep", "05-social-intelligence", 4),
  // Phase 5 -> Phase 6
  makeEdge("e-comm-critical", "05-communication-skills", "06-critical-thinking", 5),
  makeEdge("e-ei-health", "05-emotional-intelligence", "06-health-wellness", 5),
  makeEdge("e-health-athletics", "06-health-wellness", "06-athletics-sports", 6),
  makeEdge("e-nego-finance", "05-negotiation-persuasion", "06-financial-literacy", 5),
  makeEdge("e-social-creative", "05-social-intelligence", "06-creativity-innovation", 5),
  makeEdge("e-fullstack-venture", "04-fullstack-webapp", "06-entrepreneurship-leverage", 6),
  makeEdge("e-finance-venture", "06-financial-literacy", "06-entrepreneurship-leverage", 6),
];

/**
 * Knowledge Graph adjacency index used by the KAG (Knowledge-Graph Augmented Generation)
 * AI Mentor engine to traverse prerequisites and downstream unlock paths.
 */
export interface SkillGraphRelations {
  prerequisites: string[];
  unlocks: string[];
}

export const SKILL_GRAPH_MAP: Record<string, SkillGraphRelations> = (() => {
  const map: Record<string, SkillGraphRelations> = {};
  for (const node of initialNodes) {
    map[node.id] = { prerequisites: [], unlocks: [] };
  }
  for (const edge of initialEdges) {
    if (!map[edge.source]) map[edge.source] = { prerequisites: [], unlocks: [] };
    if (!map[edge.target]) map[edge.target] = { prerequisites: [], unlocks: [] };
    if (!map[edge.source].unlocks.includes(edge.target)) {
      map[edge.source].unlocks.push(edge.target);
    }
    if (!map[edge.target].prerequisites.includes(edge.source)) {
      map[edge.target].prerequisites.push(edge.source);
    }
  }
  return map;
})();
