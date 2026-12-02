"use client";

import { createContext, useContext } from "react";

export interface SkillTreeHighlightState {
  activePhase: number | null;
  hoveredSlug: string | null;
  relatedSet: Set<string> | null;
}

export const SkillTreeHighlightContext = createContext<SkillTreeHighlightState>({
  activePhase: null,
  hoveredSlug: null,
  relatedSet: null,
});

export function useSkillTreeHighlight() {
  return useContext(SkillTreeHighlightContext);
}
