"use client";

import { createContext, useContext } from "react";

export interface SkillTreeHighlightState {
  activePhase: number | null;
  hoveredSlug: string | null;
  relatedSet: Set<string> | null;
  prereqSet: Set<string>;
  unlockSet: Set<string>;
}

const EMPTY_SET = new Set<string>();

export const SkillTreeHighlightContext = createContext<SkillTreeHighlightState>({
  activePhase: null,
  hoveredSlug: null,
  relatedSet: null,
  prereqSet: EMPTY_SET,
  unlockSet: EMPTY_SET,
});

export function useSkillTreeHighlight() {
  return useContext(SkillTreeHighlightContext);
}
