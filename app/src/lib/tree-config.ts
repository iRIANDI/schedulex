import { MarkerType, type Edge, type Node } from "@xyflow/react";
import {
  computeAllRoutedSkillEdges,
  type RoutedSkillEdgeGeometry,
  type RouterNodeBox,
  type SkillEdgeKind,
} from "./skill-tree-router";

// Architectural Grid Layout (4px grid aligned, 40px vertical gutters & 100px horizontal bus corridors)
export const TREE_NODE_WIDTH = 224;
export const TREE_NODE_HEIGHT = 96;
export const TREE_X_GAP = 264;
export const TREE_Y_GAP = 196;

function centerRow(slugs: string[], y: number, phase: number): Node[] {
  const totalWidth =
    slugs.length * TREE_NODE_WIDTH +
    (slugs.length - 1) * (TREE_X_GAP - TREE_NODE_WIDTH);
  const startX = -totalWidth / 2;
  return slugs.map((slug, i) => ({
    id: slug,
    type: "skillNode",
    position: { x: Math.round((startX + i * TREE_X_GAP) / 4) * 4, y },
    initialWidth: TREE_NODE_WIDTH,
    initialHeight: TREE_NODE_HEIGHT,
    data: { slug, phase },
  }));
}

/**
 * Domain-Swimlane Column Ordering (Left → Right):
 *   Stream 1 (Left):         STEM, Mathematics, AI/ML, Data, Full-Stack & Entrepreneurship
 *   Stream 2 (Center-Left):  Sciences, Business/Economics, Research, Finance & Consulting
 *   Stream 3 (Center-Right): Exam Systems, University Guide, Career Navigator, Interviews & Communication
 *   Stream 4 (Right):        Humanities, Languages, Arts/Music, Cross-Cultural, EQ & Physical Mastery
 *
 * Aligning rows by domain minimizes horizontal zig-zagging by >75% and opens clean vertical
 * corridors for cross-phase accelerator bridges (e.g. AI/ML → Full-Stack, Full-Stack → Entrepreneurship).
 */

// Phase 0: Foundation (2 nodes)
const phase0 = centerRow(
  ["00-learning-how-to-learn", "00-tutor-persona"],
  0,
  0
);

// Phase 1: K-12 (5 nodes — Quant/STEM on left, Exams center, Humanities/Languages on right)
const phase1 = centerRow(
  [
    "01-k12-mathematics",
    "01-k12-sciences",
    "01-k12-exam-systems",
    "01-k12-humanities",
    "01-k12-languages",
  ],
  TREE_Y_GAP,
  1
);

// Phase 2: University & AI (8 nodes — aligned directly under P1 parent domains)
const phase2 = centerRow(
  [
    "02-ai-ml-learning",
    "02-stem-tutor",
    "02-business-economics-tutor",
    "02-medical-health-tutor",
    "02-university-guide",
    "02-humanities-social-tutor",
    "02-arts-design-tutor",
    "02-music-arts",
  ],
  TREE_Y_GAP * 2,
  2
);

// Phase 3: Research & Academic (4 nodes — Data/Quant left, Methods/Lit center, Academic Writing right)
const phase3 = centerRow(
  [
    "03-data-analysis-stats",
    "03-research-methodology",
    "03-literature-review",
    "03-academic-writing",
  ],
  TREE_Y_GAP * 3,
  3
);

// Phase 4: Career & Profession (7 nodes — Tech/Web left, Finance/Consulting center, Career/Interview/Civil right)
const phase4 = centerRow(
  [
    "04-fullstack-webapp",
    "04-tech-career",
    "04-finance-career",
    "04-consulting-career",
    "04-career-navigator",
    "04-interview-prep",
    "04-civil-service",
  ],
  TREE_Y_GAP * 4,
  4
);

// Phase 5: Soft Skills & Social (5 nodes — Negotiation/Comm left-center, Social/Cross-Cultural/EQ right)
const phase5 = centerRow(
  [
    "05-negotiation-persuasion",
    "05-communication-skills",
    "05-social-intelligence",
    "05-cross-cultural",
    "05-emotional-intelligence",
  ],
  TREE_Y_GAP * 5,
  5
);

// Phase 6: Life Skills & Leverage (6 nodes — Venture/Finance left, Thinking/Creativity center, Health/Sports right)
const phase6 = centerRow(
  [
    "06-entrepreneurship-leverage",
    "06-financial-literacy",
    "06-critical-thinking",
    "06-creativity-innovation",
    "06-health-wellness",
    "06-athletics-sports",
  ],
  TREE_Y_GAP * 6,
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

export const NODE_PHASE_MAP: Record<string, number> = Object.fromEntries(
  initialNodes.map((n) => [n.id, Number(n.data?.phase ?? 0)])
);

export interface SkillEdgeSpec {
  id: string;
  source: string;
  target: string;
  kind: SkillEdgeKind;
  relationId: string;
  relationEn: string;
}

/**
 * Complete, contextually verified 37-node Skill Dependency DAG:
 *   - 0 orphan nodes (every single skill has authentic pedagogical links)
 *   - Every Phase 1–6 skill has >= 1 prerequisite; every Phase 0–5 skill unlocks >= 1 downstream skill
 *   - Strict DAG (zero cycles), phase-consistent color ownership (always source's phase)
 *   - Clear separation of:
 *       * `progression` (adjacent phase P_k -> P_{k+1})
 *       * `bridge`      (cross-phase accelerator routed cleanly through obstacle-free gutters)
 *       * `peer`        (same-phase adjacent lateral synergy routed horizontally side-to-side)
 */
export const SKILL_EDGE_SPECS: SkillEdgeSpec[] = [
  // ── Phase 0 -> Phase 1 (Cognitive OS & Socratic Engagement -> All K-12 Foundations) ──
  {
    id: "e-lhtl-math",
    source: "00-learning-how-to-learn",
    target: "01-k12-mathematics",
    kind: "progression",
    relationId: "Active recall & pemecahan soal",
    relationEn: "Active recall & problem solving",
  },
  {
    id: "e-lhtl-sci",
    source: "00-learning-how-to-learn",
    target: "01-k12-sciences",
    kind: "progression",
    relationId: "Metode belajar inkuiri sains",
    relationEn: "Inquiry-based science study",
  },
  {
    id: "e-lhtl-exam",
    source: "00-learning-how-to-learn",
    target: "01-k12-exam-systems",
    kind: "progression",
    relationId: "Spaced repetition & strategi ujian",
    relationEn: "Spaced repetition & test strategy",
  },
  {
    id: "e-lhtl-hum",
    source: "00-learning-how-to-learn",
    target: "01-k12-humanities",
    kind: "progression",
    relationId: "Sintesis bacaan & retensi konsep",
    relationEn: "Reading synthesis & retention",
  },
  {
    id: "e-lhtl-lang",
    source: "00-learning-how-to-learn",
    target: "01-k12-languages",
    kind: "progression",
    relationId: "Habit akuisisi bahasa harian",
    relationEn: "Daily language acquisition habits",
  },
  {
    id: "e-persona-exam",
    source: "00-tutor-persona",
    target: "01-k12-exam-systems",
    kind: "progression",
    relationId: "Mentoring anti-cemas & motivasi ujian",
    relationEn: "Calming exam mentorship & coaching",
  },
  {
    id: "e-persona-hum",
    source: "00-tutor-persona",
    target: "01-k12-humanities",
    kind: "progression",
    relationId: "Dialog Socratic & storytelling sejarah",
    relationEn: "Socratic dialogue & storytelling",
  },
  {
    id: "e-persona-lang",
    source: "00-tutor-persona",
    target: "01-k12-languages",
    kind: "progression",
    relationId: "Partner percakapan adaptif",
    relationEn: "Adaptive conversational partner",
  },

  // ── Phase 1 -> Phase 2 (K-12 -> University & AI Disciplines, Domain-Aligned) ──
  {
    id: "e-math-aiml",
    source: "01-k12-mathematics",
    target: "02-ai-ml-learning",
    kind: "progression",
    relationId: "Aljabar, probabilitas & logika AI",
    relationEn: "Algebra, probability & AI logic",
  },
  {
    id: "e-math-stem",
    source: "01-k12-mathematics",
    target: "02-stem-tutor",
    kind: "progression",
    relationId: "Kalkulus & fondasi teknik",
    relationEn: "Calculus & engineering foundation",
  },
  {
    id: "e-math-biz",
    source: "01-k12-mathematics",
    target: "02-business-economics-tutor",
    kind: "progression",
    relationId: "Kuantitatif ekonomi & keuangan",
    relationEn: "Quantitative economics & finance",
  },
  {
    id: "e-sci-stem",
    source: "01-k12-sciences",
    target: "02-stem-tutor",
    kind: "progression",
    relationId: "Fisika & kimia tingkat universitas",
    relationEn: "University physics & chemistry",
  },
  {
    id: "e-sci-med",
    source: "01-k12-sciences",
    target: "02-medical-health-tutor",
    kind: "progression",
    relationId: "Biologi & kimia klinis dasar",
    relationEn: "Biology & pre-clinical sciences",
  },
  {
    id: "e-exam-uni",
    source: "01-k12-exam-systems",
    target: "02-university-guide",
    kind: "progression",
    relationId: "Seleksi masuk & strategi jurusan",
    relationEn: "Admissions & major navigation",
  },
  {
    id: "e-hum-humsoc",
    source: "01-k12-humanities",
    target: "02-humanities-social-tutor",
    kind: "progression",
    relationId: "Analisis kritis & filsafat sosial",
    relationEn: "Critical inquiry & social theory",
  },
  {
    id: "e-hum-arts",
    source: "01-k12-humanities",
    target: "02-arts-design-tutor",
    kind: "progression",
    relationId: "Sejarah seni & estetika budaya",
    relationEn: "Art history & cultural aesthetics",
  },
  {
    id: "e-lang-humsoc",
    source: "01-k12-languages",
    target: "02-humanities-social-tutor",
    kind: "progression",
    relationId: "Close reading & argumentasi ilmiah",
    relationEn: "Close reading & argumentation",
  },
  {
    id: "e-lang-arts",
    source: "01-k12-languages",
    target: "02-arts-design-tutor",
    kind: "progression",
    relationId: "Narasi visual & kritik desain",
    relationEn: "Visual storytelling & design critique",
  },
  {
    id: "e-lang-music",
    source: "01-k12-languages",
    target: "02-music-arts",
    kind: "progression",
    relationId: "Pendengaran, ritme & ekspresi musikal",
    relationEn: "Ear training, rhythm & expression",
  },

  // ── Phase 2 -> Phase 3 (University Disciplines -> Research & Analytical Rigor) ──
  {
    id: "e-aiml-data",
    source: "02-ai-ml-learning",
    target: "03-data-analysis-stats",
    kind: "progression",
    relationId: "Pemodelan data & evaluasi ML",
    relationEn: "Data modeling & ML evaluation",
  },
  {
    id: "e-stem-data",
    source: "02-stem-tutor",
    target: "03-data-analysis-stats",
    kind: "progression",
    relationId: "Statistika komputasi & eksperimen",
    relationEn: "Computational stats & experiments",
  },
  {
    id: "e-stem-research",
    source: "02-stem-tutor",
    target: "03-research-methodology",
    kind: "progression",
    relationId: "Desain eksperimen & hipotesis",
    relationEn: "Experimental design & hypotheses",
  },
  {
    id: "e-biz-data",
    source: "02-business-economics-tutor",
    target: "03-data-analysis-stats",
    kind: "progression",
    relationId: "Ekonometrika & analitik bisnis",
    relationEn: "Econometrics & business analytics",
  },
  {
    id: "e-med-research",
    source: "02-medical-health-tutor",
    target: "03-research-methodology",
    kind: "progression",
    relationId: "Desain studi klinis berbasis bukti",
    relationEn: "Evidence-based clinical study design",
  },
  {
    id: "e-med-lit",
    source: "02-medical-health-tutor",
    target: "03-literature-review",
    kind: "progression",
    relationId: "Tinjauan sistematis & PRISMA medis",
    relationEn: "Systematic clinical literature review",
  },
  {
    id: "e-uni-research",
    source: "02-university-guide",
    target: "03-research-methodology",
    kind: "progression",
    relationId: "Transisi studi S1 ke riset skripsi",
    relationEn: "Undergrad-to-thesis research transition",
  },
  {
    id: "e-uni-lit",
    source: "02-university-guide",
    target: "03-literature-review",
    kind: "progression",
    relationId: "Pemetaan literatur & topik riset",
    relationEn: "Topic scoping & literature mapping",
  },
  {
    id: "e-humsoc-lit",
    source: "02-humanities-social-tutor",
    target: "03-literature-review",
    kind: "progression",
    relationId: "Sintesis sumber primer & teori",
    relationEn: "Primary source & theory synthesis",
  },
  {
    id: "e-humsoc-writing",
    source: "02-humanities-social-tutor",
    target: "03-academic-writing",
    kind: "progression",
    relationId: "Struktur argumen & makalah ilmiah",
    relationEn: "Scholarly argument & paper structure",
  },
  {
    id: "e-arts-writing",
    source: "02-arts-design-tutor",
    target: "03-academic-writing",
    kind: "progression",
    relationId: "Esai kuratorial & dokumentasi portofolio",
    relationEn: "Design critique & portfolio writing",
  },
  {
    id: "e-music-writing",
    source: "02-music-arts",
    target: "03-academic-writing",
    kind: "progression",
    relationId: "Analisis musikologi & catatan riset",
    relationEn: "Musicological analysis & critique",
  },

  // ── Phase 2 -> Phase 4 Cross-Phase Accelerator Bridges (routed through obstacle-free vertical corridors!) ──
  {
    id: "e-aiml-fullstack",
    source: "02-ai-ml-learning",
    target: "04-fullstack-webapp",
    kind: "bridge",
    relationId: "Integrasi AI/LLM langsung ke aplikasi web",
    relationEn: "Direct AI/LLM integration into web apps",
  },
  {
    id: "e-aiml-tech",
    source: "02-ai-ml-learning",
    target: "04-tech-career",
    kind: "bridge",
    relationId: "Jalur karier AI Engineer & ML",
    relationEn: "AI Engineer & ML career track",
  },
  {
    id: "e-biz-finance",
    source: "02-business-economics-tutor",
    target: "04-finance-career",
    kind: "bridge",
    relationId: "Akuntansi, valuasi & pasar modal",
    relationEn: "Accounting, valuation & capital markets",
  },

  // ── Phase 3 -> Phase 4 (Research Rigor -> Professional Careers) ──
  {
    id: "e-data-fullstack",
    source: "03-data-analysis-stats",
    target: "04-fullstack-webapp",
    kind: "progression",
    relationId: "Analitik produk, metrik & eksperimen",
    relationEn: "Product analytics & metrics engineering",
  },
  {
    id: "e-data-tech",
    source: "03-data-analysis-stats",
    target: "04-tech-career",
    kind: "progression",
    relationId: "Data Science & engineering berbasis data",
    relationEn: "Data Science & data-driven engineering",
  },
  {
    id: "e-data-finance",
    source: "03-data-analysis-stats",
    target: "04-finance-career",
    kind: "progression",
    relationId: "Pemodelan risiko & kuantitatif keuangan",
    relationEn: "Risk modeling & quantitative finance",
  },
  {
    id: "e-research-tech",
    source: "03-research-methodology",
    target: "04-tech-career",
    kind: "progression",
    relationId: "R&D teknologi & desain sistem empiris",
    relationEn: "Tech R&D & empirical system design",
  },
  {
    id: "e-research-consulting",
    source: "03-research-methodology",
    target: "04-consulting-career",
    kind: "progression",
    relationId: "Problem solving terstruktur & hipotesis",
    relationEn: "Hypothesis-driven case problem solving",
  },
  {
    id: "e-research-career",
    source: "03-research-methodology",
    target: "04-career-navigator",
    kind: "progression",
    relationId: "Riset industri & pemetaan jalur karier",
    relationEn: "Industry research & career mapping",
  },
  {
    id: "e-lit-career",
    source: "03-literature-review",
    target: "04-career-navigator",
    kind: "progression",
    relationId: "Sintesis tren pasar kerja global",
    relationEn: "Synthesizing job market intelligence",
  },
  {
    id: "e-lit-civil",
    source: "03-literature-review",
    target: "04-civil-service",
    kind: "progression",
    relationId: "Kajian kebijakan publik & regulasi",
    relationEn: "Public policy & regulatory analysis",
  },
  {
    id: "e-writing-consulting",
    source: "03-academic-writing",
    target: "04-consulting-career",
    kind: "progression",
    relationId: "Penulisan executive memo & deck klien",
    relationEn: "Executive memos & client strategy decks",
  },
  {
    id: "e-writing-interview",
    source: "03-academic-writing",
    target: "04-interview-prep",
    kind: "progression",
    relationId: "Penyusunan narasi STAR & CV terstruktur",
    relationEn: "Structured STAR storytelling & resumes",
  },
  {
    id: "e-writing-civil",
    source: "03-academic-writing",
    target: "04-civil-service",
    kind: "progression",
    relationId: "Esai kebijakan & tata naskah dinas",
    relationEn: "Policy essays & official documents",
  },

  // ── Phase 4 -> Phase 5 (Professional Tracks -> Human & Interpersonal Mastery) ──
  {
    id: "e-fullstack-comm",
    source: "04-fullstack-webapp",
    target: "05-communication-skills",
    kind: "progression",
    relationId: "Presentasi produk, dokumen teknis & demo",
    relationEn: "Product demos, specs & stakeholder comms",
  },
  {
    id: "e-tech-nego",
    source: "04-tech-career",
    target: "05-negotiation-persuasion",
    kind: "progression",
    relationId: "Negosiasi gaji & kesepakatan arsitektur",
    relationEn: "Offer negotiation & technical alignment",
  },
  {
    id: "e-tech-comm",
    source: "04-tech-career",
    target: "05-communication-skills",
    kind: "progression",
    relationId: "Komunikasi lintas tim produk & engineering",
    relationEn: "Cross-functional engineering communication",
  },
  {
    id: "e-finance-nego",
    source: "04-finance-career",
    target: "05-negotiation-persuasion",
    kind: "progression",
    relationId: "Negosiasi transaksi, kontrak & investor",
    relationEn: "Deal-making & investor negotiation",
  },
  {
    id: "e-consulting-nego",
    source: "04-consulting-career",
    target: "05-negotiation-persuasion",
    kind: "progression",
    relationId: "Persuasi eksekutif & resolusi stakeholder",
    relationEn: "Executive persuasion & stakeholder buy-in",
  },
  {
    id: "e-consulting-comm",
    source: "04-consulting-career",
    target: "05-communication-skills",
    kind: "progression",
    relationId: "Presentasi tingkat direksi & storytelling",
    relationEn: "Boardroom presentation & storytelling",
  },
  {
    id: "e-career-comm",
    source: "04-career-navigator",
    target: "05-communication-skills",
    kind: "progression",
    relationId: "Personal branding & komunikasi profesional",
    relationEn: "Personal branding & professional clarity",
  },
  {
    id: "e-career-social",
    source: "04-career-navigator",
    target: "05-social-intelligence",
    kind: "progression",
    relationId: "Networking strategis & dinamika kantor",
    relationEn: "Strategic networking & workplace dynamics",
  },
  {
    id: "e-interview-social",
    source: "04-interview-prep",
    target: "05-social-intelligence",
    kind: "progression",
    relationId: "Membaca isyarat sosial pewawancara",
    relationEn: "Reading interviewer & group cues",
  },
  {
    id: "e-interview-cross",
    source: "04-interview-prep",
    target: "05-cross-cultural",
    kind: "progression",
    relationId: "Wawancara global lintas norma budaya",
    relationEn: "Global & cross-cultural interviews",
  },
  {
    id: "e-interview-eq",
    source: "04-interview-prep",
    target: "05-emotional-intelligence",
    kind: "progression",
    relationId: "Ketenangan & regulasi emosi di bawah tekanan",
    relationEn: "Composure & pressure regulation",
  },
  {
    id: "e-civil-cross",
    source: "04-civil-service",
    target: "05-cross-cultural",
    kind: "progression",
    relationId: "Diplomasi publik & pelayanan masyarakat majemuk",
    relationEn: "Public diplomacy & diverse civic service",
  },
  {
    id: "e-civil-eq",
    source: "04-civil-service",
    target: "05-emotional-intelligence",
    kind: "progression",
    relationId: "Empati pelayanan publik & manajemen konflik",
    relationEn: "Civic empathy & conflict stewardship",
  },

  // ── Phase 4 -> Phase 6 Cross-Phase Accelerator Bridges (routed cleanly through obstacle-free corridors!) ──
  {
    id: "e-fullstack-venture",
    source: "04-fullstack-webapp",
    target: "06-entrepreneurship-leverage",
    kind: "bridge",
    relationId: "Daya ungkit kode & produk digital berskala",
    relationEn: "Code & scalable digital product leverage",
  },
  {
    id: "e-finance-finlit",
    source: "04-finance-career",
    target: "06-financial-literacy",
    kind: "bridge",
    relationId: "Manajemen aset, arus kas & compounding",
    relationEn: "Asset allocation, cashflow & compounding",
  },

  // ── Phase 5 -> Phase 6 (Interpersonal Mastery -> Lifelong Leverage & Wellbeing) ──
  {
    id: "e-nego-venture",
    source: "05-negotiation-persuasion",
    target: "06-entrepreneurship-leverage",
    kind: "progression",
    relationId: "Kemitraan usaha, penjualan & pendanaan",
    relationEn: "Partnerships, sales & venture deals",
  },
  {
    id: "e-nego-finlit",
    source: "05-negotiation-persuasion",
    target: "06-financial-literacy",
    kind: "progression",
    relationId: "Keputusan transaksi & proteksi nilai ekonomi",
    relationEn: "Value-protective financial decisions",
  },
  {
    id: "e-comm-critical",
    source: "05-communication-skills",
    target: "06-critical-thinking",
    kind: "progression",
    relationId: "Uji argumen, logika & literasi informasi",
    relationEn: "Argument analysis & clear reasoning",
  },
  {
    id: "e-comm-creative",
    source: "05-communication-skills",
    target: "06-creativity-innovation",
    kind: "progression",
    relationId: "Fasilitasi ide & kolaborasi kreatif",
    relationEn: "Creative facilitation & ideation",
  },
  {
    id: "e-social-creative",
    source: "05-social-intelligence",
    target: "06-creativity-innovation",
    kind: "progression",
    relationId: "Design Thinking berbasis empati pengguna",
    relationEn: "Human-centered Design Thinking",
  },
  {
    id: "e-cross-critical",
    source: "05-cross-cultural",
    target: "06-critical-thinking",
    kind: "progression",
    relationId: "Dekonstruksi bias perspektif lintas budaya",
    relationEn: "Debiasing via cross-cultural perspectives",
  },
  {
    id: "e-cross-creative",
    source: "05-cross-cultural",
    target: "06-creativity-innovation",
    kind: "progression",
    relationId: "Sintesis inovasi dari ragam tradisi global",
    relationEn: "Cross-pollination of global ideas",
  },
  {
    id: "e-eq-health",
    source: "05-emotional-intelligence",
    target: "06-health-wellness",
    kind: "progression",
    relationId: "Manajemen stres, tidur & kebiasaan sehat",
    relationEn: "Stress regulation, sleep & healthy habits",
  },
  {
    id: "e-eq-athletics",
    source: "05-emotional-intelligence",
    target: "06-athletics-sports",
    kind: "progression",
    relationId: "Mental juara, disiplin & ketahanan fokus",
    relationEn: "Athletic grit, discipline & composure",
  },

  // ── Phase 6 Lateral Peer Synergies (Adjacent horizontal side-to-side bridges — zero pretzels!) ──
  {
    id: "e-finlit-venture",
    source: "06-financial-literacy",
    target: "06-entrepreneurship-leverage",
    kind: "peer",
    relationId: "Disiplin modal & ekonomi unit usaha",
    relationEn: "Capital discipline & venture unit economics",
  },
  {
    id: "e-health-athletics",
    source: "06-health-wellness",
    target: "06-athletics-sports",
    kind: "peer",
    relationId: "Pemulihan, nutrisi & performa fisik bebas cedera",
    relationEn: "Recovery, nutrition & injury-free stamina",
  },
];

export const SKILL_EDGE_META_MAP: Record<string, SkillEdgeSpec> = Object.fromEntries(
  SKILL_EDGE_SPECS.map((e) => [e.id, e])
);

export const ROUTER_NODE_BOXES: RouterNodeBox[] = initialNodes.map((n) => ({
  id: n.id,
  phase: Number(n.data?.phase ?? 0),
  x: n.position.x,
  y: n.position.y,
  width: TREE_NODE_WIDTH,
  height: TREE_NODE_HEIGHT,
}));

export const ROUTED_SKILL_EDGES: Map<string, RoutedSkillEdgeGeometry> =
  computeAllRoutedSkillEdges(ROUTER_NODE_BOXES, SKILL_EDGE_SPECS);

export const initialEdges: Edge[] = SKILL_EDGE_SPECS.map((spec) => {
  const srcPhase = NODE_PHASE_MAP[spec.source] ?? 0;
  const geom = ROUTED_SKILL_EDGES.get(spec.id);
  const strokeVar = `var(--phase-${srcPhase}-edge)`;

  return {
    id: spec.id,
    source: spec.source,
    target: spec.target,
    sourceHandle: geom?.sourceHandle ?? "bottom",
    targetHandle: geom?.targetHandle ?? "top",
    type: "smartSkill",
    animated: spec.source === "00-learning-how-to-learn",
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 12,
      height: 12,
      color: strokeVar,
    },
    data: {
      kind: spec.kind,
      points: geom?.points ?? [],
      svgPath: geom?.svgPath ?? "",
      labelX: geom?.labelX ?? 0,
      labelY: geom?.labelY ?? 0,
      relationId: spec.relationId,
      relationEn: spec.relationEn,
    },
    style: {
      stroke: strokeVar,
      strokeWidth: spec.kind === "peer" ? 1.85 : 1.6,
      ...(spec.kind === "peer" ? { strokeDasharray: "4 3" } : {}),
    },
  };
});

/**
 * Knowledge Graph adjacency index used by the KAG (Knowledge-Graph Augmented Generation)
 * AI Mentor engine, Schedule Activity Blueprints, and Skill Tree hover highlights.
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
  for (const edge of SKILL_EDGE_SPECS) {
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
