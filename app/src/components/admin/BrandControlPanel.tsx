"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/components/ui/toast";
import {
  Palette,
  Upload,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon,
  Sparkles,
  Loader2,
} from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import {
  BRAND_ICON_OPTIONS,
  type BrandIconKey,
  type BrandLogoMode,
  type BrandSettings,
} from "@/lib/brand-settings-store";
import { BrandIconGlyph, dispatchBrandUpdated } from "@/components/brand-logo";

export function BrandControlPanel({ locale }: { locale: string }) {
  const isId = locale === "id";
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const tt = useTranslations("toast");
  // Errors stay inline near the form and are announced as Ledger Toasts; successes are toasts only
  const [feedback, setFeedbackState] = useState<{ ok: boolean; msg: string } | null>(null);
  const setFeedback = useCallback((f: { ok: boolean; msg: string } | null) => {
    if (!f || f.ok) {
      setFeedbackState(null);
      if (f?.ok) notify.updated(f.msg);
      return;
    }
    setFeedbackState(f);
    notify.error(f.msg, { id: "brand-error" });
  }, []);

  const [brandTitle, setBrandTitle] = useState("Human Skill Tree");
  const [brandTaglineId, setBrandTaglineId] = useState(
    "OS Jadwal Dinamis, Pohon Skill 37-Disiplin & Arena AI"
  );
  const [brandTaglineEn, setBrandTaglineEn] = useState(
    "Dynamic Schedule OS, 37-Discipline Skill Tree & AI Arena"
  );
  const [logoMode, setLogoMode] = useState<BrandLogoMode>("icon");
  const [logoIcon, setLogoIcon] = useState<BrandIconKey>("network");
  const [logoUrl, setLogoUrl] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const fetchBrand = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/branding", { cache: "no-store" });
      const json = (await res.json()) as { ok?: boolean; settings?: BrandSettings };
      if (res.ok && json.settings) {
        setBrandTitle(json.settings.brandTitle);
        setBrandTaglineId(json.settings.brandTaglineId);
        setBrandTaglineEn(json.settings.brandTaglineEn);
        setLogoMode(json.settings.logoMode);
        setLogoIcon(json.settings.logoIcon);
        setLogoUrl(json.settings.logoUrl);
        setUpdatedAt(json.settings.updatedAt);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBrand();
  }, [fetchBrand]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setFeedback({
        ok: false,
        msg: isId
          ? "Format logo harus PNG, JPG, WebP, atau GIF (SVG diblokir untuk keamanan XSS)."
          : "Logo must be PNG, JPG, WebP, or GIF (SVG upload blocked for XSS safety).",
      });
      return;
    }
    if (file.size > 250 * 1024) {
      setFeedback({
        ok: false,
        msg: isId
          ? "Ukuran file logo maksimal 250 KB agar navbar tetap super cepat."
          : "Logo file size must be under 250 KB to keep navbar instant.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      if (result.startsWith("data:image/")) {
        setLogoUrl(result);
        setLogoMode("image");
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/branding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandTitle,
          brandTaglineId,
          brandTaglineEn,
          logoMode,
          logoIcon,
          logoUrl,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        settings?: BrandSettings;
      };
      if (!res.ok || !json.settings) {
        setFeedback({ ok: false, msg: json.error || "Gagal menyimpan identitas brand." });
        return;
      }
      setUpdatedAt(json.settings.updatedAt);
      dispatchBrandUpdated(json.settings);
      setFeedback(null);
      notify.updated(tt("adminSaved", { section: "Brand & Logo" }), {
        id: "brand-saved",
        description: json.settings.brandTitle,
      });
    } catch {
      setFeedback({ ok: false, msg: tt("networkError") });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] py-14 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--phase-0-accent)]" />
        <span>{isId ? "Memuat Brand Identity Studio..." : "Loading Brand Identity Studio..."}</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Live Preview */}
      <div className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
              <Palette className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                {isId ? "Brand Identity Studio (Logo & Judul Aplikasi)" : "Brand Identity Studio (Logo & App Title)"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isId
                  ? "Ubah logo dan nama aplikasi di header navigasi, judul tab browser, dan kartu OpenGraph secara instan tanpa deploy ulang."
                  : "Update your application logo, navigation wordmark, browser title, and OpenGraph cards instantly without redeploying."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ActionButton
              onClick={handleSave}
              loading={saving}
              icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {isId ? "Simpan Brand" : "Save Brand"}
            </ActionButton>
            <button
              type="button"
              onClick={() => void fetchBrand()}
              aria-label="Reload brand"
              className="rounded-[8px] border border-border bg-secondary p-2 text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-[9px] border px-3.5 py-2.5 text-xs font-medium ${
              feedback.ok
                ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                : "border-destructive/40 bg-destructive/10 text-destructive"
            }`}
          >
            {feedback.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
        )}

        {/* Live Navbar Preview */}
        <div className="mt-5 rounded-[10px] border border-border bg-background/80 p-4">
          <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-semibold uppercase tracking-wider">
              {isId ? "Pratinjau Langsung Navbar" : "Live Navbar Preview"}
            </span>
            {updatedAt && (
              <span className="font-mono">
                {isId ? "Terakhir disimpan:" : "Updated:"} {new Date(updatedAt).toLocaleString()}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between rounded-[9px] border border-[var(--node-border)] bg-[var(--node-surface)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              {logoMode === "image" && logoUrl ? (
                <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-[8px] border border-[var(--node-border)] bg-background">
                  {/* eslint-disable-next-line @next/next/no-img-element -- admin-provided logo URL/data URI */}
                  <img src={logoUrl} alt={brandTitle} className="h-full w-full object-contain p-0.5" />
                </span>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
                  <BrandIconGlyph iconKey={logoIcon} className="h-4 w-4" />
                </span>
              )}
              <div>
                <p className="text-sm font-bold tracking-[-0.02em] text-foreground">
                  {brandTitle || "Human Skill Tree"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {isId ? brandTaglineId : brandTaglineEn}
                </p>
              </div>
            </div>
            <div className="hidden items-center gap-2 text-[11px] text-muted-foreground sm:flex">
              <span className="rounded-[6px] bg-[var(--phase-0-tint)] px-2 py-1 font-medium text-[var(--phase-0-accent)]">
                {isId ? "Jadwal Dinamis" : "Schedule"}
              </span>
              <span className="px-2 py-1">{isId ? "Pohon Skill" : "Skill Tree"}</span>
              <span className="px-2 py-1">{isId ? "Liga" : "Leagues"}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Form Editor */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
          <h3 className="text-sm font-bold text-foreground">
            {isId ? "1. Nama & Tagline Aplikasi" : "1. Application Name & Tagline"}
          </h3>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">
              {isId ? "Judul Brand (Header & Title Browser)" : "Brand Title (Navbar & Browser Title)"}
            </span>
            <input
              type="text"
              value={brandTitle}
              onChange={(e) => setBrandTitle(e.target.value)}
              maxLength={80}
              placeholder="Human Skill Tree · ScheduleX"
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-[var(--phase-0-accent)] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">
              {isId ? "Tagline Bahasa Indonesia" : "Indonesian Tagline"}
            </span>
            <input
              type="text"
              value={brandTaglineId}
              onChange={(e) => setBrandTaglineId(e.target.value)}
              maxLength={180}
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-[var(--phase-0-accent)] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">
              {isId ? "Tagline Bahasa Inggris" : "English Tagline"}
            </span>
            <input
              type="text"
              value={brandTaglineEn}
              onChange={(e) => setBrandTaglineEn(e.target.value)}
              maxLength={180}
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-[var(--phase-0-accent)] focus:outline-none"
            />
          </label>
        </div>

        <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
          <h3 className="text-sm font-bold text-foreground">
            {isId ? "2. Mode Logo (Ikon Vektor atau Gambar Upload/URL)" : "2. Logo Mode (Vector Icon or Custom Image)"}
          </h3>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setLogoMode("icon")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-semibold transition-colors ${
                logoMode === "icon"
                  ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isId ? "Ikon Bawaan" : "Preset Icon"}
            </button>
            <button
              type="button"
              onClick={() => setLogoMode("image")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-semibold transition-colors ${
                logoMode === "image"
                  ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              {isId ? "Gambar Custom (PNG/WebP/URL)" : "Custom Image (PNG/WebP/URL)"}
            </button>
          </div>

          {logoMode === "icon" ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BRAND_ICON_OPTIONS.map((opt) => {
                const active = logoIcon === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setLogoIcon(opt.key)}
                    className={`flex flex-col items-center gap-1.5 rounded-[9px] border p-2.5 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                        : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    <BrandIconGlyph iconKey={opt.key} className="h-4 w-4" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-foreground">
                  {isId ? "URL Logo HTTPS atau Upload Langsung (Maks 250 KB)" : "HTTPS Logo URL or Direct Upload (Max 250 KB)"}
                </span>
                <input
                  type="text"
                  value={logoUrl.startsWith("data:") ? "(Uploaded image data ready)" : logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus:border-[var(--phase-0-accent)] focus:outline-none"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3.5 py-2 text-xs font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-90">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isId ? "Upload Logo PNG / WebP / JPG" : "Upload PNG / WebP / JPG"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoUrl("");
                      setLogoMode("icon");
                    }}
                    className="rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    {isId ? "Hapus Gambar" : "Clear Image"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
