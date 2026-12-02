import type { CSSProperties } from "react";
import {
  BookOpen,
  Music,
  Trophy,
  Cpu,
  TrendingUp,
  MessageSquare,
  Brain,
  HeartPulse,
  GraduationCap,
  Sparkles,
  Gamepad2,
  Moon,
} from "lucide-react";
import type { ScheduleCategory } from "@/types/schedule";

export interface CategoryThemeMeta {
  accentVar: string;
  bgVar: string;
  bgHoverVar: string;
  borderVar: string;
  glowVar: string;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * 12 Distinct, High-Contrast Semantic Domain Color Themes (Light + Dark Dual Parity).
 * Every color resolves exclusively through :root / .dark CSS tokens in globals.css.
 */
export const CATEGORY_THEME: Record<ScheduleCategory, CategoryThemeMeta> = {
  school: {
    accentVar: "var(--cat-school-accent)",
    bgVar: "var(--cat-school-bg)",
    bgHoverVar: "var(--cat-school-bg-hover)",
    borderVar: "var(--cat-school-border)",
    glowVar: "var(--cat-school-glow)",
    icon: GraduationCap,
  },
  math: {
    accentVar: "var(--cat-math-accent)",
    bgVar: "var(--cat-math-bg)",
    bgHoverVar: "var(--cat-math-bg-hover)",
    borderVar: "var(--cat-math-border)",
    glowVar: "var(--cat-math-glow)",
    icon: BookOpen,
  },
  ai_tech: {
    accentVar: "var(--cat-ai_tech-accent)",
    bgVar: "var(--cat-ai_tech-bg)",
    bgHoverVar: "var(--cat-ai_tech-bg-hover)",
    borderVar: "var(--cat-ai_tech-border)",
    glowVar: "var(--cat-ai_tech-glow)",
    icon: Cpu,
  },
  sports: {
    accentVar: "var(--cat-sports-accent)",
    bgVar: "var(--cat-sports-bg)",
    bgHoverVar: "var(--cat-sports-bg-hover)",
    borderVar: "var(--cat-sports-border)",
    glowVar: "var(--cat-sports-glow)",
    icon: Trophy,
  },
  music: {
    accentVar: "var(--cat-music-accent)",
    bgVar: "var(--cat-music-bg)",
    bgHoverVar: "var(--cat-music-bg-hover)",
    borderVar: "var(--cat-music-border)",
    glowVar: "var(--cat-music-glow)",
    icon: Music,
  },
  finance_biz: {
    accentVar: "var(--cat-finance_biz-accent)",
    bgVar: "var(--cat-finance_biz-bg)",
    bgHoverVar: "var(--cat-finance_biz-bg-hover)",
    borderVar: "var(--cat-finance_biz-border)",
    glowVar: "var(--cat-finance_biz-glow)",
    icon: TrendingUp,
  },
  communication: {
    accentVar: "var(--cat-communication-accent)",
    bgVar: "var(--cat-communication-bg)",
    bgHoverVar: "var(--cat-communication-bg-hover)",
    borderVar: "var(--cat-communication-border)",
    glowVar: "var(--cat-communication-glow)",
    icon: MessageSquare,
  },
  learning_meta: {
    accentVar: "var(--cat-learning_meta-accent)",
    bgVar: "var(--cat-learning_meta-bg)",
    bgHoverVar: "var(--cat-learning_meta-bg-hover)",
    borderVar: "var(--cat-learning_meta-border)",
    glowVar: "var(--cat-learning_meta-glow)",
    icon: Brain,
  },
  wellness: {
    accentVar: "var(--cat-wellness-accent)",
    bgVar: "var(--cat-wellness-bg)",
    bgHoverVar: "var(--cat-wellness-bg-hover)",
    borderVar: "var(--cat-wellness-border)",
    glowVar: "var(--cat-wellness-glow)",
    icon: HeartPulse,
  },
  sabbath: {
    accentVar: "var(--cat-sabbath-accent)",
    bgVar: "var(--cat-sabbath-bg)",
    bgHoverVar: "var(--cat-sabbath-bg-hover)",
    borderVar: "var(--cat-sabbath-border)",
    glowVar: "var(--cat-sabbath-glow)",
    icon: Sparkles,
  },
  play: {
    accentVar: "var(--cat-play-accent)",
    bgVar: "var(--cat-play-bg)",
    bgHoverVar: "var(--cat-play-bg-hover)",
    borderVar: "var(--cat-play-border)",
    glowVar: "var(--cat-play-glow)",
    icon: Gamepad2,
  },
  rest: {
    accentVar: "var(--cat-rest-accent)",
    bgVar: "var(--cat-rest-bg)",
    bgHoverVar: "var(--cat-rest-bg-hover)",
    borderVar: "var(--cat-rest-border)",
    glowVar: "var(--cat-rest-glow)",
    icon: Moon,
  },
};

export function getCategoryCssVars(category: ScheduleCategory): CSSProperties {
  const meta = CATEGORY_THEME[category] ?? CATEGORY_THEME.learning_meta;
  return {
    ["--card-accent" as string]: meta.accentVar,
    ["--card-bg" as string]: meta.bgVar,
    ["--card-bg-hover" as string]: meta.bgHoverVar,
    ["--card-border" as string]: meta.borderVar,
    ["--card-glow" as string]: meta.glowVar,
  };
}
