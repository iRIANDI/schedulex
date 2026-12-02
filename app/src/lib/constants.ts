import { PhaseInfo } from "@/types/skill";

export interface PhaseThemeTokens extends PhaseInfo {
  lightColor: string;
  accentVar: string;
  tintVar: string;
  borderVar: string;
  edgeVar: string;
  shortCode: string;
}

export const PHASES: PhaseThemeTokens[] = [
  {
    id: 0,
    name: "Foundation",
    shortCode: "P0",
    color: "#a78bfa",
    lightColor: "#6d28d9",
    bgColor: "rgba(167, 139, 250, 0.15)",
    borderColor: "rgba(167, 139, 250, 0.5)",
    accentVar: "var(--phase-0-accent)",
    tintVar: "var(--phase-0-tint)",
    borderVar: "var(--phase-0-border)",
    edgeVar: "var(--phase-0-edge)",
    emoji: "🧠",
  },
  {
    id: 1,
    name: "K-12 Education",
    shortCode: "P1",
    color: "#60a5fa",
    lightColor: "#1d4ed8",
    bgColor: "rgba(96, 165, 250, 0.15)",
    borderColor: "rgba(96, 165, 250, 0.5)",
    accentVar: "var(--phase-1-accent)",
    tintVar: "var(--phase-1-tint)",
    borderVar: "var(--phase-1-border)",
    edgeVar: "var(--phase-1-edge)",
    emoji: "📚",
  },
  {
    id: 2,
    name: "University",
    shortCode: "P2",
    color: "#34d399",
    lightColor: "#047857",
    bgColor: "rgba(52, 211, 153, 0.15)",
    borderColor: "rgba(52, 211, 153, 0.5)",
    accentVar: "var(--phase-2-accent)",
    tintVar: "var(--phase-2-tint)",
    borderVar: "var(--phase-2-border)",
    edgeVar: "var(--phase-2-edge)",
    emoji: "🎓",
  },
  {
    id: 3,
    name: "Research",
    shortCode: "P3",
    color: "#fbbf24",
    lightColor: "#b45309",
    bgColor: "rgba(251, 191, 36, 0.15)",
    borderColor: "rgba(251, 191, 36, 0.5)",
    accentVar: "var(--phase-3-accent)",
    tintVar: "var(--phase-3-tint)",
    borderVar: "var(--phase-3-border)",
    edgeVar: "var(--phase-3-edge)",
    emoji: "🔬",
  },
  {
    id: 4,
    name: "Career",
    shortCode: "P4",
    color: "#fb923c",
    lightColor: "#c2410c",
    bgColor: "rgba(251, 146, 60, 0.15)",
    borderColor: "rgba(251, 146, 60, 0.5)",
    accentVar: "var(--phase-4-accent)",
    tintVar: "var(--phase-4-tint)",
    borderVar: "var(--phase-4-border)",
    edgeVar: "var(--phase-4-edge)",
    emoji: "💼",
  },
  {
    id: 5,
    name: "Soft Skills",
    shortCode: "P5",
    color: "#f472b6",
    lightColor: "#be185d",
    bgColor: "rgba(244, 114, 182, 0.15)",
    borderColor: "rgba(244, 114, 182, 0.5)",
    accentVar: "var(--phase-5-accent)",
    tintVar: "var(--phase-5-tint)",
    borderVar: "var(--phase-5-border)",
    edgeVar: "var(--phase-5-edge)",
    emoji: "🤝",
  },
  {
    id: 6,
    name: "Life Skills",
    shortCode: "P6",
    color: "#2dd4bf",
    lightColor: "#0f766e",
    bgColor: "rgba(45, 212, 191, 0.15)",
    borderColor: "rgba(45, 212, 191, 0.5)",
    accentVar: "var(--phase-6-accent)",
    tintVar: "var(--phase-6-tint)",
    borderVar: "var(--phase-6-border)",
    edgeVar: "var(--phase-6-edge)",
    emoji: "🌟",
  },
];

export const PHASE_NAMES: Record<number, string> = Object.fromEntries(
  PHASES.map((p) => [p.id, p.name])
);
