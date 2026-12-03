"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { animateSurfaceEntrance } from "@/lib/motion";
import type { GeoFaqItem, SeoGeoSettings } from "@/lib/seo-geo-store";

const AI_CRAWLERS = [
  { id: "GPTBot", label: "OpenAI GPTBot" },
  { id: "OAI-SearchBot", label: "OpenAI SearchBot (ChatGPT Search)" },
  { id: "ClaudeBot", label: "Anthropic ClaudeBot" },
  { id: "PerplexityBot", label: "PerplexityBot" },
  { id: "Google-Extended", label: "Google-Extended (Gemini / AI Overviews)" },
  { id: "Applebot-Extended", label: "Applebot-Extended" },
  { id: "CCBot", label: "Common Crawl (CCBot)" },
  { id: "Bytespider", label: "Bytespider" },
];

interface ReadinessData {
  score: number;
  checks: Array<{ id: string; ok: boolean; label: string }>;
}

export function SeoGeoControlPanel() {
  const t = useTranslations("admin");
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [siteName, setSiteName] = useState("");
  const [titleTemplate, setTitleTemplate] = useState("%s | Human Skill Tree");
  const [canonicalUrl, setCanonicalUrl] = useState("https://schedulex-seven.vercel.app");
  const [metaDescId, setMetaDescId] = useState("");
  const [metaDescEn, setMetaDescEn] = useState("");
  const [keywordsIdText, setKeywordsIdText] = useState("");
  const [keywordsEnText, setKeywordsEnText] = useState("");
  const [ogImageUrl, setOgImageUrl] = useState("/api/og");
  const [twitterHandle, setTwitterHandle] = useState("");
  const [googleVerification, setGoogleVerification] = useState("");
  const [bingVerification, setBingVerification] = useState("");
  const [robotsIndex, setRobotsIndex] = useState(true);
  const [robotsFollow, setRobotsFollow] = useState(true);
  const [aiCrawlers, setAiCrawlers] = useState<Record<string, boolean>>({});
  const [geoSummaryId, setGeoSummaryId] = useState("");
  const [geoSummaryEn, setGeoSummaryEn] = useState("");
  const [geoFactsText, setGeoFactsText] = useState("");
  const [geoFaqs, setGeoFaqs] = useState<GeoFaqItem[]>([]);
  const [orgSameAsText, setOrgSameAsText] = useState("");
  const [llmsTxtExtra, setLlmsTxtExtra] = useState("");
  const [storageSource, setStorageSource] = useState<"supabase" | "default">("default");
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);

  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const hydrate = useCallback((s: SeoGeoSettings, r: ReadinessData) => {
    setSiteName(s.siteName);
    setTitleTemplate(s.titleTemplate);
    setCanonicalUrl(s.canonicalUrl);
    setMetaDescId(s.metaDescriptionId);
    setMetaDescEn(s.metaDescriptionEn);
    setKeywordsIdText(s.keywordsId.join(", "));
    setKeywordsEnText(s.keywordsEn.join(", "));
    setOgImageUrl(s.ogImageUrl);
    setTwitterHandle(s.twitterHandle);
    setGoogleVerification(s.googleVerification);
    setBingVerification(s.bingVerification);
    setRobotsIndex(s.robotsIndex);
    setRobotsFollow(s.robotsFollow);
    setAiCrawlers(s.aiCrawlers);
    setGeoSummaryId(s.geoBrandSummaryId);
    setGeoSummaryEn(s.geoBrandSummaryEn);
    setGeoFactsText(s.geoKeyFacts.join("\n"));
    setGeoFaqs(s.geoFaqs);
    setOrgSameAsText(s.orgSameAs.join("\n"));
    setLlmsTxtExtra(s.llmsTxtExtra);
    setStorageSource(s.storageSource);
    setReadiness(r);
  }, []);

  const loadPanel = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/seo-geo");
      const json = (await res.json()) as {
        ok?: boolean;
        settings?: SeoGeoSettings;
        readiness?: ReadinessData;
        error?: string;
      };
      if (!res.ok || !json.settings || !json.readiness) {
        setErrorMsg(json.error || `HTTP ${res.status}`);
        return;
      }
      hydrate(json.settings, json.readiness);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed loading SEO & GEO Studio");
    } finally {
      setLoading(false);
    }
  }, [hydrate]);

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  useEffect(() => {
    if (!loading) animateSurfaceEntrance(rootRef.current);
  }, [loading]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMsg("");
    setNotice("");
    try {
      const splitComma = (v: string) =>
        v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      const splitLines = (v: string) =>
        v
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);

      const cleanFaqs = geoFaqs.filter(
        (f) => f.qId.trim().length >= 2 && f.aId.trim().length >= 2 && f.qEn.trim().length >= 2 && f.aEn.trim().length >= 2
      );

      const res = await fetch("/api/admin/seo-geo", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteName,
          titleTemplate,
          canonicalUrl,
          metaDescriptionId: metaDescId,
          metaDescriptionEn: metaDescEn,
          keywordsId: splitComma(keywordsIdText),
          keywordsEn: splitComma(keywordsEnText),
          ogImageUrl,
          twitterHandle,
          googleVerification,
          bingVerification,
          robotsIndex,
          robotsFollow,
          aiCrawlers,
          geoBrandSummaryId: geoSummaryId,
          geoBrandSummaryEn: geoSummaryEn,
          geoKeyFacts: splitLines(geoFactsText),
          geoFaqs: cleanFaqs,
          orgSameAs: splitLines(orgSameAsText),
          llmsTxtExtra,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        settings?: SeoGeoSettings;
        readiness?: ReadinessData;
        error?: string;
      };
      if (!res.ok || !json.settings || !json.readiness) {
        setErrorMsg(json.error || `Save HTTP ${res.status}`);
        return;
      }
      hydrate(json.settings, json.readiness);
      setNotice(t("seoSavedSuccess", { score: json.readiness.score }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed saving SEO & GEO settings");
    } finally {
      setSaving(false);
    }
  };

  const addFaq = () => {
    setGeoFaqs((prev) => [
      ...prev,
      {
        qId: "Pertanyaan baru...",
        aId: "Jawaban ringkas dan faktual untuk pengguna dan mesin AI...",
        qEn: "New question...",
        aEn: "Concise factual answer for search engines and AI citations...",
      },
    ]);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-10 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>{t("seoLoading")}</span>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="space-y-5">
      <div role="status" aria-live="polite" className="space-y-2">
        {errorMsg && (
          <div className="flex items-center gap-2 rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {errorMsg}
          </div>
        )}
        {notice && (
          <div className="flex items-center justify-between rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-4 py-2.5 text-xs text-[var(--phase-2-accent)]">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice("")} className="cursor-pointer font-semibold underline">
              OK
            </button>
          </div>
        )}
      </div>

      {/* Header + Live Endpoints + Readiness Score */}
      <section className="rounded-[12px] border border-[var(--phase-1-border)] bg-[var(--node-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]">
              <Globe className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-foreground">{t("seoTitle")}</h2>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                {t("seoDesc")}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                {readiness && (
                  <span className="rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2.5 py-0.5 font-mono font-bold text-[var(--phase-2-accent)] tabular-nums">
                    SEO + GEO Readiness: {readiness.score}%
                  </span>
                )}
                <a
                  href="/sitemap.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-secondary px-2 py-0.5 font-mono text-foreground hover:bg-accent"
                >
                  /sitemap.xml <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                </a>
                <a
                  href="/robots.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-secondary px-2 py-0.5 font-mono text-foreground hover:bg-accent"
                >
                  /robots.txt <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                </a>
                <a
                  href="/llms.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono font-semibold text-[var(--phase-0-accent)] hover:opacity-90"
                >
                  /llms.txt (GEO) <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                </a>
                <span className="rounded-[6px] border border-border bg-secondary px-2 py-0.5 font-mono text-muted-foreground">
                  {storageSource === "supabase" ? "Supabase ULID Synced" : "Defaults"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ActionButton
              type="button"
              loading={saving}
              onClick={() => handleSave()}
              icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {t("seoSaveBtn")}
            </ActionButton>
            <ActionButton
              type="button"
              loading={loading}
              onClick={() => loadPanel()}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              aria-label={t("refresh")}
              className="inline-flex items-center rounded-[8px] border border-border bg-secondary px-2.5 py-2 text-xs text-foreground hover:bg-accent"
            >
              <span className="sr-only">{t("refresh")}</span>
            </ActionButton>
          </div>
        </div>

        {/* Readiness Breakdown */}
        {readiness && (
          <div className="mt-4 grid grid-cols-1 gap-1.5 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-5">
            {readiness.checks.map((chk) => (
              <div
                key={chk.id}
                className={`flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1.5 text-[11px] ${
                  chk.ok
                    ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/55 text-foreground"
                    : "border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/55 text-[var(--phase-3-accent)]"
                }`}
              >
                {chk.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{chk.label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <form onSubmit={handleSave} className="space-y-5">
        {/* SECTION 1: Technical SEO Metadata */}
        <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-[var(--phase-1-accent)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-foreground">{t("seoMetaSectionTitle")}</h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={`${uid}-sitename`} className="mb-1 block text-xs font-semibold text-foreground">
                {t("seoSiteNameLabel")}
              </label>
              <input
                id={`${uid}-sitename`}
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                required
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-template`} className="mb-1 block text-xs font-semibold text-foreground">
                {t("seoTitleTemplateLabel")}
              </label>
              <input
                id={`${uid}-template`}
                type="text"
                value={titleTemplate}
                onChange={(e) => setTitleTemplate(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-canonical`} className="mb-1 block text-xs font-semibold text-foreground">
                Canonical Domain (HTTPS)
              </label>
              <input
                id={`${uid}-canonical`}
                type="url"
                value={canonicalUrl}
                onChange={(e) => setCanonicalUrl(e.target.value)}
                required
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-desc-id`} className="mb-1 flex justify-between text-xs font-semibold text-foreground">
                <span>Meta Description (Indonesia)</span>
                <span className="font-mono text-[10px] text-muted-foreground">{metaDescId.length}/320</span>
              </label>
              <textarea
                id={`${uid}-desc-id`}
                rows={3}
                value={metaDescId}
                onChange={(e) => setMetaDescId(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-desc-en`} className="mb-1 flex justify-between text-xs font-semibold text-foreground">
                <span>Meta Description (English)</span>
                <span className="font-mono text-[10px] text-muted-foreground">{metaDescEn.length}/320</span>
              </label>
              <textarea
                id={`${uid}-desc-en`}
                rows={3}
                value={metaDescEn}
                onChange={(e) => setMetaDescEn(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-kw-id`} className="mb-1 block text-xs font-semibold text-foreground">
                Keywords (ID, comma-separated)
              </label>
              <input
                id={`${uid}-kw-id`}
                type="text"
                value={keywordsIdText}
                onChange={(e) => setKeywordsIdText(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-kw-en`} className="mb-1 block text-xs font-semibold text-foreground">
                Keywords (EN, comma-separated)
              </label>
              <input
                id={`${uid}-kw-en`}
                type="text"
                value={keywordsEnText}
                onChange={(e) => setKeywordsEnText(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor={`${uid}-og`} className="mb-1 block text-xs font-medium text-muted-foreground">
                OpenGraph Image URL
              </label>
              <input
                id={`${uid}-og`}
                type="text"
                value={ogImageUrl}
                onChange={(e) => setOgImageUrl(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-tw`} className="mb-1 block text-xs font-medium text-muted-foreground">
                Twitter / X Handle
              </label>
              <input
                id={`${uid}-tw`}
                type="text"
                value={twitterHandle}
                onChange={(e) => setTwitterHandle(e.target.value)}
                placeholder="@schedulex"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-gsc`} className="mb-1 block text-xs font-medium text-muted-foreground">
                Google Search Verification
              </label>
              <input
                id={`${uid}-gsc`}
                type="text"
                value={googleVerification}
                onChange={(e) => setGoogleVerification(e.target.value)}
                placeholder="google-site-verification token"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-bing`} className="mb-1 block text-xs font-medium text-muted-foreground">
                Bing Webmaster Verification
              </label>
              <input
                id={`${uid}-bing`}
                type="text"
                value={bingVerification}
                onChange={(e) => setBingVerification(e.target.value)}
                placeholder="msvalidate.01 token"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label htmlFor={`${uid}-ridx`} className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
              <input
                id={`${uid}-ridx`}
                type="checkbox"
                checked={robotsIndex}
                onChange={(e) => setRobotsIndex(e.target.checked)}
                className="h-4 w-4 accent-[var(--phase-1-accent)]"
              />
              <span>robots: index (Allow Search Indexing)</span>
            </label>
            <label htmlFor={`${uid}-rfol`} className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
              <input
                id={`${uid}-rfol`}
                type="checkbox"
                checked={robotsFollow}
                onChange={(e) => setRobotsFollow(e.target.checked)}
                className="h-4 w-4 accent-[var(--phase-1-accent)]"
              />
              <span>robots: follow (Follow Internal Links)</span>
            </label>
          </div>
        </section>

        {/* SECTION 2: GEO AI Crawler Control Matrix */}
        <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[var(--phase-0-accent)]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">{t("geoCrawlersTitle")}</h3>
              <p className="text-xs text-muted-foreground">{t("geoCrawlersDesc")}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {AI_CRAWLERS.map((bot) => {
              const allowed = aiCrawlers[bot.id] !== false;
              return (
                <label
                  key={bot.id}
                  htmlFor={`${uid}-bot-${bot.id}`}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-[9px] border px-3 py-2.5 text-xs transition-colors ${
                    allowed
                      ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/55 text-foreground"
                      : "border-border bg-background text-muted-foreground"
                  }`}
                >
                  <span className="truncate font-medium">{bot.label}</span>
                  <input
                    id={`${uid}-bot-${bot.id}`}
                    type="checkbox"
                    checked={allowed}
                    onChange={(e) =>
                      setAiCrawlers((prev) => ({ ...prev, [bot.id]: e.target.checked }))
                    }
                    className="h-4 w-4 shrink-0 accent-[var(--phase-2-accent)]"
                  />
                </label>
              );
            })}
          </div>
        </section>

        {/* SECTION 3: GEO Entity Authority, Key Facts, Structured FAQs & /llms.txt */}
        <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--phase-0-accent)]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">{t("geoContentTitle")}</h3>
              <p className="text-xs text-muted-foreground">{t("geoContentDesc")}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-geoid`} className="mb-1 block text-xs font-semibold text-foreground">
                GEO Brand Authority Summary (ID)
              </label>
              <textarea
                id={`${uid}-geoid`}
                rows={3}
                value={geoSummaryId}
                onChange={(e) => setGeoSummaryId(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-geoen`} className="mb-1 block text-xs font-semibold text-foreground">
                GEO Brand Authority Summary (EN)
              </label>
              <textarea
                id={`${uid}-geoen`}
                rows={3}
                value={geoSummaryEn}
                onChange={(e) => setGeoSummaryEn(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-facts`} className="mb-1 block text-xs font-semibold text-foreground">
                GEO Key Citation Facts (1 per line)
              </label>
              <textarea
                id={`${uid}-facts`}
                rows={4}
                value={geoFactsText}
                onChange={(e) => setGeoFactsText(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-sameas`} className="mb-1 block text-xs font-semibold text-foreground">
                Organization sameAs Links (1 URL per line)
              </label>
              <textarea
                id={`${uid}-sameas`}
                rows={4}
                value={orgSameAsText}
                onChange={(e) => setOrgSameAsText(e.target.value)}
                placeholder="https://github.com/iRIANDI/schedulex"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
          </div>

          {/* Structured FAQ Editor -> powers FAQPage JSON-LD & /llms.txt */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-foreground">
                Structured FAQs (FAQPage JSON-LD + /llms.txt · {geoFaqs.length})
              </h4>
              <button
                type="button"
                onClick={addFaq}
                className="inline-flex cursor-pointer items-center gap-1 rounded-[7px] border border-border bg-secondary px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-accent"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                {t("seoAddFaqBtn")}
              </button>
            </div>

            <div className="space-y-2.5">
              {geoFaqs.map((faq, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-[10px] border border-border bg-background p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                      FAQ #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGeoFaqs((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove FAQ ${idx + 1}`}
                      className="cursor-pointer rounded p-1 text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={faq.qId}
                      onChange={(e) =>
                        setGeoFaqs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, qId: e.target.value } : item))
                        )
                      }
                      placeholder="Pertanyaan (ID)"
                      className="rounded-[7px] border border-border bg-[var(--node-surface)] px-2.5 py-1.5 text-xs text-foreground"
                    />
                    <input
                      type="text"
                      value={faq.qEn}
                      onChange={(e) =>
                        setGeoFaqs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, qEn: e.target.value } : item))
                        )
                      }
                      placeholder="Question (EN)"
                      className="rounded-[7px] border border-border bg-[var(--node-surface)] px-2.5 py-1.5 text-xs text-foreground"
                    />
                    <textarea
                      rows={2}
                      value={faq.aId}
                      onChange={(e) =>
                        setGeoFaqs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, aId: e.target.value } : item))
                        )
                      }
                      placeholder="Jawaban (ID)"
                      className="rounded-[7px] border border-border bg-[var(--node-surface)] px-2.5 py-1.5 text-xs text-foreground"
                    />
                    <textarea
                      rows={2}
                      value={faq.aEn}
                      onChange={(e) =>
                        setGeoFaqs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, aEn: e.target.value } : item))
                        )
                      }
                      placeholder="Answer (EN)"
                      className="rounded-[7px] border border-border bg-[var(--node-surface)] px-2.5 py-1.5 text-xs text-foreground"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor={`${uid}-llms-extra`} className="mb-1 block text-xs font-semibold text-foreground">
              Custom /llms.txt Extra Markdown Block (optional)
            </label>
            <textarea
              id={`${uid}-llms-extra`}
              rows={3}
              value={llmsTxtExtra}
              onChange={(e) => setLlmsTxtExtra(e.target.value)}
              placeholder="Optional extra citations, institutional notes, or AI attribution rules..."
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
            />
          </div>

          <div className="flex justify-end pt-2">
            <ActionButton
              type="submit"
              loading={saving}
              icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {t("seoSaveBtn")}
            </ActionButton>
          </div>
        </section>
      </form>
    </div>
  );
}
