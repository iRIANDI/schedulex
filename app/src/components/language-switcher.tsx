"use client";

import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useState, useRef, useEffect } from "react";
import { Globe, Check, RotateCcw, Sparkles } from "lucide-react";

const TIER1_LOCALES: Array<{ code: "id" | "en"; short: string; label: string }> = [
  { code: "id", short: "ID", label: "Bahasa Indonesia" },
  { code: "en", short: "EN", label: "English" },
];

const TIER2_GOOGLE_LANGUAGES: Array<{ code: string; short: string; label: string }> = [
  { code: "zh-CN", short: "中文", label: "中文 (简体)" },
  { code: "ja", short: "日本語", label: "日本語" },
  { code: "ko", short: "한국어", label: "한국어" },
  { code: "ms", short: "MS", label: "Bahasa Melayu" },
  { code: "es", short: "ES", label: "Español" },
  { code: "fr", short: "FR", label: "Français" },
  { code: "de", short: "DE", label: "Deutsch" },
  { code: "ar", short: "AR", label: "العربية" },
];

declare global {
  interface Window {
    __schedulexGtInit?: () => void;
    google?: {
      translate?: {
        TranslateElement: new (
          opts: { pageLanguage: string; includedLanguages: string; autoDisplay: boolean },
          elementId: string
        ) => unknown;
      };
    };
  }
}

function getCookieGoogTrans(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (!match) return null;
  const parts = decodeURIComponent(match[1]).split("/").filter(Boolean);
  return parts[1] ?? null;
}

function setGoogTransCookie(value: string | null) {
  if (typeof document === "undefined") return;
  const host = window.location.hostname;
  if (!value) {
    document.cookie = "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
    document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${host};`;
    document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=.${host};`;
    return;
  }
  document.cookie = `googtrans=${value}; path=/; max-age=2592000; SameSite=Lax`;
  if (host.includes(".")) {
    document.cookie = `googtrans=${value}; path=/; domain=.${host}; max-age=2592000; SameSite=Lax`;
  }
}

function ensureGoogleTranslateWidget(baseLocale: string) {
  if (typeof document === "undefined") return;
  let holder = document.getElementById("schedulex-google-translate-el");
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "schedulex-google-translate-el";
    holder.style.display = "none";
    document.body.appendChild(holder);
  }

  window.__schedulexGtInit = () => {
    if (window.google?.translate?.TranslateElement) {
      new window.google.translate.TranslateElement(
        {
          pageLanguage: baseLocale === "id" ? "id" : "en",
          includedLanguages: TIER2_GOOGLE_LANGUAGES.map((l) => l.code).join(","),
          autoDisplay: false,
        },
        "schedulex-google-translate-el"
      );
    }
  };

  if (!document.getElementById("schedulex-gt-script")) {
    const script = document.createElement("script");
    script.id = "schedulex-gt-script";
    script.src =
      "https://translate.google.com/translate_a/element.js?cb=__schedulexGtInit";
    script.async = true;
    document.head.appendChild(script);
  }
}

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tier2Lang, setTier2Lang] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const activeGt = getCookieGoogTrans();
    if (activeGt && activeGt !== "id" && activeGt !== "en") {
      queueMicrotask(() => setTier2Lang(activeGt));
      ensureGoogleTranslateWidget(locale);
    }
  }, [locale]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const switchTier1 = (newLocale: "id" | "en") => {
    const wasTier2 = Boolean(tier2Lang || getCookieGoogTrans());
    setGoogTransCookie(null);
    setTier2Lang(null);
    setOpen(false);
    if (wasTier2) {
      // Full navigation cleanly strips Google Translate DOM mutations
      const targetPath = pathname === "/" ? `/${newLocale}` : `/${newLocale}${pathname}`;
      window.location.assign(targetPath);
      return;
    }
    router.replace(pathname, { locale: newLocale });
  };

  const switchTier2Google = (langCode: string) => {
    const sourceLang = locale === "id" ? "id" : "en";
    setGoogTransCookie(`/${sourceLang}/${langCode}`);
    setTier2Lang(langCode);
    setOpen(false);
    ensureGoogleTranslateWidget(sourceLang);
    // Apply immediately via Google Translate select if already loaded, else reload cleanly so GT translates full DOM
    const combo = document.querySelector(".goog-te-combo") as HTMLSelectElement | null;
    if (combo) {
      combo.value = langCode;
      combo.dispatchEvent(new Event("change"));
    } else {
      window.location.reload();
    }
  };

  const activeTier2Meta = TIER2_GOOGLE_LANGUAGES.find((l) => l.code === tier2Lang);
  const buttonLabel = activeTier2Meta
    ? `GT · ${activeTier2Meta.short}`
    : locale === "id"
      ? "ID"
      : "EN";

  return (
    <div ref={ref} className="notranslate relative" translate="no">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`flex h-8 cursor-pointer items-center gap-1 rounded-[7px] border px-2 text-xs font-medium transition-colors ${
          activeTier2Meta
            ? "border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]"
            : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
        }`}
      >
        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-mono text-[11px] font-semibold">{buttonLabel}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-56 overflow-hidden rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] p-1.5 shadow-xl"
        >
          {/* TIER 1: Native First-Class (Indonesia & English) */}
          <div className="px-2 py-1 text-[10px] font-semibold text-muted-foreground">
            Tier 1 · Native (ID & EN)
          </div>
          <div className="space-y-0.5">
            {TIER1_LOCALES.map((loc) => {
              const active = !tier2Lang && locale === loc.code;
              return (
                <button
                  key={loc.code}
                  type="button"
                  role="menuitem"
                  onClick={() => switchTier1(loc.code)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-[7px] px-2.5 py-1.5 text-xs transition-colors ${
                    active
                      ? "bg-[var(--phase-0-tint)] font-semibold text-[var(--phase-0-accent)]"
                      : "text-foreground hover:bg-accent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="w-6 font-mono text-[11px] font-bold">{loc.short}</span>
                    <span>{loc.label}</span>
                  </span>
                  {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="my-1.5 h-px bg-border" />

          {/* TIER 2: Auto Google Translate */}
          <div className="flex items-center justify-between px-2 py-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
              <Sparkles className="h-3 w-3 text-[var(--phase-1-accent)]" aria-hidden="true" />
              Tier 2 · Google Translate
            </span>
            {tier2Lang && (
              <button
                type="button"
                onClick={() => switchTier1(locale === "id" ? "id" : "en")}
                className="inline-flex cursor-pointer items-center gap-0.5 text-[10px] font-semibold text-[var(--phase-0-accent)] hover:underline"
              >
                <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-0.5">
            {TIER2_GOOGLE_LANGUAGES.map((lang) => {
              const active = tier2Lang === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  role="menuitem"
                  onClick={() => switchTier2Google(lang.code)}
                  className={`flex cursor-pointer items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[11px] transition-colors ${
                    active
                      ? "bg-[var(--phase-1-tint)] font-semibold text-[var(--phase-1-accent)]"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <span className="truncate">{lang.label}</span>
                  {active && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
