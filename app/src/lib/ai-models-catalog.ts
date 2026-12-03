/**
 * Client-safe catalog of flagship & FREE-TIER AI providers and latest 2026 models.
 * Supports:
 *   - Google Gemini (Free Tier AI Studio + Paid)
 *   - Free LLMAPI Gateway (OpenAI-compatible FreeLLMAPI / self-hosted / zero-cost router)
 *   - Groq Free Tier (Ultra-fast LPU Llama/Qwen)
 *   - Cerebras Free Tier (2,000+ tok/s free inference)
 *   - OpenAI ChatGPT
 *   - Anthropic Claude
 *   - DeepSeek
 *   - OpenRouter Gateway (including :free models)
 * Never contains API keys or secrets.
 */

export type AiProviderId =
  | "google"
  | "llmapi_free"
  | "groq"
  | "cerebras"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "openrouter";

export interface AiModelPreset {
  id: string;
  label: string;
  tier: "fast" | "balanced" | "flagship" | "reasoning";
  badge: string;
  descriptionId: string;
  descriptionEn: string;
}

export interface AiProviderMetadata {
  id: AiProviderId;
  name: string;
  shortName: string;
  freeTierAvailable: boolean;
  freeTierNoteId?: string;
  freeTierNoteEn?: string;
  envKeys: string[];
  defaultModel: string;
  defaultBaseUrl?: string;
  accentVar: string;
  tintVar: string;
  borderVar: string;
  docsUrl: string;
  models: AiModelPreset[];
}

export interface AiProviderSettingInput {
  enabled: boolean;
  modelId: string;
  baseUrl?: string;
  apiKeyOverride?: string;
  clearApiKey?: boolean;
  timeoutMs?: number;
}

export interface AiProviderSettingSanitized {
  enabled: boolean;
  modelId: string;
  baseUrl: string;
  timeoutMs: number;
  hasEnvKey: boolean;
  hasAdminKey: boolean;
  adminKeyMask: string | null;
  ready: boolean;
  keySource: "admin" | "env" | "none";
}

export interface AiSystemConfigSanitized {
  id: string | null;
  primaryProvider: AiProviderId;
  fallbackOrder: AiProviderId[];
  providers: Record<AiProviderId, AiProviderSettingSanitized>;
  temperature: number;
  maxTokens: number;
  deterministicFallbackEnabled: boolean;
  updatedByEmail: string | null;
  updatedAt: string | null;
  storageSource: "supabase" | "env-default";
  readyCount: number;
}

export interface AiFallbackAttempt {
  provider: AiProviderId;
  modelId: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
  replyPreview?: string;
}

export const AI_PROVIDER_IDS: AiProviderId[] = [
  "google",
  "llmapi_free",
  "groq",
  "cerebras",
  "openai",
  "anthropic",
  "deepseek",
  "openrouter",
];

export const FREE_TIER_CHAIN_ORDER: AiProviderId[] = [
  "google",
  "llmapi_free",
  "groq",
  "cerebras",
  "openrouter",
  "deepseek",
  "openai",
  "anthropic",
];

export const AI_PROVIDER_CATALOG: Record<AiProviderId, AiProviderMetadata> = {
  google: {
    id: "google",
    name: "Google Gemini",
    shortName: "Gemini",
    freeTierAvailable: true,
    freeTierNoteId: "Gratis di Google AI Studio (tanpa kartu kredit)",
    freeTierNoteEn: "Free tier via Google AI Studio (no credit card)",
    envKeys: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
    defaultModel: "gemini-2.5-flash",
    accentVar: "var(--cat-school-accent)",
    tintVar: "var(--cat-school-tint)",
    borderVar: "var(--cat-school-border)",
    docsUrl: "https://aistudio.google.com/apikey",
    models: [
      {
        id: "gemini-2.5-flash",
        label: "Gemini 2.5 Flash",
        tier: "balanced",
        badge: "Free Tier",
        descriptionId: "Gratis di AI Studio, cepat, konteks 1M token & tool-calling stabil",
        descriptionEn: "Free on AI Studio, fast, 1M context & reliable tool-calling",
      },
      {
        id: "gemini-2.5-pro",
        label: "Gemini 2.5 Pro",
        tier: "flagship",
        badge: "Pro",
        descriptionId: "Penalaran mendalam untuk STEM, kurikulum & analisis",
        descriptionEn: "Deep reasoning for STEM, curriculum & analysis",
      },
      {
        id: "gemini-4-argon",
        label: "Gemini 4 Argon (2026)",
        tier: "flagship",
        badge: "Latest",
        descriptionId: "Model frontier seimbang generasi terbaru Google",
        descriptionEn: "Latest-generation balanced Google frontier model",
      },
      {
        id: "gemini-4-hydrogen",
        label: "Gemini 4 Hydrogen (2026)",
        tier: "fast",
        badge: "Agentic",
        descriptionId: "Respons ultra-cepat untuk agen jadwal & chat harian",
        descriptionEn: "Ultra-fast response for schedule agents & daily chat",
      },
      {
        id: "gemini-4-carbon",
        label: "Gemini 4 Carbon (2026)",
        tier: "reasoning",
        badge: "Reasoning",
        descriptionId: "Penalaran tingkat lanjut untuk riset & olimpiade",
        descriptionEn: "Flagship deep reasoning for research & Olympiad prep",
      },
      {
        id: "gemini-3.8-flash",
        label: "Gemini 3.8 Flash",
        tier: "fast",
        badge: "Fast",
        descriptionId: "Multimodal ringan dengan latensi rendah",
        descriptionEn: "Lightweight multimodal with low latency",
      },
    ],
  },
  llmapi_free: {
    id: "llmapi_free",
    name: "Free LLMAPI Gateway",
    shortName: "Free LLMAPI",
    freeTierAvailable: true,
    freeTierNoteId: "OpenAI-compatible FreeLLMAPI / GitHub Models / gateway gratis",
    freeTierNoteEn: "OpenAI-compatible FreeLLMAPI / GitHub Models / free gateway",
    envKeys: ["LLMAPI_FREE_API_KEY", "FREE_LLM_API_KEY"],
    defaultModel: "auto",
    defaultBaseUrl: "https://models.inference.ai.azure.com",
    accentVar: "var(--cat-sports-accent)",
    tintVar: "var(--cat-sports-tint)",
    borderVar: "var(--cat-sports-border)",
    docsUrl: "https://github.com/tashfeenahmed/freellmapi",
    models: [
      {
        id: "auto",
        label: "Auto Smart Router (FreeLLMAPI)",
        tier: "balanced",
        badge: "Free Auto",
        descriptionId: "Otomatis pilih model gratis tercepat di gateway FreeLLMAPI",
        descriptionEn: "Auto-routes to fastest available free model on FreeLLMAPI",
      },
      {
        id: "gpt-4o-mini",
        label: "GPT-4o Mini (GitHub Models Free)",
        tier: "fast",
        badge: "Free Tier",
        descriptionId: "Akses gratis lewat GitHub Models / FreeLLMAPI endpoint",
        descriptionEn: "Free tier access via GitHub Models / FreeLLMAPI endpoint",
      },
      {
        id: "Llama-3.3-70B-Instruct",
        label: "Llama 3.3 70B Instruct (Free)",
        tier: "balanced",
        badge: "Free Open",
        descriptionId: "Model open-weights 70B kuat untuk tutoring & bahasa Indonesia",
        descriptionEn: "Strong 70B open-weights model for tutoring & multilingual",
      },
      {
        id: "DeepSeek-R1",
        label: "DeepSeek R1 (Free Gateway)",
        tier: "reasoning",
        badge: "Free CoT",
        descriptionId: "Penalaran mendalam gratis via FreeLLMAPI / GitHub Models",
        descriptionEn: "Free deep reasoning via FreeLLMAPI / GitHub Models",
      },
    ],
  },
  groq: {
    id: "groq",
    name: "Groq Free Tier",
    shortName: "Groq",
    freeTierAvailable: true,
    freeTierNoteId: "API gratis super cepat (500+ token/detik) · daftar gratis",
    freeTierNoteEn: "Ultra-fast free API (500+ tok/s) · free developer key",
    envKeys: ["GROQ_API_KEY"],
    defaultModel: "llama-3.3-70b-versatile",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    accentVar: "var(--cat-finance_biz-accent)",
    tintVar: "var(--cat-finance_biz-tint)",
    borderVar: "var(--cat-finance_biz-border)",
    docsUrl: "https://console.groq.com/keys",
    models: [
      {
        id: "llama-3.3-70b-versatile",
        label: "Llama 3.3 70B Versatile",
        tier: "balanced",
        badge: "Free Fast",
        descriptionId: "Gratis, super cepat, mendukung tool-calling jadwal & Bahasa Indonesia",
        descriptionEn: "Free, blazing fast, supports schedule tool-calling & multilingual",
      },
      {
        id: "meta-llama/llama-4-scout-17b-16e-instruct",
        label: "Llama 4 Scout 17B (MoE)",
        tier: "fast",
        badge: "Free 2026",
        descriptionId: "Generasi Llama 4 ultra-ringan & respons instan di Groq LPU",
        descriptionEn: "Next-gen Llama 4 ultra-responsive on Groq LPU",
      },
      {
        id: "qwen/qwen3-32b",
        label: "Qwen 3 32B",
        tier: "reasoning",
        badge: "Free Qwen",
        descriptionId: "Kuat untuk matematika, coding & penalaran terstruktur gratis",
        descriptionEn: "Strong for math, coding & structured reasoning for free",
      },
      {
        id: "llama-3.1-8b-instant",
        label: "Llama 3.1 8B Instant",
        tier: "fast",
        badge: "Ultra Fast",
        descriptionId: "Kuota harian terbesar di Groq untuk fallback bervolume tinggi",
        descriptionEn: "Highest daily free quota on Groq for high-volume failover",
      },
    ],
  },
  cerebras: {
    id: "cerebras",
    name: "Cerebras Free Tier",
    shortName: "Cerebras",
    freeTierAvailable: true,
    freeTierNoteId: "Gratis 1M token/hari · kecepatan 2.000+ token/detik",
    freeTierNoteEn: "Free 1M tokens/day · 2,000+ tokens/sec inference",
    envKeys: ["CEREBRAS_API_KEY"],
    defaultModel: "llama-3.3-70b",
    defaultBaseUrl: "https://api.cerebras.ai/v1",
    accentVar: "var(--cat-communication-accent)",
    tintVar: "var(--cat-communication-tint)",
    borderVar: "var(--cat-communication-border)",
    docsUrl: "https://cloud.cerebras.ai/",
    models: [
      {
        id: "llama-3.3-70b",
        label: "Llama 3.3 70B (Cerebras)",
        tier: "balanced",
        badge: "Free 1M/day",
        descriptionId: "Respons hampir instan (~0,3 dtk) dengan kuota gratis 1 juta token/hari",
        descriptionEn: "Near-instant (~0.3s) with 1M free tokens/day",
      },
      {
        id: "qwen-3-32b",
        label: "Qwen 3 32B (Cerebras)",
        tier: "reasoning",
        badge: "Free CoT",
        descriptionId: "Penalaran tajam & cepat gratis untuk sains, matematika & kode",
        descriptionEn: "Sharp fast free reasoning for STEM, math & code",
      },
      {
        id: "llama3.1-8b",
        label: "Llama 3.1 8B (Cerebras)",
        tier: "fast",
        badge: "Free Fast",
        descriptionId: "Cadangan berkecepatan ekstrem untuk fallback darurat",
        descriptionEn: "Extreme-speed safety fallback tier",
      },
    ],
  },
  openai: {
    id: "openai",
    name: "OpenAI ChatGPT",
    shortName: "ChatGPT",
    freeTierAvailable: false,
    envKeys: ["OPENAI_API_KEY"],
    defaultModel: "gpt-5.2-chat",
    accentVar: "var(--cat-wellness-accent)",
    tintVar: "var(--cat-wellness-tint)",
    borderVar: "var(--cat-wellness-border)",
    docsUrl: "https://platform.openai.com/api-keys",
    models: [
      {
        id: "gpt-5.2-chat",
        label: "GPT-5.2 Chat",
        tier: "balanced",
        badge: "Recommended",
        descriptionId: "Model ChatGPT modern untuk mentoring & tool-calling presisi",
        descriptionEn: "Modern ChatGPT model for mentoring & precise tool-calling",
      },
      {
        id: "gpt-5.4-pro",
        label: "GPT-5.4 Pro",
        tier: "flagship",
        badge: "Flagship",
        descriptionId: "Kualitas tertinggi untuk analisis kurikulum & strategi",
        descriptionEn: "Highest-tier quality for curriculum & strategy analysis",
      },
      {
        id: "gpt-6.2-sol",
        label: "GPT-6.2 Sol (2026)",
        tier: "flagship",
        badge: "Latest",
        descriptionId: "Model flagship generasi terbaru OpenAI 2026",
        descriptionEn: "Latest 2026 OpenAI flagship model",
      },
      {
        id: "gpt-6.2-astra",
        label: "GPT-6.2 Astra (2026)",
        tier: "fast",
        badge: "Fast",
        descriptionId: "Multimodal agentik cepat untuk interaksi real-time",
        descriptionEn: "Fast agentic multimodal for real-time interactions",
      },
      {
        id: "gpt-4.1",
        label: "GPT-4.1",
        tier: "balanced",
        badge: "Stable",
        descriptionId: "Sangat stabil untuk instruksi panjang & kode",
        descriptionEn: "Highly stable for long instructions & coding",
      },
      {
        id: "gpt-4o-mini",
        label: "GPT-4o Mini",
        tier: "fast",
        badge: "Budget",
        descriptionId: "Super hemat & sangat cepat sebagai cadangan aman",
        descriptionEn: "Ultra-cost-effective & fast safety fallback",
      },
    ],
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic Claude",
    shortName: "Claude",
    freeTierAvailable: false,
    envKeys: ["ANTHROPIC_API_KEY"],
    defaultModel: "claude-sonnet-4-5",
    accentVar: "var(--cat-music-accent)",
    tintVar: "var(--cat-music-tint)",
    borderVar: "var(--cat-music-border)",
    docsUrl: "https://console.anthropic.com/settings/keys",
    models: [
      {
        id: "claude-sonnet-4-5",
        label: "Claude Sonnet 4.5",
        tier: "balanced",
        badge: "Recommended",
        descriptionId: "Terbaik untuk mentor Socratic, penulisan natural & pedagogi",
        descriptionEn: "Best-in-class for Socratic mentoring, prose & pedagogy",
      },
      {
        id: "claude-opus-4-5",
        label: "Claude Opus 4.5",
        tier: "flagship",
        badge: "Flagship",
        descriptionId: "Penalaran mendalam & sintesis akademik tingkat atas",
        descriptionEn: "Deepest reasoning & top-tier academic synthesis",
      },
      {
        id: "claude-haiku-4-5",
        label: "Claude Haiku 4.5",
        tier: "fast",
        badge: "Fast",
        descriptionId: "Cepat, ramah biaya & responsif untuk sesi belajar aktif",
        descriptionEn: "Fast, cost-efficient & responsive for active learning",
      },
      {
        id: "claude-sonnet-5.5",
        label: "Claude Sonnet 5.5 (2026)",
        tier: "flagship",
        badge: "Latest",
        descriptionId: "Generasi terbaru Sonnet 2026 dengan kecerdasan tinggi",
        descriptionEn: "Latest 2026 Sonnet generation with frontier intelligence",
      },
      {
        id: "claude-opus-5.5",
        label: "Claude Opus 5.5 (2026)",
        tier: "reasoning",
        badge: "Reasoning",
        descriptionId: "Model puncak Anthropic 2026 untuk masalah kompleks",
        descriptionEn: "Top 2026 Anthropic model for complex problems",
      },
    ],
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    shortName: "DeepSeek",
    freeTierAvailable: false,
    envKeys: ["DEEPSEEK_API_KEY"],
    defaultModel: "deepseek-chat",
    accentVar: "var(--cat-ai_tech-accent)",
    tintVar: "var(--cat-ai_tech-tint)",
    borderVar: "var(--cat-ai_tech-border)",
    docsUrl: "https://platform.deepseek.com/api_keys",
    models: [
      {
        id: "deepseek-chat",
        label: "DeepSeek Chat (V3/V4 Latest)",
        tier: "balanced",
        badge: "Recommended",
        descriptionId: "Alias resmi terbaru DeepSeek, super hemat & sangat cerdas",
        descriptionEn: "Official latest DeepSeek alias, ultra-efficient & sharp",
      },
      {
        id: "deepseek-reasoner",
        label: "DeepSeek Reasoner (R1/V4)",
        tier: "reasoning",
        badge: "Reasoning",
        descriptionId: "Chain-of-thought mendalam untuk matematika, sains & logika",
        descriptionEn: "Deep chain-of-thought for math, science & logic",
      },
      {
        id: "deepseek-flash",
        label: "DeepSeek V4.1 Flash (2026)",
        tier: "fast",
        badge: "Latest",
        descriptionId: "Latensi super rendah untuk asisten interaktif & fallback cepat",
        descriptionEn: "Ultra-low latency for interactive assistants & fast fallback",
      },
      {
        id: "deepseek-v4-pro",
        label: "DeepSeek V4 Pro (2026)",
        tier: "flagship",
        badge: "Pro",
        descriptionId: "Model flagship DeepSeek 2026 untuk riset & pemrograman",
        descriptionEn: "Flagship 2026 DeepSeek model for research & coding",
      },
    ],
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter Gateway",
    shortName: "OpenRouter",
    freeTierAvailable: true,
    freeTierNoteId: "Mendukung puluhan model `:free` (Rp 0) lewat 1 API key",
    freeTierNoteEn: "Supports dozens of `:free` ($0) models via 1 API key",
    envKeys: ["OPENROUTER_API_KEY"],
    defaultModel: "google/gemini-2.5-flash:free",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    accentVar: "var(--cat-learning_meta-accent)",
    tintVar: "var(--cat-learning_meta-tint)",
    borderVar: "var(--cat-learning_meta-border)",
    docsUrl: "https://openrouter.ai/keys",
    models: [
      {
        id: "google/gemini-2.5-flash:free",
        label: "Gemini 2.5 Flash (:free)",
        tier: "balanced",
        badge: "Free $0",
        descriptionId: "Model gratis $0 di OpenRouter untuk fallback otomatis",
        descriptionEn: "$0 free model on OpenRouter for automatic failover",
      },
      {
        id: "deepseek/deepseek-r1:free",
        label: "DeepSeek R1 (:free)",
        tier: "reasoning",
        badge: "Free $0",
        descriptionId: "Penalaran DeepSeek R1 gratis $0 di OpenRouter",
        descriptionEn: "$0 free DeepSeek R1 reasoning on OpenRouter",
      },
      {
        id: "meta-llama/llama-3.3-70b-instruct:free",
        label: "Llama 3.3 70B (:free)",
        tier: "balanced",
        badge: "Free $0",
        descriptionId: "Llama 3.3 70B gratis $0 di OpenRouter",
        descriptionEn: "$0 free Llama 3.3 70B on OpenRouter",
      },
      {
        id: "openai/gpt-5.2-chat",
        label: "GPT-5.2 Chat (via OpenRouter)",
        tier: "balanced",
        badge: "Gateway",
        descriptionId: "Akses OpenAI ChatGPT lewat OpenRouter",
        descriptionEn: "Access OpenAI ChatGPT via OpenRouter",
      },
      {
        id: "anthropic/claude-sonnet-4.5",
        label: "Claude Sonnet 4.5 (via OpenRouter)",
        tier: "flagship",
        badge: "Gateway",
        descriptionId: "Akses Anthropic Claude lewat OpenRouter",
        descriptionEn: "Access Anthropic Claude via OpenRouter",
      },
    ],
  },
};

export function inferProviderFromModelId(modelId: string): AiProviderId | null {
  const low = modelId.trim().toLowerCase();
  if (!low) return null;
  if (low === "auto") return "llmapi_free";
  if (low.includes("/")) return "openrouter";
  if (low.startsWith("gemini-") || low.startsWith("models/gemini")) return "google";
  if (low.startsWith("claude-")) return "anthropic";
  if (low.startsWith("deepseek-")) return "deepseek";
  if (low.startsWith("llama-") || low.startsWith("llama3") || low.startsWith("qwen-")) return "groq";
  if (low.startsWith("gpt-") || low.startsWith("o1") || low.startsWith("o3") || low.startsWith("o4")) {
    return "openai";
  }
  return null;
}
