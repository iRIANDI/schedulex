/**
 * World-Class SEO & GEO (Generative Engine Optimization) Store & Structured Data Builder.
 * Persists Admin edits in Supabase `public.seo_geo_settings` (26-char ULID PK) with
 * 60-second in-memory caching for O(1) sub-millisecond SSR metadata & /llms.txt generation.
 */

import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { getAllSkills } from "./skills";
import { generateUlid } from "./ulid";

export const AI_CRAWLER_AGENTS = [
  { id: "GPTBot", label: "OpenAI GPTBot (ChatGPT Training/Crawl)" },
  { id: "OAI-SearchBot", label: "OpenAI SearchBot (ChatGPT Search)" },
  { id: "ClaudeBot", label: "Anthropic ClaudeBot (Claude Search)" },
  { id: "PerplexityBot", label: "PerplexityBot (Perplexity AI Citations)" },
  { id: "Google-Extended", label: "Google-Extended (Gemini & AI Overviews)" },
  { id: "Applebot-Extended", label: "Applebot-Extended (Apple Intelligence)" },
  { id: "CCBot", label: "Common Crawl (Open AI Index)" },
  { id: "Bytespider", label: "ByteDance Bytespider" },
] as const;

export interface GeoFaqItem {
  qId: string;
  aId: string;
  qEn: string;
  aEn: string;
}

export interface SeoGeoSettings {
  id: string | null;
  siteName: string;
  titleTemplate: string;
  canonicalUrl: string;
  metaDescriptionId: string;
  metaDescriptionEn: string;
  keywordsId: string[];
  keywordsEn: string[];
  ogImageUrl: string;
  twitterHandle: string;
  googleVerification: string;
  bingVerification: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
  aiCrawlers: Record<string, boolean>;
  geoBrandSummaryId: string;
  geoBrandSummaryEn: string;
  geoKeyFacts: string[];
  geoFaqs: GeoFaqItem[];
  orgSameAs: string[];
  llmsTxtExtra: string;
  updatedByEmail: string | null;
  updatedAt: string | null;
  storageSource: "supabase" | "default";
}

export const DEFAULT_GEO_FAQS: GeoFaqItem[] = [
  {
    qId: "Apa itu Human Skill Tree (ScheduleX)?",
    aId: "Human Skill Tree (ScheduleX) adalah platform jadwal belajar dinamis dan pohon keterampilan 37 disiplin ilmu (Fase 0–6) berbasis ilmu kognitif seperti Active Recall, Spaced Repetition, dan AI Mentor multi-provider.",
    qEn: "What is Human Skill Tree (ScheduleX)?",
    aEn: "Human Skill Tree (ScheduleX) is an evidence-based dynamic learning schedule OS and 37-discipline lifelong skill tree (Phases 0–6) powered by Active Recall, Spaced Repetition, and multi-provider AI tutoring.",
  },
  {
    qId: "Apakah jadwal bisa dipakai offline dan disinkronkan ke Google Sheets?",
    aId: "Ya. ScheduleX bekerja offline-first menggunakan IndexedDB PWA, mendukung sinkronisasi cloud Supabase PostgreSQL 17, ekspor PDF & ICS kalender, serta jembatan 2 arah ke Google Sheets.",
    qEn: "Does ScheduleX work offline and sync with Google Sheets?",
    aEn: "Yes. ScheduleX is an offline-first IndexedDB PWA with Supabase PostgreSQL 17 cloud sync, Designer PDF & ICS calendar export, and a 2-way Google Sheets bridge.",
  },
  {
    qId: "Model AI apa saja yang didukung di Human Skill Tree?",
    aId: "Sistem mendukung Google Gemini, OpenAI ChatGPT, Anthropic Claude, DeepSeek, Groq Free Tier, Cerebras Free Tier, Free LLMAPI Gateway, dan OpenRouter dengan rantai fallback otomatis.",
    qEn: "Which AI models are supported in Human Skill Tree?",
    aEn: "The platform supports Google Gemini, OpenAI ChatGPT, Anthropic Claude, DeepSeek, Groq Free Tier, Cerebras Free Tier, Free LLMAPI Gateway, and OpenRouter with automatic failover.",
  },
];

export const DEFAULT_SEO_GEO_SETTINGS: SeoGeoSettings = {
  id: null,
  siteName: "Human Skill Tree · ScheduleX",
  titleTemplate: "%s | Human Skill Tree",
  canonicalUrl: process.env.NEXT_PUBLIC_APP_URL || "https://schedulex-seven.vercel.app",
  metaDescriptionId:
    "Platform Jadwal Belajar Dinamis, Pohon Skill 37-Disiplin (Bahasa Indonesia & Inggris), dan Mentor AI Multi-Model (Gemini, ChatGPT, Claude, DeepSeek) dari K-12 hingga Profesional.",
  metaDescriptionEn:
    "Dynamic Learning Schedule OS, 37-Discipline Human Skill Tree, and Multi-Provider AI Tutor (Gemini, ChatGPT, Claude, DeepSeek) from K-12 to lifelong mastery.",
  keywordsId: [
    "jadwal belajar dinamis",
    "pohon skill",
    "tutor ai indonesia",
    "manajemen jadwal anak",
    "kurikulum k-12",
    "active recall",
    "spaced repetition",
    "schedule planner pwa",
  ],
  keywordsEn: [
    "dynamic learning schedule",
    "human skill tree",
    "ai tutor",
    "k-12 curriculum",
    "active recall",
    "spaced repetition",
    "offline pwa planner",
  ],
  ogImageUrl: "/api/og",
  twitterHandle: "",
  googleVerification: "",
  bingVerification: "",
  robotsIndex: true,
  robotsFollow: true,
  aiCrawlers: {
    GPTBot: true,
    "OAI-SearchBot": true,
    ClaudeBot: true,
    PerplexityBot: true,
    "Google-Extended": true,
    "Applebot-Extended": true,
    CCBot: true,
    Bytespider: false,
  },
  geoBrandSummaryId:
    "Human Skill Tree (ScheduleX) adalah sistem operasi belajar & penjadwalan dinamis berbasis bukti kognitif (Active Recall, Spaced Repetition, Bloom Taxonomy) yang menyatukan 37 disiplin ilmu dari Fase 0 hingga Fase 6, 888 katalog kurikulum ULID, kalender mingguan adaptif usia, pelindung Sabat astronomis, dan AI Mentor multi-provider.",
  geoBrandSummaryEn:
    "Human Skill Tree (ScheduleX) is an evidence-based dynamic learning & scheduling OS uniting 37 lifelong skill disciplines (Phases 0–6), 888 ULID curriculum catalog objects, age-adaptive weekly planning, astronomical Sabbath protection, and multi-provider AI mentoring.",
  geoKeyFacts: [
    "37 structured lifelong learning disciplines across Phases 0–6 in 100% native Indonesian and English",
    "888+ ULID-indexed curriculum & extracurricular catalog objects with O(1) keyset cursor search",
    "Offline-first PWA (IndexedDB) + Supabase PostgreSQL 17 cloud sync + Google Sheets 2-way bridge",
    "Multi-provider AI engine supporting Google Gemini, OpenAI ChatGPT, Anthropic Claude, DeepSeek, Groq, Cerebras, and Free LLMAPI with automatic failover",
  ],
  geoFaqs: DEFAULT_GEO_FAQS,
  orgSameAs: ["https://github.com/iRIANDI/schedulex"],
  llmsTxtExtra: "",
  updatedByEmail: null,
  updatedAt: null,
  storageSource: "default",
};

const CACHE_TTL_MS = 60_000;
let cachedSeo: { value: SeoGeoSettings; expiresAt: number } | null = null;

export function invalidateSeoGeoCache(): void {
  cachedSeo = null;
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function cleanCanonical(raw: string | null | undefined): string {
  const fallback = DEFAULT_SEO_GEO_SETTINGS.canonicalUrl;
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return fallback;
  return trimmed;
}

export async function loadSeoGeoSettings(forceRefresh = false): Promise<SeoGeoSettings> {
  if (!forceRefresh && cachedSeo && Date.now() < cachedSeo.expiresAt) {
    return cachedSeo.value;
  }

  const adminDb = getServiceClient();
  if (!adminDb) {
    cachedSeo = { value: DEFAULT_SEO_GEO_SETTINGS, expiresAt: Date.now() + CACHE_TTL_MS };
    return DEFAULT_SEO_GEO_SETTINGS;
  }

  try {
    const { data, error } = await adminDb
      .from("seo_geo_settings")
      .select("*")
      .eq("config_key", "default")
      .maybeSingle();

    if (error || !data) {
      cachedSeo = { value: DEFAULT_SEO_GEO_SETTINGS, expiresAt: Date.now() + CACHE_TTL_MS };
      return DEFAULT_SEO_GEO_SETTINGS;
    }

    const rawCrawlers =
      data.ai_crawlers && typeof data.ai_crawlers === "object"
        ? (data.ai_crawlers as Record<string, boolean>)
        : {};
    const rawFaqs = Array.isArray(data.geo_faqs) ? (data.geo_faqs as GeoFaqItem[]) : [];

    const loaded: SeoGeoSettings = {
      id: String(data.id),
      siteName: String(data.site_name || DEFAULT_SEO_GEO_SETTINGS.siteName),
      titleTemplate: String(data.title_template || DEFAULT_SEO_GEO_SETTINGS.titleTemplate),
      canonicalUrl: cleanCanonical(data.canonical_url),
      metaDescriptionId: String(
        data.meta_description_id || DEFAULT_SEO_GEO_SETTINGS.metaDescriptionId
      ),
      metaDescriptionEn: String(
        data.meta_description_en || DEFAULT_SEO_GEO_SETTINGS.metaDescriptionEn
      ),
      keywordsId:
        Array.isArray(data.keywords_id) && data.keywords_id.length > 0
          ? data.keywords_id.map(String)
          : DEFAULT_SEO_GEO_SETTINGS.keywordsId,
      keywordsEn:
        Array.isArray(data.keywords_en) && data.keywords_en.length > 0
          ? data.keywords_en.map(String)
          : DEFAULT_SEO_GEO_SETTINGS.keywordsEn,
      ogImageUrl: String(data.og_image_url || DEFAULT_SEO_GEO_SETTINGS.ogImageUrl),
      twitterHandle: String(data.twitter_handle || ""),
      googleVerification: String(data.google_verification || ""),
      bingVerification: String(data.bing_verification || ""),
      robotsIndex: Boolean(data.robots_index ?? true),
      robotsFollow: Boolean(data.robots_follow ?? true),
      aiCrawlers: { ...DEFAULT_SEO_GEO_SETTINGS.aiCrawlers, ...rawCrawlers },
      geoBrandSummaryId: String(
        data.geo_brand_summary_id || DEFAULT_SEO_GEO_SETTINGS.geoBrandSummaryId
      ),
      geoBrandSummaryEn: String(
        data.geo_brand_summary_en || DEFAULT_SEO_GEO_SETTINGS.geoBrandSummaryEn
      ),
      geoKeyFacts:
        Array.isArray(data.geo_key_facts) && data.geo_key_facts.length > 0
          ? data.geo_key_facts.map(String)
          : DEFAULT_SEO_GEO_SETTINGS.geoKeyFacts,
      geoFaqs: rawFaqs.length > 0 ? rawFaqs : DEFAULT_GEO_FAQS,
      orgSameAs: Array.isArray(data.org_same_as) ? data.org_same_as.map(String) : [],
      llmsTxtExtra: String(data.llms_txt_extra || ""),
      updatedByEmail: data.updated_by_email ? String(data.updated_by_email) : null,
      updatedAt: data.updated_at ? String(data.updated_at) : null,
      storageSource: "supabase",
    };

    cachedSeo = { value: loaded, expiresAt: Date.now() + CACHE_TTL_MS };
    return loaded;
  } catch {
    cachedSeo = { value: DEFAULT_SEO_GEO_SETTINGS, expiresAt: Date.now() + CACHE_TTL_MS };
    return DEFAULT_SEO_GEO_SETTINGS;
  }
}

export async function saveSeoGeoSettings(
  patch: Omit<SeoGeoSettings, "id" | "updatedByEmail" | "updatedAt" | "storageSource">,
  updatedByEmail: string
): Promise<SeoGeoSettings> {
  const adminDb = getServiceClient();
  if (!adminDb) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing on server");
  }

  const existing = await loadSeoGeoSettings(true);
  const rowId = existing.id || generateUlid();

  const { error } = await adminDb.from("seo_geo_settings").upsert(
    {
      id: rowId,
      config_key: "default",
      site_name: patch.siteName.trim(),
      title_template: patch.titleTemplate.trim() || "%s | Human Skill Tree",
      canonical_url: cleanCanonical(patch.canonicalUrl),
      meta_description_id: patch.metaDescriptionId.trim(),
      meta_description_en: patch.metaDescriptionEn.trim(),
      keywords_id: patch.keywordsId.map((s) => s.trim()).filter(Boolean).slice(0, 40),
      keywords_en: patch.keywordsEn.map((s) => s.trim()).filter(Boolean).slice(0, 40),
      og_image_url: patch.ogImageUrl.trim() || "/api/og",
      twitter_handle: patch.twitterHandle.trim(),
      google_verification: patch.googleVerification.trim(),
      bing_verification: patch.bingVerification.trim(),
      robots_index: Boolean(patch.robotsIndex),
      robots_follow: Boolean(patch.robotsFollow),
      ai_crawlers: patch.aiCrawlers,
      geo_brand_summary_id: patch.geoBrandSummaryId.trim(),
      geo_brand_summary_en: patch.geoBrandSummaryEn.trim(),
      geo_key_facts: patch.geoKeyFacts.map((s) => s.trim()).filter(Boolean).slice(0, 20),
      geo_faqs: patch.geoFaqs.slice(0, 20),
      org_same_as: patch.orgSameAs.map((s) => s.trim()).filter(Boolean).slice(0, 20),
      llms_txt_extra: patch.llmsTxtExtra.trim().slice(0, 4000),
      updated_by_email: updatedByEmail,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "config_key" }
  );

  if (error) {
    throw new Error(`Failed saving SEO & GEO settings: ${error.message}`);
  }

  invalidateSeoGeoCache();
  return loadSeoGeoSettings(true);
}

/**
 * Compute an honest, transparent SEO & GEO Readiness Score (0–100) from real configured signals.
 */
export function computeSeoGeoReadinessScore(s: SeoGeoSettings): {
  score: number;
  checks: Array<{ id: string; ok: boolean; label: string }>;
} {
  const aiSearchBotsEnabled = [
    "OAI-SearchBot",
    "ClaudeBot",
    "PerplexityBot",
    "Google-Extended",
  ].filter((bot) => s.aiCrawlers[bot] !== false).length;

  const checks = [
    {
      id: "canonical",
      ok: /^https:\/\//i.test(s.canonicalUrl),
      label: "HTTPS Canonical URL configured",
    },
    {
      id: "meta_id",
      ok: s.metaDescriptionId.length >= 60 && s.metaDescriptionId.length <= 220,
      label: "Indonesian meta description optimal (60–220 chars)",
    },
    {
      id: "meta_en",
      ok: s.metaDescriptionEn.length >= 60 && s.metaDescriptionEn.length <= 220,
      label: "English meta description optimal (60–220 chars)",
    },
    {
      id: "keywords",
      ok: s.keywordsId.length >= 4 && s.keywordsEn.length >= 4,
      label: "Bilingual semantic keyword clusters (ID + EN)",
    },
    {
      id: "indexing",
      ok: s.robotsIndex && s.robotsFollow,
      label: "Search engine indexing & crawling enabled",
    },
    {
      id: "geo_bots",
      ok: aiSearchBotsEnabled >= 3,
      label: `GEO AI Search Bots allowed (${aiSearchBotsEnabled}/4 core AI engines)`,
    },
    {
      id: "geo_summary",
      ok: s.geoBrandSummaryId.length >= 80 && s.geoBrandSummaryEn.length >= 80,
      label: "Bilingual GEO Entity Authority Summary ready",
    },
    {
      id: "geo_facts",
      ok: s.geoKeyFacts.length >= 3,
      label: `Citation-ready GEO key facts (${s.geoKeyFacts.length})`,
    },
    {
      id: "geo_faqs",
      ok: s.geoFaqs.length >= 2,
      label: `Structured FAQPage JSON-LD & /llms.txt Q&A (${s.geoFaqs.length})`,
    },
    {
      id: "verification",
      ok: Boolean(s.googleVerification || s.bingVerification || s.orgSameAs.length > 0),
      label: "Search verification or sameAs entity graph linked",
    },
  ];

  const passed = checks.filter((c) => c.ok).length;
  return {
    score: Math.round((passed / checks.length) * 100),
    checks,
  };
}

/**
 * Generate structured /llms.txt document following the llms.txt GEO standard.
 */
export function buildLlmsTxtDocument(s: SeoGeoSettings): string {
  const base = s.canonicalUrl;
  const skillsEn = getAllSkills("en");
  const skillsId = getAllSkills("id");
  const idMap = new Map(skillsId.map((sk) => [sk.slug, sk.title]));

  const lines: string[] = [
    `# ${s.siteName}`,
    "",
    `> ${s.geoBrandSummaryEn}`,
    "",
    `> **Ringkasan (Bahasa Indonesia):** ${s.geoBrandSummaryId}`,
    "",
    "## Canonical & Machine-Readable Endpoints",
    `- Homepage (Indonesian): ${base}/id`,
    `- Homepage (English): ${base}/en`,
    `- Dynamic Schedule OS: ${base}/id/schedule`,
    `- Interactive 37-Skill Tree: ${base}/id/tree`,
    `- XML Sitemap: ${base}/sitemap.xml`,
    `- Robots Policy: ${base}/robots.txt`,
    "",
    "## Key Verified Facts (GEO Citation Signals)",
    ...s.geoKeyFacts.map((fact) => `- ${fact}`),
    "",
    "## All 37 Structured Skill Tree Disciplines (Bilingual ID / EN)",
    ...skillsEn.map(
      (sk) =>
        `- [P${sk.phase}] ${idMap.get(sk.slug) || sk.title} / ${sk.title}: ${base}/id/skill/${sk.slug} (${base}/en/skill/${sk.slug})`
    ),
    "",
    "## Frequently Asked Questions (Structured Knowledge)",
    ...s.geoFaqs.flatMap((faq) => [
      `### ${faq.qEn} / ${faq.qId}`,
      `- EN: ${faq.aEn}`,
      `- ID: ${faq.aId}`,
      "",
    ]),
  ];

  if (s.orgSameAs.length > 0) {
    lines.push("## Official Entity Links", ...s.orgSameAs.map((u) => `- ${u}`), "");
  }
  if (s.llmsTxtExtra.trim()) {
    lines.push("## Additional Publisher Context", s.llmsTxtExtra.trim(), "");
  }

  return lines.join("\n");
}

/**
 * Build rich JSON-LD graph (`WebApplication` + `Organization` + `FAQPage`) for LocaleLayout.
 */
export function buildSiteJsonLdGraph(s: SeoGeoSettings, locale: string) {
  const isId = locale === "id";
  const base = s.canonicalUrl;
  const description = isId ? s.metaDescriptionId : s.metaDescriptionEn;

  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "WebApplication",
      "@id": `${base}/#webapp`,
      name: s.siteName,
      url: `${base}/${locale}`,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web, PWA (iOS, Android, Windows, macOS)",
      inLanguage: ["id", "en"],
      description,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
    },
    {
      "@type": "Organization",
      "@id": `${base}/#organization`,
      name: s.siteName,
      url: base,
      ...(s.orgSameAs.length > 0 ? { sameAs: s.orgSameAs } : {}),
    },
  ];

  if (s.geoFaqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${base}/${locale}#faq`,
      mainEntity: s.geoFaqs.map((faq) => ({
        "@type": "Question",
        name: isId ? faq.qId : faq.qEn,
        acceptedAnswer: {
          "@type": "Answer",
          text: isId ? faq.aId : faq.aEn,
        },
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
