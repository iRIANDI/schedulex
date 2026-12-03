/**
 * Enterprise Multi-Provider AI Router with Automatic Ordered Fallback.
 * Supports:
 *   - Google Gemini (@ai-sdk/google)
 *   - OpenAI ChatGPT (@ai-sdk/openai)
 *   - Anthropic Claude (@ai-sdk/anthropic)
 *   - DeepSeek (@ai-sdk/deepseek)
 *   - OpenRouter Gateway (@ai-sdk/openai compatible)
 *
 * Persists Admin overrides securely in Supabase `public.ai_system_settings` (ULID PK, RLS locked to service_role).
 * NEVER exposes raw API keys to client components.
 */

import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createDeepSeek } from "@ai-sdk/deepseek";
import {
  createUIMessageStreamResponse,
  generateText,
  streamText,
  type LanguageModel,
  type ModelMessage,
  type UIMessageChunk,
} from "ai";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createProxyFetch } from "./openai-client";
import { generateUlid } from "./ulid";
import {
  AI_PROVIDER_CATALOG,
  AI_PROVIDER_IDS,
  inferProviderFromModelId,
  type AiFallbackAttempt,
  type AiProviderId,
  type AiProviderSettingInput,
  type AiProviderSettingSanitized,
  type AiSystemConfigSanitized,
} from "./ai-models-catalog";

export interface AiProviderSettingInternal {
  enabled: boolean;
  modelId: string;
  baseUrl: string;
  apiKeyOverride: string;
  timeoutMs: number;
}

export interface AiSystemConfigInternal {
  id: string | null;
  primaryProvider: AiProviderId;
  fallbackOrder: AiProviderId[];
  providers: Record<AiProviderId, AiProviderSettingInternal>;
  temperature: number;
  maxTokens: number;
  deterministicFallbackEnabled: boolean;
  updatedByEmail: string | null;
  updatedAt: string | null;
  storageSource: "supabase" | "env-default";
}

export interface ExecutionCandidate {
  provider: AiProviderId;
  modelId: string;
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
}

export class AllAiProvidersFailedError extends Error {
  public readonly attempts: AiFallbackAttempt[];
  constructor(message: string, attempts: AiFallbackAttempt[]) {
    super(message);
    this.name = "AllAiProvidersFailedError";
    this.attempts = attempts;
  }
}

const DEFAULT_TIMEOUT_MS = 22_000;
const CONFIG_CACHE_TTL_MS = 15_000;

let cachedConfig: { value: AiSystemConfigInternal; expiresAt: number } | null = null;
const sharedProxyFetch = createProxyFetch();

export function invalidateAiConfigCache(): void {
  cachedConfig = null;
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function isPlaceholderKey(key: string | undefined | null): boolean {
  if (!key) return true;
  const trimmed = key.trim();
  if (trimmed.length < 10) return true;
  const low = trimmed.toLowerCase();
  return (
    low.startsWith("sk-...") ||
    low.startsWith("your-") ||
    low.startsWith("placeholder") ||
    low === "changeme" ||
    low.includes("xxx")
  );
}

export function maskSecretKey(raw: string | undefined | null): string | null {
  if (!raw || isPlaceholderKey(raw)) return null;
  const trimmed = raw.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export function getEnvApiKeyForProvider(provider: AiProviderId): string {
  const openAiBase = (process.env.OPENAI_BASE_URL || "").toLowerCase();
  const isLegacyOpenRouter = openAiBase.includes("openrouter.ai");

  switch (provider) {
    case "google": {
      const k = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
      return isPlaceholderKey(k) ? "" : k.trim();
    }
    case "llmapi_free": {
      const k = process.env.LLMAPI_FREE_API_KEY || process.env.FREE_LLM_API_KEY || "";
      return isPlaceholderKey(k) ? "" : k.trim();
    }
    case "groq": {
      const k = process.env.GROQ_API_KEY || "";
      return isPlaceholderKey(k) ? "" : k.trim();
    }
    case "cerebras": {
      const k = process.env.CEREBRAS_API_KEY || "";
      return isPlaceholderKey(k) ? "" : k.trim();
    }
    case "openai": {
      if (isLegacyOpenRouter) return "";
      const k = process.env.OPENAI_API_KEY || "";
      return isPlaceholderKey(k) ? "" : k.trim();
    }
    case "anthropic": {
      const k = process.env.ANTHROPIC_API_KEY || "";
      return isPlaceholderKey(k) ? "" : k.trim();
    }
    case "deepseek": {
      const k = process.env.DEEPSEEK_API_KEY || "";
      return isPlaceholderKey(k) ? "" : k.trim();
    }
    case "openrouter": {
      const direct = process.env.OPENROUTER_API_KEY || "";
      if (!isPlaceholderKey(direct)) return direct.trim();
      if (isLegacyOpenRouter && !isPlaceholderKey(process.env.OPENAI_API_KEY)) {
        return (process.env.OPENAI_API_KEY || "").trim();
      }
      return "";
    }
  }
}

function normalizeProviderOrder(
  primary: AiProviderId,
  order: unknown
): AiProviderId[] {
  const rawList = Array.isArray(order) ? order : [];
  const valid = rawList.filter((item): item is AiProviderId =>
    typeof item === "string" && (AI_PROVIDER_IDS as string[]).includes(item)
  );
  const merged = [primary, ...valid, ...AI_PROVIDER_IDS];
  return Array.from(new Set(merged));
}

function buildDefaultConfig(): AiSystemConfigInternal {
  // Smartly choose the first provider that has an ENV key configured as default primary
  const firstReadyEnv =
    AI_PROVIDER_IDS.find((p) => Boolean(getEnvApiKeyForProvider(p))) ?? "google";

  const providers = {} as Record<AiProviderId, AiProviderSettingInternal>;
  for (const pid of AI_PROVIDER_IDS) {
    const meta = AI_PROVIDER_CATALOG[pid];
    let defaultModel = meta.defaultModel;
    if (pid === "openrouter" && process.env.OPENAI_MODEL && process.env.OPENAI_MODEL.includes("/")) {
      defaultModel = process.env.OPENAI_MODEL;
    } else if (pid === "openai" && process.env.OPENAI_MODEL && !process.env.OPENAI_MODEL.includes("/")) {
      defaultModel = process.env.OPENAI_MODEL;
    }
    providers[pid] = {
      enabled: true,
      modelId: defaultModel,
      baseUrl:
        pid === "llmapi_free"
          ? process.env.LLMAPI_FREE_BASE_URL ||
            process.env.FREE_LLM_BASE_URL ||
            meta.defaultBaseUrl ||
            "https://models.inference.ai.azure.com"
          : pid === "groq"
            ? process.env.GROQ_BASE_URL || meta.defaultBaseUrl || "https://api.groq.com/openai/v1"
            : pid === "cerebras"
              ? process.env.CEREBRAS_BASE_URL || meta.defaultBaseUrl || "https://api.cerebras.ai/v1"
              : pid === "openrouter"
                ? process.env.OPENROUTER_BASE_URL ||
                  (process.env.OPENAI_BASE_URL?.includes("openrouter.ai")
                    ? process.env.OPENAI_BASE_URL
                    : meta.defaultBaseUrl || "https://openrouter.ai/api/v1")
                : pid === "openai" &&
                    process.env.OPENAI_BASE_URL &&
                    !process.env.OPENAI_BASE_URL.includes("openrouter.ai")
                  ? process.env.OPENAI_BASE_URL
                  : meta.defaultBaseUrl || "",
      apiKeyOverride: "",
      timeoutMs: DEFAULT_TIMEOUT_MS,
    };
  }

  return {
    id: null,
    primaryProvider: firstReadyEnv,
    fallbackOrder: normalizeProviderOrder(firstReadyEnv, AI_PROVIDER_IDS),
    providers,
    temperature: 0.7,
    maxTokens: 2048,
    deterministicFallbackEnabled: true,
    updatedByEmail: null,
    updatedAt: null,
    storageSource: "env-default",
  };
}

export async function loadAiSystemConfig(forceRefresh = false): Promise<AiSystemConfigInternal> {
  if (!forceRefresh && cachedConfig && Date.now() < cachedConfig.expiresAt) {
    return cachedConfig.value;
  }

  const defaults = buildDefaultConfig();
  const adminDb = getServiceClient();

  if (!adminDb) {
    cachedConfig = { value: defaults, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS };
    return defaults;
  }

  try {
    const { data, error } = await adminDb
      .from("ai_system_settings")
      .select(
        "id, primary_provider, fallback_order, providers_config, temperature, max_tokens, deterministic_fallback_enabled, updated_by_email, updated_at"
      )
      .eq("config_key", "default")
      .maybeSingle();

    if (error || !data) {
      cachedConfig = { value: defaults, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS };
      return defaults;
    }

    const primaryProvider: AiProviderId = (AI_PROVIDER_IDS as string[]).includes(
      data.primary_provider
    )
      ? (data.primary_provider as AiProviderId)
      : defaults.primaryProvider;

    const rawProviders =
      data.providers_config && typeof data.providers_config === "object"
        ? (data.providers_config as Record<string, Partial<AiProviderSettingInternal>>)
        : {};

    const providers = { ...defaults.providers };
    for (const pid of AI_PROVIDER_IDS) {
      const saved = rawProviders[pid];
      if (!saved) continue;
      providers[pid] = {
        enabled: saved.enabled !== undefined ? Boolean(saved.enabled) : defaults.providers[pid].enabled,
        modelId:
          typeof saved.modelId === "string" && saved.modelId.trim()
            ? saved.modelId.trim()
            : defaults.providers[pid].modelId,
        baseUrl: typeof saved.baseUrl === "string" ? saved.baseUrl.trim() : defaults.providers[pid].baseUrl,
        apiKeyOverride:
          typeof saved.apiKeyOverride === "string" ? saved.apiKeyOverride.trim() : "",
        timeoutMs:
          typeof saved.timeoutMs === "number" && saved.timeoutMs >= 3000 && saved.timeoutMs <= 120000
            ? Math.round(saved.timeoutMs)
            : DEFAULT_TIMEOUT_MS,
      };
    }

    const loaded: AiSystemConfigInternal = {
      id: data.id,
      primaryProvider,
      fallbackOrder: normalizeProviderOrder(primaryProvider, data.fallback_order),
      providers,
      temperature:
        typeof data.temperature === "number" || typeof data.temperature === "string"
          ? Math.max(0, Math.min(2, Number(data.temperature) || 0.7))
          : 0.7,
      maxTokens:
        typeof data.max_tokens === "number"
          ? Math.max(256, Math.min(32768, Math.round(data.max_tokens)))
          : 2048,
      deterministicFallbackEnabled:
        data.deterministic_fallback_enabled !== undefined
          ? Boolean(data.deterministic_fallback_enabled)
          : true,
      updatedByEmail: data.updated_by_email ?? null,
      updatedAt: data.updated_at ?? null,
      storageSource: "supabase",
    };

    cachedConfig = { value: loaded, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS };
    return loaded;
  } catch {
    cachedConfig = { value: defaults, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS };
    return defaults;
  }
}

export function sanitizeAiSystemConfig(config: AiSystemConfigInternal): AiSystemConfigSanitized {
  const providers = {} as Record<AiProviderId, AiProviderSettingSanitized>;
  let readyCount = 0;

  for (const pid of AI_PROVIDER_IDS) {
    const p = config.providers[pid];
    const hasEnvKey = Boolean(getEnvApiKeyForProvider(pid));
    const hasAdminKey = !isPlaceholderKey(p.apiKeyOverride);
    const keySource: "admin" | "env" | "none" = hasAdminKey
      ? "admin"
      : hasEnvKey
        ? "env"
        : "none";
    const ready = p.enabled && keySource !== "none";
    if (ready) readyCount += 1;

    providers[pid] = {
      enabled: p.enabled,
      modelId: p.modelId,
      baseUrl: p.baseUrl,
      timeoutMs: p.timeoutMs,
      hasEnvKey,
      hasAdminKey,
      adminKeyMask: maskSecretKey(p.apiKeyOverride),
      ready,
      keySource,
    };
  }

  return {
    id: config.id,
    primaryProvider: config.primaryProvider,
    fallbackOrder: config.fallbackOrder,
    providers,
    temperature: config.temperature,
    maxTokens: config.maxTokens,
    deterministicFallbackEnabled: config.deterministicFallbackEnabled,
    updatedByEmail: config.updatedByEmail,
    updatedAt: config.updatedAt,
    storageSource: config.storageSource,
    readyCount,
  };
}

export async function getSanitizedAiSystemConfig(
  forceRefresh = false
): Promise<AiSystemConfigSanitized> {
  const cfg = await loadAiSystemConfig(forceRefresh);
  return sanitizeAiSystemConfig(cfg);
}

export interface SaveAiSystemConfigInput {
  primaryProvider: AiProviderId;
  fallbackOrder: AiProviderId[];
  providers: Partial<Record<AiProviderId, AiProviderSettingInput>>;
  temperature: number;
  maxTokens: number;
  deterministicFallbackEnabled: boolean;
}

export async function saveAiSystemConfig(
  input: SaveAiSystemConfigInput,
  updatedByEmail: string
): Promise<AiSystemConfigSanitized> {
  const adminDb = getServiceClient();
  if (!adminDb) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing on server");
  }

  const existing = await loadAiSystemConfig(true);
  const nextProviders = {} as Record<AiProviderId, AiProviderSettingInternal>;

  for (const pid of AI_PROVIDER_IDS) {
    const prev = existing.providers[pid];
    const patch = input.providers[pid];
    let nextKey = prev.apiKeyOverride;
    if (patch?.clearApiKey) {
      nextKey = "";
    } else if (typeof patch?.apiKeyOverride === "string" && patch.apiKeyOverride.trim().length > 0) {
      nextKey = patch.apiKeyOverride.trim();
    }

    nextProviders[pid] = {
      enabled: patch?.enabled !== undefined ? Boolean(patch.enabled) : prev.enabled,
      modelId:
        typeof patch?.modelId === "string" && patch.modelId.trim()
          ? patch.modelId.trim()
          : prev.modelId,
      baseUrl:
        typeof patch?.baseUrl === "string" ? patch.baseUrl.trim() : prev.baseUrl,
      apiKeyOverride: nextKey,
      timeoutMs:
        typeof patch?.timeoutMs === "number" && patch.timeoutMs >= 3000 && patch.timeoutMs <= 120000
          ? Math.round(patch.timeoutMs)
          : prev.timeoutMs,
    };
  }

  const normalizedOrder = normalizeProviderOrder(input.primaryProvider, input.fallbackOrder);
  const rowId = existing.id || generateUlid();
  const updatedAt = new Date().toISOString();

  const { error } = await adminDb.from("ai_system_settings").upsert(
    {
      id: rowId,
      config_key: "default",
      primary_provider: input.primaryProvider,
      fallback_order: normalizedOrder,
      providers_config: nextProviders,
      temperature: Math.max(0, Math.min(2, Number(input.temperature) || 0.7)),
      max_tokens: Math.max(256, Math.min(32768, Math.round(input.maxTokens || 2048))),
      deterministic_fallback_enabled: Boolean(input.deterministicFallbackEnabled),
      updated_by_email: updatedByEmail,
      updated_at: updatedAt,
    },
    { onConflict: "config_key" }
  );

  if (error) {
    throw new Error(`Failed saving AI settings: ${error.message}`);
  }

  invalidateAiConfigCache();
  return getSanitizedAiSystemConfig(true);
}

export function resolveApiKeyForProvider(
  config: AiSystemConfigInternal,
  provider: AiProviderId
): string {
  const override = config.providers[provider]?.apiKeyOverride;
  if (override && !isPlaceholderKey(override)) return override.trim();
  return getEnvApiKeyForProvider(provider);
}

export function buildExecutionChain(
  config: AiSystemConfigInternal,
  options?: {
    requestedModel?: string;
    onlyProvider?: AiProviderId;
  }
): ExecutionCandidate[] {
  const chain: ExecutionCandidate[] = [];
  const seenKeys = new Set<string>();

  const pushCandidate = (provider: AiProviderId, modelIdOverride?: string, requireEnabled = true) => {
    const setting = config.providers[provider];
    if (!setting) return;
    if (requireEnabled && !setting.enabled) return;
    const apiKey = resolveApiKeyForProvider(config, provider);
    if (!apiKey) return;
    const modelId = (modelIdOverride || setting.modelId || AI_PROVIDER_CATALOG[provider].defaultModel).trim();
    const dedupeKey = `${provider}::${modelId}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    chain.push({
      provider,
      modelId,
      apiKey,
      baseUrl: setting.baseUrl || AI_PROVIDER_CATALOG[provider].defaultBaseUrl || "",
      timeoutMs: setting.timeoutMs || DEFAULT_TIMEOUT_MS,
    });
  };

  // Single-provider direct test mode
  if (options?.onlyProvider) {
    pushCandidate(options.onlyProvider, options.requestedModel, false);
    return chain;
  }

  // Optional user-selected model override (e.g. from /chat/[slug] model selector)
  if (options?.requestedModel && options.requestedModel.trim()) {
    const reqModel = options.requestedModel.trim();
    const inferred = inferProviderFromModelId(reqModel);
    if (inferred) {
      pushCandidate(inferred, reqModel, true);
      // If a user selected a slash model like "google/gemini-2.5-flash" and OpenRouter isn't configured,
      // also try the native provider directly by stripping the prefix!
      if (inferred === "openrouter" && reqModel.includes("/")) {
        const [prefix, bareModel] = reqModel.split("/", 2);
        const mappedNative: Record<string, AiProviderId> = {
          google: "google",
          openai: "openai",
          anthropic: "anthropic",
          deepseek: "deepseek",
        };
        if (mappedNative[prefix] && bareModel) {
          pushCandidate(mappedNative[prefix], bareModel, true);
        }
      }
    }
  }

  // Primary provider + ordered automatic fallback chain
  const ordered = normalizeProviderOrder(config.primaryProvider, config.fallbackOrder);
  for (const pid of ordered) {
    pushCandidate(pid, undefined, true);
  }

  return chain;
}

export function createLanguageModel(candidate: ExecutionCandidate): LanguageModel {
  const fetchOpt = sharedProxyFetch ? { fetch: sharedProxyFetch } : {};
  const baseUrlOpt = candidate.baseUrl ? { baseURL: candidate.baseUrl } : {};

  switch (candidate.provider) {
    case "google": {
      const google = createGoogleGenerativeAI({
        apiKey: candidate.apiKey,
        ...baseUrlOpt,
        ...fetchOpt,
      });
      return google(candidate.modelId);
    }
    case "openai": {
      const openai = createOpenAI({
        apiKey: candidate.apiKey,
        ...baseUrlOpt,
        ...fetchOpt,
      });
      // Use .chat() for broad compatibility across OpenAI models & custom compatible gateways
      return openai.chat(candidate.modelId);
    }
    case "anthropic": {
      const anthropic = createAnthropic({
        apiKey: candidate.apiKey,
        ...baseUrlOpt,
        ...fetchOpt,
      });
      return anthropic(candidate.modelId);
    }
    case "deepseek": {
      const deepseek = createDeepSeek({
        apiKey: candidate.apiKey,
        ...baseUrlOpt,
        ...fetchOpt,
      });
      return deepseek(candidate.modelId);
    }
    case "llmapi_free": {
      const client = createOpenAI({
        apiKey: candidate.apiKey,
        baseURL: candidate.baseUrl || "https://models.inference.ai.azure.com",
        ...fetchOpt,
      });
      return client.chat(candidate.modelId);
    }
    case "groq": {
      const client = createOpenAI({
        apiKey: candidate.apiKey,
        baseURL: candidate.baseUrl || "https://api.groq.com/openai/v1",
        ...fetchOpt,
      });
      return client.chat(candidate.modelId);
    }
    case "cerebras": {
      const client = createOpenAI({
        apiKey: candidate.apiKey,
        baseURL: candidate.baseUrl || "https://api.cerebras.ai/v1",
        ...fetchOpt,
      });
      return client.chat(candidate.modelId);
    }
    case "openrouter": {
      const openrouter = createOpenAI({
        apiKey: candidate.apiKey,
        baseURL: candidate.baseUrl || "https://openrouter.ai/api/v1",
        ...fetchOpt,
      });
      return openrouter.chat(candidate.modelId);
    }
  }
}

function summarizeError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message || err.name;
    return msg.length > 220 ? `${msg.slice(0, 220)}…` : msg;
  }
  return String(err).slice(0, 220);
}

type GenerateTextArgs = Omit<Parameters<typeof generateText>[0], "model">;

/**
 * Execute `generateText()` (including multi-step tool calling) across the configured
 * primary provider and automatic ordered fallback chain.
 */
export async function generateTextWithFallback<TResult = Awaited<ReturnType<typeof generateText>>>(
  params: GenerateTextArgs & {
    requestedModel?: string;
    onlyProvider?: AiProviderId;
    configOverride?: AiSystemConfigInternal;
    /** Optional test injection hook for deterministic failover verification */
    executeOverride?: (candidate: ExecutionCandidate, model: LanguageModel) => Promise<TResult>;
  }
): Promise<{
  result: TResult;
  providerUsed: AiProviderId;
  modelUsed: string;
  attempts: AiFallbackAttempt[];
}> {
  const {
    requestedModel,
    onlyProvider,
    configOverride,
    executeOverride,
    temperature,
    maxOutputTokens,
    ...rest
  } = params;

  const config = configOverride ?? (await loadAiSystemConfig());
  const chain = buildExecutionChain(config, { requestedModel, onlyProvider });

  if (chain.length === 0) {
    throw new AllAiProvidersFailedError(
      "No AI providers are configured with an active API key.",
      []
    );
  }

  const attempts: AiFallbackAttempt[] = [];

  for (const candidate of chain) {
    const startedAt = Date.now();
    try {
      const model = createLanguageModel(candidate);
      const result = executeOverride
        ? await executeOverride(candidate, model)
        : ((await generateText({
            ...rest,
            model,
            temperature: temperature ?? config.temperature,
            maxOutputTokens: maxOutputTokens ?? config.maxTokens,
            abortSignal: AbortSignal.timeout(candidate.timeoutMs),
          } as Parameters<typeof generateText>[0])) as TResult);

      const latencyMs = Date.now() - startedAt;
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: true,
        latencyMs,
      });

      return {
        result,
        providerUsed: candidate.provider,
        modelUsed: candidate.modelId,
        attempts,
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const errMsg = summarizeError(err);
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: false,
        latencyMs,
        error: errMsg,
      });
      console.warn(
        `[AI Router] Provider "${candidate.provider}" (${candidate.modelId}) failed in ${latencyMs}ms — failing over:`,
        errMsg
      );
    }
  }

  throw new AllAiProvidersFailedError(
    `All ${attempts.length} configured AI provider(s) failed.`,
    attempts
  );
}

/**
 * Execute streaming `streamText()` with true pre-commit first-chunk failover!
 * Peeks the stream until the first real content/finish chunk arrives; if the primary
 * provider returns an auth/quota/model/5xx error, transparently fails over to the next
 * provider in the Admin fallback chain before committing HTTP headers.
 */
export async function streamTextWithFallback(params: {
  system: string;
  messages: ModelMessage[];
  requestedModel?: string;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<{
  response: Response;
  providerUsed: AiProviderId;
  modelUsed: string;
  attempts: AiFallbackAttempt[];
}> {
  const config = await loadAiSystemConfig();
  const chain = buildExecutionChain(config, { requestedModel: params.requestedModel });

  if (chain.length === 0) {
    throw new AllAiProvidersFailedError(
      "No AI providers are configured with an active API key. Please add a Gemini, OpenAI, Claude, or DeepSeek API key in /admin.",
      []
    );
  }

  const attempts: AiFallbackAttempt[] = [];

  for (const candidate of chain) {
    const startedAt = Date.now();
    try {
      const model = createLanguageModel(candidate);
      const streamResult = streamText({
        model,
        system: params.system,
        messages: params.messages,
        temperature: params.temperature ?? config.temperature,
        maxOutputTokens: params.maxOutputTokens ?? config.maxTokens,
        abortSignal: AbortSignal.timeout(candidate.timeoutMs),
      });

      const uiStream = streamResult.toUIMessageStream();
      const reader = uiStream.getReader();

      const buffered: UIMessageChunk[] = [];
      let streamFailure: string | null = null;

      while (true) {
        const next = await reader.read();
        if (next.done) break;
        const chunk = next.value;
        if (chunk.type === "error") {
          streamFailure = chunk.errorText || "Upstream provider returned a stream error";
          break;
        }
        buffered.push(chunk);
        if (
          chunk.type === "text-delta" ||
          chunk.type === "reasoning-delta" ||
          chunk.type === "finish"
        ) {
          break;
        }
      }

      if (streamFailure) {
        await reader.cancel().catch(() => {});
        throw new Error(streamFailure);
      }

      const latencyMs = Date.now() - startedAt;
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: true,
        latencyMs,
      });

      const combinedStream = new ReadableStream<UIMessageChunk>({
        start(controller) {
          for (const chunk of buffered) {
            controller.enqueue(chunk);
          }
        },
        async pull(controller) {
          try {
            const next = await reader.read();
            if (next.done) {
              controller.close();
            } else {
              controller.enqueue(next.value);
            }
          } catch (pullErr) {
            controller.error(pullErr);
          }
        },
        cancel(reason) {
          return reader.cancel(reason);
        },
      });

      const response = createUIMessageStreamResponse({
        stream: combinedStream,
        headers: {
          "X-AI-Provider": candidate.provider,
          "X-AI-Model": candidate.modelId,
          "X-AI-Fallback-Attempts": String(attempts.length),
        },
      });

      return {
        response,
        providerUsed: candidate.provider,
        modelUsed: candidate.modelId,
        attempts,
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const errMsg = summarizeError(err);
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: false,
        latencyMs,
        error: errMsg,
      });
      console.warn(
        `[AI Stream Router] Provider "${candidate.provider}" (${candidate.modelId}) failed in ${latencyMs}ms — failing over:`,
        errMsg
      );
    }
  }

  throw new AllAiProvidersFailedError(
    `All ${attempts.length} configured AI streaming provider(s) failed.`,
    attempts
  );
}

/**
 * Live Admin diagnostic probe for a single provider or the entire ordered fallback chain.
 */
export async function testAiConnectivity(options?: {
  providerId?: AiProviderId;
}): Promise<{
  ok: boolean;
  providerUsed: AiProviderId | null;
  modelUsed: string | null;
  replyPreview: string | null;
  attempts: AiFallbackAttempt[];
  error?: string;
}> {
  const config = await loadAiSystemConfig(true);
  const chain = buildExecutionChain(config, {
    onlyProvider: options?.providerId,
  });

  if (chain.length === 0) {
    return {
      ok: false,
      providerUsed: null,
      modelUsed: null,
      replyPreview: null,
      attempts: [],
      error: options?.providerId
        ? `Provider "${options.providerId}" has no active API key configured (neither Admin key nor ENV).`
        : "No AI providers currently have an active API key configured.",
    };
  }

  const attempts: AiFallbackAttempt[] = [];
  for (const candidate of chain) {
    const startedAt = Date.now();
    try {
      const model = createLanguageModel(candidate);
      const res = await generateText({
        model,
        prompt: "Reply with exactly two characters: OK",
        maxOutputTokens: 24,
        temperature: 0,
        abortSignal: AbortSignal.timeout(Math.min(candidate.timeoutMs, 15_000)),
      });
      const latencyMs = Date.now() - startedAt;
      const replyPreview = (res.text || "").trim().slice(0, 80);
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: true,
        latencyMs,
        replyPreview,
      });
      return {
        ok: true,
        providerUsed: candidate.provider,
        modelUsed: candidate.modelId,
        replyPreview,
        attempts,
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      attempts.push({
        provider: candidate.provider,
        modelId: candidate.modelId,
        ok: false,
        latencyMs,
        error: summarizeError(err),
      });
    }
  }

  return {
    ok: false,
    providerUsed: null,
    modelUsed: null,
    replyPreview: null,
    attempts,
    error: `All ${attempts.length} tested provider(s) failed.`,
  };
}
