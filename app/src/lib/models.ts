/**
 * Available AI models for the chat tutor.
 * Supports direct multi-provider routing (Google Gemini, OpenAI ChatGPT,
 * Anthropic Claude, DeepSeek) with automatic Admin fallback chain.
 */

import type { AiProviderId } from "./ai-models-catalog";

export type ModelTier = "fast" | "balanced" | "powerful" | "reasoning";
export type PlanLevel = "free" | "basic" | "pro";

export interface ModelOption {
  id: string;
  provider: AiProviderId;
  label: string;
  description: string;
  tier: ModelTier;
  minPlan: PlanLevel;
}

export const MODELS: ModelOption[] = [
  // ── Fast (quick, cost-effective) — Free tier ──
  {
    id: "gemini-2.5-flash",
    provider: "google",
    label: "Gemini 2.5 Flash",
    description: "Google fast multimodal · 1M context",
    tier: "fast",
    minPlan: "free",
  },
  {
    id: "deepseek-chat",
    provider: "deepseek",
    label: "DeepSeek Chat (V3/V4)",
    description: "DeepSeek ultra-fast & sharp reasoning",
    tier: "fast",
    minPlan: "free",
  },
  {
    id: "deepseek-flash",
    provider: "deepseek",
    label: "DeepSeek V4.1 Flash",
    description: "DeepSeek low-latency agentic flash",
    tier: "fast",
    minPlan: "free",
  },
  {
    id: "gpt-4o-mini",
    provider: "openai",
    label: "GPT-4o Mini",
    description: "OpenAI fast lightweight ChatGPT",
    tier: "fast",
    minPlan: "free",
  },
  {
    id: "claude-haiku-4-5",
    provider: "anthropic",
    label: "Claude Haiku 4.5",
    description: "Anthropic ultra-responsive tutor",
    tier: "fast",
    minPlan: "free",
  },

  // ── Balanced (optimal quality/speed) — Basic tier ──
  {
    id: "gpt-5.2-chat",
    provider: "openai",
    label: "GPT-5.2 Chat",
    description: "OpenAI ChatGPT balanced flagship",
    tier: "balanced",
    minPlan: "basic",
  },
  {
    id: "claude-sonnet-4-5",
    provider: "anthropic",
    label: "Claude Sonnet 4.5",
    description: "Anthropic Socratic mentoring specialist",
    tier: "balanced",
    minPlan: "basic",
  },
  {
    id: "gemini-4-argon",
    provider: "google",
    label: "Gemini 4 Argon",
    description: "Google 2026 balanced frontier model",
    tier: "balanced",
    minPlan: "basic",
  },
  {
    id: "gpt-6.2-astra",
    provider: "openai",
    label: "GPT-6.2 Astra",
    description: "OpenAI 2026 fast multimodal agent",
    tier: "balanced",
    minPlan: "basic",
  },

  // ── Powerful (flagship intelligence) — Pro tier ──
  {
    id: "gemini-2.5-pro",
    provider: "google",
    label: "Gemini 2.5 Pro",
    description: "Google flagship STEM & curriculum model",
    tier: "powerful",
    minPlan: "pro",
  },
  {
    id: "gpt-5.4-pro",
    provider: "openai",
    label: "GPT-5.4 Pro",
    description: "OpenAI flagship deep analysis",
    tier: "powerful",
    minPlan: "pro",
  },
  {
    id: "gpt-6.2-sol",
    provider: "openai",
    label: "GPT-6.2 Sol",
    description: "OpenAI 2026 frontier flagship",
    tier: "powerful",
    minPlan: "pro",
  },
  {
    id: "claude-sonnet-5.5",
    provider: "anthropic",
    label: "Claude Sonnet 5.5",
    description: "Anthropic 2026 frontier Sonnet",
    tier: "powerful",
    minPlan: "pro",
  },
  {
    id: "claude-opus-4-5",
    provider: "anthropic",
    label: "Claude Opus 4.5",
    description: "Anthropic deepest synthesis & pedagogy",
    tier: "powerful",
    minPlan: "pro",
  },
  {
    id: "deepseek-v4-pro",
    provider: "deepseek",
    label: "DeepSeek V4 Pro",
    description: "DeepSeek 2026 flagship model",
    tier: "powerful",
    minPlan: "pro",
  },

  // ── Reasoning (deep chain-of-thought) — Pro tier ──
  {
    id: "deepseek-reasoner",
    provider: "deepseek",
    label: "DeepSeek Reasoner (R1/V4)",
    description: "Deep chain-of-thought math & logic",
    tier: "reasoning",
    minPlan: "pro",
  },
  {
    id: "gemini-4-carbon",
    provider: "google",
    label: "Gemini 4 Carbon",
    description: "Google 2026 deep reasoning frontier",
    tier: "reasoning",
    minPlan: "pro",
  },
  {
    id: "claude-opus-5.5",
    provider: "anthropic",
    label: "Claude Opus 5.5",
    description: "Anthropic 2026 peak reasoning",
    tier: "reasoning",
    minPlan: "pro",
  },
];

export const DEFAULT_MODEL = "gemini-2.5-flash";

/** Task category labels for model router UI */
export type TaskCategoryLabel = "teaching" | "generation" | "code";
export const TASK_CATEGORIES: Array<{ key: TaskCategoryLabel; label: string }> = [
  { key: "teaching", label: "Teaching (user-selected)" },
  { key: "generation", label: "Generation (auto)" },
  { key: "code", label: "Code (auto)" },
];

const STORAGE_KEY = "selected-model";

export function getSavedModel(): string {
  if (typeof window === "undefined") return DEFAULT_MODEL;
  return localStorage.getItem(STORAGE_KEY) || DEFAULT_MODEL;
}

export function saveModel(modelId: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, modelId);
}

export function getModelById(id: string): ModelOption | undefined {
  return MODELS.find((m) => m.id === id);
}

/** Check if a user's plan can access a model */
export function canAccessModel(modelMinPlan: PlanLevel, userPlan: string): boolean {
  if (userPlan === "admin" || userPlan === "pro") return true;
  if (userPlan === "basic") return modelMinPlan === "free" || modelMinPlan === "basic";
  return modelMinPlan === "free";
}

/** Get all model IDs accessible by a plan */
export function getAccessibleModelIds(plan: string): string[] | null {
  if (plan === "admin" || plan === "pro") return null; // null = all
  return MODELS.filter((m) => canAccessModel(m.minPlan, plan)).map((m) => m.id);
}
