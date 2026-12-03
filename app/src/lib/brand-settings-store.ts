/**
 * Editable Brand Identity Store (Logo & Site Title controlled from /admin).
 * Persisted in Supabase `public.site_brand_settings` (26-char ULID PK) with 60s server cache.
 */

import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { generateUlid } from "./ulid";

export type BrandLogoMode = "icon" | "image";
export type BrandIconKey =
  | "network"
  | "sparkles"
  | "brain"
  | "compass"
  | "graduation"
  | "rocket"
  | "shield"
  | "layers";

export const BRAND_ICON_OPTIONS: Array<{ key: BrandIconKey; label: string }> = [
  { key: "network", label: "Skill Tree Network" },
  { key: "sparkles", label: "AI Spark" },
  { key: "brain", label: "Cognitive Brain" },
  { key: "graduation", label: "Academy Cap" },
  { key: "compass", label: "Life Compass" },
  { key: "rocket", label: "Growth Rocket" },
  { key: "shield", label: "Mastery Shield" },
  { key: "layers", label: "Stack Layers" },
];

export interface BrandSettings {
  id: string | null;
  brandTitle: string;
  brandTaglineId: string;
  brandTaglineEn: string;
  logoMode: BrandLogoMode;
  logoIcon: BrandIconKey;
  logoUrl: string;
  updatedByEmail: string | null;
  updatedAt: string | null;
  storageSource: "supabase" | "default";
}

export const DEFAULT_BRAND_SETTINGS: BrandSettings = {
  id: null,
  brandTitle: "Human Skill Tree",
  brandTaglineId: "OS Jadwal Dinamis, Pohon Skill 37-Disiplin & Arena AI",
  brandTaglineEn: "Dynamic Schedule OS, 37-Discipline Skill Tree & AI Arena",
  logoMode: "icon",
  logoIcon: "network",
  logoUrl: "",
  updatedByEmail: null,
  updatedAt: null,
  storageSource: "default",
};

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function sanitizeLogoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  // Allow HTTPS external URLs or local / paths
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("..")) return "";
    return trimmed.slice(0, 500);
  }
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 500);
  }

  // Allow safe uploaded raster data-URI (PNG, JPEG, WebP, GIF up to ~260KB encoded) — block SVG script payloads
  if (
    /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) &&
    trimmed.length <= 360_000
  ) {
    return trimmed;
  }

  return "";
}

let cachedBrand: { value: BrandSettings; expiresAt: number } | null = null;
const CACHE_TTL_MS = 60_000;

export function clearBrandSettingsCache() {
  cachedBrand = null;
}

export async function loadBrandSettings(bypassCache = false): Promise<BrandSettings> {
  if (!bypassCache && cachedBrand && Date.now() < cachedBrand.expiresAt) {
    return cachedBrand.value;
  }

  const db = getServiceClient();
  if (!db) return DEFAULT_BRAND_SETTINGS;

  try {
    const { data, error } = await db
      .from("site_brand_settings")
      .select("*")
      .eq("config_key", "default")
      .maybeSingle();

    if (error || !data) {
      cachedBrand = { value: DEFAULT_BRAND_SETTINGS, expiresAt: Date.now() + CACHE_TTL_MS };
      return DEFAULT_BRAND_SETTINGS;
    }

    const row = data as Record<string, unknown>;
    const rawIcon = String(row.logo_icon || "network") as BrandIconKey;
    const validIcon = BRAND_ICON_OPTIONS.some((o) => o.key === rawIcon) ? rawIcon : "network";
    const logoUrl = sanitizeLogoUrl(String(row.logo_url || ""));
    const logoMode: BrandLogoMode =
      row.logo_mode === "image" && logoUrl ? "image" : "icon";

    const settings: BrandSettings = {
      id: typeof row.id === "string" ? row.id : null,
      brandTitle: String(row.brand_title || DEFAULT_BRAND_SETTINGS.brandTitle).trim().slice(0, 80),
      brandTaglineId: String(row.brand_tagline_id || DEFAULT_BRAND_SETTINGS.brandTaglineId)
        .trim()
        .slice(0, 180),
      brandTaglineEn: String(row.brand_tagline_en || DEFAULT_BRAND_SETTINGS.brandTaglineEn)
        .trim()
        .slice(0, 180),
      logoMode,
      logoIcon: validIcon,
      logoUrl,
      updatedByEmail: typeof row.updated_by_email === "string" ? row.updated_by_email : null,
      updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
      storageSource: "supabase",
    };

    cachedBrand = { value: settings, expiresAt: Date.now() + CACHE_TTL_MS };
    return settings;
  } catch {
    return DEFAULT_BRAND_SETTINGS;
  }
}

export async function saveBrandSettings(
  patch: {
    brandTitle: string;
    brandTaglineId: string;
    brandTaglineEn: string;
    logoMode: BrandLogoMode;
    logoIcon: BrandIconKey;
    logoUrl: string;
  },
  updatedByEmail: string
): Promise<BrandSettings> {
  const db = getServiceClient();
  if (!db) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing on server");

  const safeLogoUrl = sanitizeLogoUrl(patch.logoUrl || "");
  const safeMode: BrandLogoMode = patch.logoMode === "image" && safeLogoUrl ? "image" : "icon";
  const validIcon = BRAND_ICON_OPTIONS.some((o) => o.key === patch.logoIcon)
    ? patch.logoIcon
    : "network";

  const { data: existing } = await db
    .from("site_brand_settings")
    .select("id")
    .eq("config_key", "default")
    .maybeSingle();

  const rowId = (existing?.id as string | undefined) || generateUlid();
  const nowIso = new Date().toISOString();

  const { error } = await db.from("site_brand_settings").upsert(
    {
      id: rowId,
      config_key: "default",
      brand_title: patch.brandTitle.trim().slice(0, 80) || DEFAULT_BRAND_SETTINGS.brandTitle,
      brand_tagline_id: patch.brandTaglineId.trim().slice(0, 180),
      brand_tagline_en: patch.brandTaglineEn.trim().slice(0, 180),
      logo_mode: safeMode,
      logo_icon: validIcon,
      logo_url: safeLogoUrl,
      updated_by_email: updatedByEmail,
      updated_at: nowIso,
    },
    { onConflict: "config_key" }
  );

  if (error) throw new Error(error.message);

  clearBrandSettingsCache();
  return loadBrandSettings(true);
}
