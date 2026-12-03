"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowDown,
  ArrowUp,
  Bot,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { animateSurfaceEntrance } from "@/lib/motion";
import {
  AI_PROVIDER_CATALOG,
  AI_PROVIDER_IDS,
  FREE_TIER_CHAIN_ORDER,
  type AiFallbackAttempt,
  type AiProviderId,
  type AiSystemConfigSanitized,
} from "@/lib/ai-models-catalog";

interface ProviderDraft {
  enabled: boolean;
  modelId: string;
  baseUrl: string;
  timeoutMs: number;
  apiKeyDraft: string;
  clearApiKey: boolean;
}

interface ConnectivityTestResult {
  ok: boolean;
  providerUsed: AiProviderId | null;
  modelUsed: string | null;
  replyPreview: string | null;
  attempts: AiFallbackAttempt[];
  error?: string;
}

interface AiModelsControlPanelProps {
  onConfigUpdated?: () => void;
}

export function AiModelsControlPanel({ onConfigUpdated }: AiModelsControlPanelProps) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const isId = locale === "id";
  const uid = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const testResultRef = useRef<HTMLDivElement>(null);

  const [config, setConfig] = useState<AiSystemConfigSanitized | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingTarget, setTestingTarget] = useState<AiProviderId | "chain" | null>(null);

  const [primaryProvider, setPrimaryProvider] = useState<AiProviderId>("google");
  const [fallbackOrder, setFallbackOrder] = useState<AiProviderId[]>([...AI_PROVIDER_IDS]);
  const [drafts, setDrafts] = useState<Record<AiProviderId, ProviderDraft>>(() => {
    const init = {} as Record<AiProviderId, ProviderDraft>;
    for (const pid of AI_PROVIDER_IDS) {
      const meta = AI_PROVIDER_CATALOG[pid];
      init[pid] = {
        enabled: true,
        modelId: meta.defaultModel,
        baseUrl: meta.defaultBaseUrl || "",
        timeoutMs: 22000,
        apiKeyDraft: "",
        clearApiKey: false,
      };
    }
    return init;
  });

  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [deterministicFallback, setDeterministicFallback] = useState(true);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});

  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [testResult, setTestResult] = useState<ConnectivityTestResult | null>(null);
  const [providerTestResults, setProviderTestResults] = useState<
    Partial<Record<AiProviderId, ConnectivityTestResult>>
  >({});

  const hydrateFromConfig = useCallback((cfg: AiSystemConfigSanitized) => {
    setConfig(cfg);
    setPrimaryProvider(cfg.primaryProvider);
    setFallbackOrder(cfg.fallbackOrder);
    setTemperature(cfg.temperature);
    setMaxTokens(cfg.maxTokens);
    setDeterministicFallback(cfg.deterministicFallbackEnabled);

    const nextDrafts = {} as Record<AiProviderId, ProviderDraft>;
    for (const pid of AI_PROVIDER_IDS) {
      const p = cfg.providers[pid];
      nextDrafts[pid] = {
        enabled: p.enabled,
        modelId: p.modelId,
        baseUrl: p.baseUrl,
        timeoutMs: p.timeoutMs,
        apiKeyDraft: "",
        clearApiKey: false,
      };
    }
    setDrafts(nextDrafts);
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const res = await fetch("/api/admin/ai-settings");
      const json = (await res.json()) as {
        ok?: boolean;
        config?: AiSystemConfigSanitized;
        error?: string;
      };
      if (!res.ok || !json.config) {
        setErrorMessage(json.error || `HTTP ${res.status}`);
        return;
      }
      hydrateFromConfig(json.config);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed loading AI settings");
    } finally {
      setLoading(false);
    }
  }, [hydrateFromConfig]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!loading) {
      animateSurfaceEntrance(panelRef.current);
    }
  }, [loading]);

  useEffect(() => {
    if (testResult) {
      animateSurfaceEntrance(testResultRef.current);
    }
  }, [testResult]);

  const updateProviderDraft = (pid: AiProviderId, patch: Partial<ProviderDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [pid]: { ...prev[pid], ...patch },
    }));
  };

  const handleSetPrimary = (pid: AiProviderId) => {
    setPrimaryProvider(pid);
    setFallbackOrder((prev) => [pid, ...prev.filter((item) => item !== pid)]);
    updateProviderDraft(pid, { enabled: true });
  };

  const moveInOrder = (pid: AiProviderId, delta: -1 | 1) => {
    setFallbackOrder((prev) => {
      const idx = prev.indexOf(pid);
      if (idx < 0) return prev;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
      if (targetIdx === 0 || idx === 0) {
        setPrimaryProvider(copy[0]);
      }
      return copy;
    });
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      const providersPayload: Record<
        AiProviderId,
        {
          enabled: boolean;
          modelId: string;
          baseUrl: string;
          timeoutMs: number;
          apiKeyOverride?: string;
          clearApiKey?: boolean;
        }
      > = {} as Record<
        AiProviderId,
        {
          enabled: boolean;
          modelId: string;
          baseUrl: string;
          timeoutMs: number;
          apiKeyOverride?: string;
          clearApiKey?: boolean;
        }
      >;

      for (const pid of AI_PROVIDER_IDS) {
        const d = drafts[pid];
        providersPayload[pid] = {
          enabled: d.enabled,
          modelId: d.modelId.trim() || AI_PROVIDER_CATALOG[pid].defaultModel,
          baseUrl: d.baseUrl.trim(),
          timeoutMs: Math.max(3000, Math.min(120000, Number(d.timeoutMs) || 22000)),
          ...(d.apiKeyDraft.trim() ? { apiKeyOverride: d.apiKeyDraft.trim() } : {}),
          ...(d.clearApiKey ? { clearApiKey: true } : {}),
        };
      }

      const res = await fetch("/api/admin/ai-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryProvider,
          fallbackOrder,
          providers: providersPayload,
          temperature: Math.max(0, Math.min(2, Number(temperature) || 0.7)),
          maxTokens: Math.max(256, Math.min(32768, Math.round(Number(maxTokens) || 2048))),
          deterministicFallbackEnabled: deterministicFallback,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        config?: AiSystemConfigSanitized;
        error?: string;
      };
      if (!res.ok || !json.config) {
        setErrorMessage(json.error || `Save HTTP ${res.status}`);
        return;
      }
      hydrateFromConfig(json.config);
      setStatusMessage(
        t("aiSavedSuccess", {
          provider: AI_PROVIDER_CATALOG[json.config.primaryProvider].name,
          model: json.config.providers[json.config.primaryProvider].modelId,
        })
      );
      onConfigUpdated?.();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed saving AI configuration");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (target: AiProviderId | "chain") => {
    if (testingTarget) return;
    setTestingTarget(target);
    setErrorMessage("");
    try {
      const res = await fetch("/api/admin/ai-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          target === "chain"
            ? { action: "test_chain" }
            : { action: "test_provider", providerId: target }
        ),
      });
      const json = (await res.json()) as ConnectivityTestResult;
      if (target === "chain") {
        setTestResult(json);
      } else {
        setProviderTestResults((prev) => ({ ...prev, [target]: json }));
      }
    } catch (err) {
      const fallbackRes: ConnectivityTestResult = {
        ok: false,
        providerUsed: null,
        modelUsed: null,
        replyPreview: null,
        attempts: [],
        error: err instanceof Error ? err.message : "Test request failed",
      };
      if (target === "chain") setTestResult(fallbackRes);
      else setProviderTestResults((prev) => ({ ...prev, [target]: fallbackRes }));
    } finally {
      setTestingTarget(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-10 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>{t("aiLoading")}</span>
      </div>
    );
  }

  return (
    <div ref={panelRef} className="space-y-5">
      {/* Live Feedback Region (WCAG aria-live) */}
      <div role="status" aria-live="polite" className="space-y-2">
        {errorMessage && (
          <div className="flex items-center gap-2 rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
        {statusMessage && (
          <div className="flex items-center justify-between rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-4 py-2.5 text-xs text-[var(--phase-2-accent)]">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {statusMessage}
            </span>
            <button
              type="button"
              onClick={() => setStatusMessage("")}
              className="cursor-pointer font-semibold underline"
            >
              OK
            </button>
          </div>
        )}
      </div>

      {/* SECTION 1: AI Control Center Header + Primary Actions */}
      <section className="rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] p-5">
        <div className="mb-4 rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/55 px-3.5 py-2.5 text-xs text-foreground">
          <strong className="text-[var(--phase-2-accent)]">Cukup isi 1 provider saja!</strong>{" "}
          Anda <strong>tidak perlu</strong> mengisi ke-7 API key lainnya. Jika Free LLMAPI Anda sudah aktif & lolos tes, sistem sudah 100% jalan — 7 baris lain bersifat opsional dan otomatis dilewati selama API key-nya kosong (hanya digunakan jika nanti Anda ingin menambah cadangan fallback).
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
              <Cpu className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-foreground">{t("aiCenterTitle")}</h2>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                {t("aiCenterDesc")}
              </p>
              {config && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-[6px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono font-semibold text-[var(--phase-0-accent)]">
                    {t("aiPrimaryBadge")}: {AI_PROVIDER_CATALOG[primaryProvider].shortName} ·{" "}
                    {drafts[primaryProvider].modelId}
                  </span>
                  <span className="rounded-[6px] border border-border bg-secondary px-2 py-0.5 font-mono text-foreground tabular-nums">
                    {t("aiReadyProviders", { count: config.readyCount, total: AI_PROVIDER_IDS.length })}
                  </span>
                  <span className="rounded-[6px] border border-border bg-secondary px-2 py-0.5 font-mono text-muted-foreground">
                    {config.storageSource === "supabase" ? "Supabase ULID Synced" : "ENV Defaults"}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPrimaryProvider("google");
                setFallbackOrder([...FREE_TIER_CHAIN_ORDER]);
                setDrafts((prev) => ({
                  ...prev,
                  google: { ...prev.google, enabled: true, modelId: "gemini-2.5-flash" },
                  llmapi_free: { ...prev.llmapi_free, enabled: true, modelId: "auto" },
                  groq: { ...prev.groq, enabled: true, modelId: "llama-3.3-70b-versatile" },
                  cerebras: { ...prev.cerebras, enabled: true, modelId: "llama-3.3-70b" },
                  openrouter: { ...prev.openrouter, enabled: true, modelId: "google/gemini-2.5-flash:free" },
                }));
                setStatusMessage(t("aiFreePresetApplied"));
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3 py-2 text-xs font-semibold text-[var(--phase-2-accent)] transition-opacity hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t("aiFreePresetBtn")}
            </button>
            <ActionButton
              type="button"
              loading={testingTarget === "chain"}
              disabled={testingTarget !== null}
              onClick={() => handleTest("chain")}
              icon={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-3.5 py-2 text-xs font-semibold text-[var(--phase-1-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {t("aiTestChainBtn")}
            </ActionButton>
            <ActionButton
              type="button"
              loading={saving}
              onClick={() => handleSave()}
              icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {t("aiSaveConfigBtn")}
            </ActionButton>
            <ActionButton
              type="button"
              loading={loading}
              onClick={() => loadConfig()}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              aria-label={t("refresh")}
              className="inline-flex items-center gap-1 rounded-[8px] border border-border bg-secondary px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <span className="sr-only">{t("refresh")}</span>
            </ActionButton>
          </div>
        </div>

        {/* Live Fallback Chain Diagnostic Result */}
        {testResult && (
          <div
            ref={testResultRef}
            className={`mt-4 rounded-[10px] border p-3.5 text-xs ${
              testResult.ok
                ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]"
                : "border-destructive/40 bg-destructive/10"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span
                className={`inline-flex items-center gap-1.5 ${
                  testResult.ok ? "text-[var(--phase-2-accent)]" : "text-destructive"
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                {testResult.ok && testResult.providerUsed
                  ? t("aiTestSuccess", {
                      provider: AI_PROVIDER_CATALOG[testResult.providerUsed].name,
                      model: testResult.modelUsed || "",
                    })
                  : testResult.error || t("aiTestFailed")}
              </span>
              {testResult.replyPreview && (
                <span className="rounded bg-background/90 px-2 py-0.5 font-mono text-[11px] text-foreground">
                  Reply: &ldquo;{testResult.replyPreview}&rdquo;
                </span>
              )}
            </div>

            {testResult.attempts.length > 0 && (
              <ol className="mt-2.5 space-y-1.5">
                {testResult.attempts.map((hop, idx) => (
                  <li
                    key={`${hop.provider}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-border/70 bg-background/90 px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span className="flex items-center gap-2 text-foreground">
                      <span className="font-bold text-muted-foreground">#{idx + 1}</span>
                      <span>{AI_PROVIDER_CATALOG[hop.provider].name}</span>
                      <span className="text-muted-foreground">({hop.modelId})</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums text-muted-foreground">{hop.latencyMs}ms</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          hop.ok
                            ? "bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                            : "bg-destructive/15 text-destructive"
                        }`}
                      >
                        {hop.ok ? "OK" : "FAILOVER"}
                      </span>
                    </span>
                    {hop.error && (
                      <p className="w-full text-[10px] text-destructive">{hop.error}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>

      <form onSubmit={handleSave} className="space-y-5">
        {/* SECTION 2: Ordered Automatic Fallback Pipeline */}
        <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">{t("aiFallbackChainTitle")}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("aiFallbackChainDesc")}</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] text-foreground">
              <Sparkles className="h-3 w-3 text-[var(--phase-0-accent)]" aria-hidden="true" />
              Auto-Failover (429 / 5xx / Timeout / Auth)
            </span>
          </div>

          <ol className="mt-4 space-y-2">
            {fallbackOrder.map((pid, idx) => {
              const meta = AI_PROVIDER_CATALOG[pid];
              const draft = drafts[pid];
              const serverState = config?.providers[pid];
              const isPrimary = pid === primaryProvider;
              const hasKey =
                (draft.apiKeyDraft.trim().length >= 10 && !draft.clearApiKey) ||
                (!draft.clearApiKey && Boolean(serverState?.hasAdminKey)) ||
                Boolean(serverState?.hasEnvKey);

              return (
                <li
                  key={pid}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 transition-colors"
                  style={{
                    borderColor: isPrimary ? meta.borderVar : "var(--border)",
                    backgroundColor: isPrimary ? meta.tintVar : "var(--background)",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold"
                      style={{
                        backgroundColor: isPrimary ? meta.accentVar : "var(--secondary)",
                        color: isPrimary ? "var(--phase-on-accent)" : "var(--foreground)",
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-foreground">{meta.name}</span>
                        <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                          {draft.modelId}
                        </span>
                        {isPrimary ? (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: meta.accentVar,
                              color: "var(--phase-on-accent)",
                            }}
                          >
                            {t("aiPrimaryBadge")}
                          </span>
                        ) : (
                          <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {t("aiFallbackStep", { step: idx })}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={
                            !draft.enabled
                              ? "text-muted-foreground"
                              : hasKey
                                ? "font-medium text-[var(--phase-2-accent)]"
                                : "font-medium text-[var(--phase-3-accent)]"
                          }
                        >
                          {!draft.enabled
                            ? t("aiStatusDisabled")
                            : hasKey
                              ? serverState?.hasAdminKey && !draft.clearApiKey
                                ? t("aiStatusAdminKey")
                                : draft.apiKeyDraft.trim().length >= 10
                                  ? t("aiStatusUnsavedKey")
                                  : t("aiStatusEnvKey")
                              : t("aiStatusNoKey")}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isPrimary && (
                      <button
                        type="button"
                        onClick={() => handleSetPrimary(pid)}
                        className="cursor-pointer rounded-[6px] border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-accent"
                      >
                        {t("aiMakePrimaryBtn")}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveInOrder(pid, -1)}
                      aria-label={`Move ${meta.name} up`}
                      className="cursor-pointer rounded-[6px] border border-border bg-background p-1 text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === fallbackOrder.length - 1}
                      onClick={() => moveInOrder(pid, 1)}
                      aria-label={`Move ${meta.name} down`}
                      className="cursor-pointer rounded-[6px] border border-border bg-background p-1 text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={(e) => updateProviderDraft(pid, { enabled: e.target.checked })}
                        className="h-4 w-4 accent-[var(--phase-0-accent)]"
                      />
                      <span>{draft.enabled ? "ON" : "OFF"}</span>
                    </label>
                  </div>
                </li>
              );
            })}

            {/* Final Safety Net: Deterministic Offline Mentor */}
            <li className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-dashed border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3.5 py-2.5">
              <div className="flex items-center gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--phase-2-accent)] font-mono text-[11px] font-bold text-[var(--phase-on-accent)]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div>
                  <div className="text-xs font-bold text-foreground">{t("aiOfflineSafetyTitle")}</div>
                  <p className="text-[11px] text-muted-foreground">{t("aiOfflineSafetyDesc")}</p>
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={deterministicFallback}
                  onChange={(e) => setDeterministicFallback(e.target.checked)}
                  className="h-4 w-4 accent-[var(--phase-2-accent)]"
                />
                <span>{deterministicFallback ? "ON" : "OFF"}</span>
              </label>
            </li>
          </ol>
        </section>

        {/* SECTION 3: Provider Model & API Key Configuration Cards */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {AI_PROVIDER_IDS.map((pid) => {
            const meta = AI_PROVIDER_CATALOG[pid];
            const draft = drafts[pid];
            const serverState = config?.providers[pid];
            const pTest = providerTestResults[pid];
            const isPrimary = pid === primaryProvider;
            const showKey = Boolean(revealedKeys[pid]);
            const presetIds = new Set(meta.models.map((m) => m.id));
            const isPresetSelected = presetIds.has(draft.modelId);

            return (
              <div
                key={pid}
                className="flex overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]"
              >
                <div className="w-[4px] shrink-0" style={{ backgroundColor: meta.accentVar }} />
                <div className="flex-1 space-y-3.5 p-4">
                  {/* Card Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Bot className="h-4 w-4 shrink-0" style={{ color: meta.accentVar }} aria-hidden="true" />
                        <h3 className="text-sm font-bold text-foreground">{meta.name}</h3>
                        {meta.freeTierAvailable && (
                          <span className="rounded border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--phase-2-accent)]">
                            FREE TIER
                          </span>
                        )}
                        {isPrimary && (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: meta.tintVar,
                              color: meta.accentVar,
                              border: `1px solid ${meta.borderVar}`,
                            }}
                          >
                            {t("aiPrimaryBadge")}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                        ENV: {meta.envKeys.join(" / ")}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <a
                        href={meta.docsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-secondary px-2 py-1 text-[10px] font-medium text-foreground transition-colors hover:bg-accent"
                      >
                        API Key <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                      </a>
                      <ActionButton
                        type="button"
                        loading={testingTarget === pid}
                        disabled={testingTarget !== null}
                        onClick={() => handleTest(pid)}
                        icon={<Play className="h-3 w-3" aria-hidden="true" />}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                      >
                        {t("aiTestSingleBtn")}
                      </ActionButton>
                    </div>
                  </div>

                  {/* Preset Model Selector */}
                  <div className="space-y-1">
                    <label
                      htmlFor={`${uid}-${pid}-preset`}
                      className="block text-[11px] font-semibold text-foreground"
                    >
                      {t("aiModelPresetLabel")}
                    </label>
                    <select
                      id={`${uid}-${pid}-preset`}
                      name={`${pid}_preset`}
                      value={isPresetSelected ? draft.modelId : "__custom__"}
                      onChange={(e) => {
                        if (e.target.value !== "__custom__") {
                          updateProviderDraft(pid, { modelId: e.target.value });
                        }
                      }}
                      className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                    >
                      {meta.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} [{m.badge}] — {isId ? m.descriptionId : m.descriptionEn}
                        </option>
                      ))}
                      {!isPresetSelected && (
                        <option value="__custom__">Custom: {draft.modelId}</option>
                      )}
                    </select>
                  </div>

                  {/* Direct / Custom Model ID + Timeout */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`${uid}-${pid}-model-id`}
                        className="mb-1 block text-[11px] font-medium text-muted-foreground"
                      >
                        {t("aiCustomModelLabel")}
                      </label>
                      <input
                        id={`${uid}-${pid}-model-id`}
                        name={`${pid}_model_id`}
                        type="text"
                        value={draft.modelId}
                        onChange={(e) => updateProviderDraft(pid, { modelId: e.target.value })}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        className="w-full rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${uid}-${pid}-timeout`}
                        className="mb-1 block text-[11px] font-medium text-muted-foreground"
                      >
                        Timeout (ms)
                      </label>
                      <input
                        id={`${uid}-${pid}-timeout`}
                        name={`${pid}_timeout`}
                        type="number"
                        min={3000}
                        max={120000}
                        step={1000}
                        value={draft.timeoutMs}
                        onChange={(e) =>
                          updateProviderDraft(pid, { timeoutMs: Number(e.target.value) || 22000 })
                        }
                        className="w-full rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs tabular-nums text-foreground"
                      />
                    </div>
                  </div>

                  {/* Secure API Key Override Input */}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <label
                        htmlFor={`${uid}-${pid}-apikey`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        {t("aiApiKeyOverrideLabel")}
                      </label>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {draft.clearApiKey
                          ? t("aiKeyWillClear")
                          : serverState?.adminKeyMask
                            ? `DB: ${serverState.adminKeyMask}`
                            : serverState?.hasEnvKey
                              ? t("aiEnvKeyDetected")
                              : t("aiNoKeyYet")}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        id={`${uid}-${pid}-apikey`}
                        name={`${pid}_apikey`}
                        type={showKey ? "text" : "password"}
                        value={draft.apiKeyDraft}
                        onChange={(e) =>
                          updateProviderDraft(pid, {
                            apiKeyDraft: e.target.value,
                            clearApiKey: false,
                          })
                        }
                        autoComplete="new-password"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder={
                          serverState?.adminKeyMask
                            ? t("aiKeepExistingKeyPlaceholder")
                            : t("aiPasteKeyPlaceholder", { provider: meta.shortName })
                        }
                        className="min-w-0 flex-1 rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                      />
                      <button
                        type="button"
                        aria-pressed={showKey}
                        aria-label={showKey ? "Hide API key" : "Show API key"}
                        onClick={() =>
                          setRevealedKeys((prev) => ({ ...prev, [pid]: !prev[pid] }))
                        }
                        className="cursor-pointer rounded-[7px] border border-border bg-secondary p-1.5 text-foreground transition-colors hover:bg-accent"
                      >
                        {showKey ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      {serverState?.hasAdminKey && !draft.clearApiKey && (
                        <button
                          type="button"
                          onClick={() =>
                            updateProviderDraft(pid, { apiKeyDraft: "", clearApiKey: true })
                          }
                          aria-label={`Clear saved ${meta.name} key`}
                          className="cursor-pointer rounded-[7px] border border-destructive/35 bg-destructive/10 p-1.5 text-destructive transition-colors hover:bg-destructive/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Optional Custom Base URL (shown for OpenRouter or advanced override) */}
                  <div>
                    <label
                      htmlFor={`${uid}-${pid}-baseurl`}
                      className="mb-1 block text-[11px] font-medium text-muted-foreground"
                    >
                      {t("aiBaseUrlLabel")}
                    </label>
                    <input
                      id={`${uid}-${pid}-baseurl`}
                      name={`${pid}_baseurl`}
                      type="url"
                      value={draft.baseUrl}
                      onChange={(e) => updateProviderDraft(pid, { baseUrl: e.target.value })}
                      placeholder={meta.defaultBaseUrl || "Default official endpoint"}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="w-full rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-[11px] text-foreground"
                    />
                  </div>

                  {/* Single-Provider Diagnostic Pill */}
                  {pTest && (
                    <div
                      className={`rounded-[8px] border px-2.5 py-2 text-[11px] ${
                        pTest.ok
                          ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                          : "border-destructive/40 bg-destructive/10 text-destructive"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          {pTest.ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          {pTest.ok ? "Connected" : "Failed"}
                        </span>
                        {pTest.attempts[0] && (
                          <span className="font-mono tabular-nums">
                            {pTest.attempts[0].latencyMs}ms
                          </span>
                        )}
                      </div>
                      {(pTest.error || pTest.attempts[0]?.error || pTest.replyPreview) && (
                        <p className="mt-1 font-mono text-[10px]">
                          {pTest.ok
                            ? `Reply: "${pTest.replyPreview}"`
                            : pTest.attempts[0]?.error || pTest.error}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* SECTION 4: Global Generation Controls & Bottom Save */}
        <section className="flex flex-wrap items-end justify-between gap-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label
                htmlFor={`${uid}-temp`}
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                {t("aiTemperatureLabel")} ({temperature.toFixed(2)})
              </label>
              <input
                id={`${uid}-temp`}
                name="temperature"
                type="number"
                min={0}
                max={2}
                step={0.05}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value) || 0)}
                className="w-28 rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor={`${uid}-max-tokens`}
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                {t("aiMaxTokensLabel")}
              </label>
              <input
                id={`${uid}-max-tokens`}
                name="maxTokens"
                type="number"
                min={256}
                max={32768}
                step={256}
                value={maxTokens}
                onChange={(e) => setMaxTokens(Number(e.target.value) || 2048)}
                className="w-36 rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </div>
          </div>

          <ActionButton
            type="submit"
            loading={saving}
            icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t("aiSaveConfigBtn")}
          </ActionButton>
        </section>
      </form>
    </div>
  );
}
