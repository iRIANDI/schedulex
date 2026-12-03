"use client";

import React, {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLocale } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import {
  BRAND_UPDATED_EVENT,
  BrandIconGlyph,
} from "@/components/brand-logo";
import type { BrandSettings } from "@/lib/brand-settings-store";

interface RouteMeta {
  titleId: string;
  descId: string;
  titleEn: string;
  descEn: string;
}

const ROUTE_META: Array<{ match: (path: string) => boolean; meta: RouteMeta }> = [
  {
    match: (p) => p === "/" || p === "/schedule",
    meta: {
      titleId: "Jadwal Dinamis",
      descId: "Menyiapkan kalender mingguan, proteksi Sabat & jalur belajar hari ini...",
      titleEn: "Dynamic Schedule",
      descEn: "Preparing your weekly matrix, Sabbath guard & today's learning path...",
    },
  },
  {
    match: (p) => p === "/tree",
    meta: {
      titleId: "Pohon Skill Manusia",
      descId: "Memuat peta 37 kompetensi lintas fase usia & kurikulum era AI...",
      titleEn: "Human Skill Tree",
      descEn: "Loading the 37-discipline competency map & AI-era curriculum...",
    },
  },
  {
    match: (p) => p.startsWith("/skill/"),
    meta: {
      titleId: "Detail Modul Skill",
      descId: "Membuka silabus, progresi umur, latihan soal & mentor AI...",
      titleEn: "Skill Module Detail",
      descEn: "Opening syllabus, age progression, practice arena & AI mentor...",
    },
  },
  {
    match: (p) => p === "/leaderboard",
    meta: {
      titleId: "Liga & Peringkat",
      descId: "Mengambil klasemen divisi mingguan, streak & skor arena...",
      titleEn: "Leagues & Leaderboard",
      descEn: "Fetching weekly division standings, streaks & arena scores...",
    },
  },
  {
    match: (p) => p === "/pricing",
    meta: {
      titleId: "Paket Langganan & QRIS",
      descId: "Menyiapkan perbandingan paket Free, Basic & Pro serta checkout QRIS...",
      titleEn: "Plans & QRIS Checkout",
      descEn: "Preparing Free, Basic & Pro tiers and instant QRIS checkout...",
    },
  },
  {
    match: (p) => p === "/admin",
    meta: {
      titleId: "Panel Admin & Kontrol Sistem",
      descId: "Memuat konfigurasi AI, RBAC, QRIS Neriah Pro, SEO & Bank Soal...",
      titleEn: "Admin Control Center",
      descEn: "Loading AI models, RBAC, Neriah Pro QRIS, SEO & Quiz Bank...",
    },
  },
  {
    match: (p) => p === "/overview",
    meta: {
      titleId: "Ringkasan Kurikulum",
      descId: "Menyiapkan ikhtisar fase pembelajaran & statistik kompetensi...",
      titleEn: "Curriculum Overview",
      descEn: "Preparing phase summaries & competency statistics...",
    },
  },
  {
    match: (p) => p.startsWith("/chat/"),
    meta: {
      titleId: "Mentor AI Interaktif",
      descId: "Menghubungkan ruang diskusi, simulasi & evaluasi AI...",
      titleEn: "Interactive AI Mentor",
      descEn: "Connecting discussion workspace, simulations & AI evaluation...",
    },
  },
];

function stripLocalePrefix(rawPath: string): string {
  const clean = rawPath.split("?")[0].split("#")[0] || "/";
  if (clean === "/id" || clean === "/en") return "/";
  if (clean.startsWith("/id/")) return clean.slice(3);
  if (clean.startsWith("/en/")) return clean.slice(3);
  return clean;
}

function formatSlugLabel(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function resolveRouteInfo(
  rawHref: string,
  locale: string
): { title: string; description: string; normalizedPath: string } {
  const isId = locale === "id";
  const normalizedPath = stripLocalePrefix(rawHref);
  const found = ROUTE_META.find((entry) => entry.match(normalizedPath));

  if (found) {
    let title = isId ? found.meta.titleId : found.meta.titleEn;
    if (normalizedPath.startsWith("/skill/") || normalizedPath.startsWith("/chat/")) {
      const slug = normalizedPath.split("/")[2];
      if (slug) {
        title = `${title} · ${formatSlugLabel(decodeURIComponent(slug))}`;
      }
    }
    return {
      title,
      description: isId ? found.meta.descId : found.meta.descEn,
      normalizedPath,
    };
  }

  return {
    title: isId ? "Memuat Halaman" : "Loading Page",
    description: isId
      ? "Sedang menyiapkan konten tujuan Anda..."
      : "Preparing your destination page...",
    normalizedPath,
  };
}

interface RouteTransitionContextValue {
  startRouteTransition: (targetPath: string) => void;
  stopRouteTransition: () => void;
  brand: BrandSettings | null;
}

const RouteTransitionContext = createContext<RouteTransitionContextValue>({
  startRouteTransition: () => {},
  stopRouteTransition: () => {},
  brand: null,
});

export function useRouteTransition() {
  return useContext(RouteTransitionContext);
}

function RouteChangeWatcher({ onRouteSettled }: { onRouteSettled: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? "";

  useEffect(() => {
    onRouteSettled();
  }, [pathname, searchKey, onRouteSettled]);

  return null;
}

export function RouteTransitionProvider({
  initialBrand,
  children,
}: {
  initialBrand: BrandSettings;
  children: React.ReactNode;
}) {
  const locale = useLocale();
  const currentPathname = usePathname();
  const isId = locale === "id";

  const [brand, setBrand] = useState<BrandSettings>(initialBrand);
  const [pendingTarget, setPendingTarget] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent<BrandSettings>).detail;
      if (detail?.brandTitle) setBrand(detail);
    };
    window.addEventListener(BRAND_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(BRAND_UPDATED_EVENT, onUpdate);
  }, []);

  const stopRouteTransition = useCallback(() => {
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    setPendingTarget(null);
  }, []);

  const startRouteTransition = useCallback(
    (targetPath: string) => {
      const info = resolveRouteInfo(targetPath, locale);
      const currentNorm = stripLocalePrefix(currentPathname || "/");
      if (info.normalizedPath === currentNorm && !targetPath.includes("?")) {
        return;
      }

      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
      }
      setPendingTarget({ title: info.title, description: info.description });
      safetyTimerRef.current = setTimeout(() => {
        setPendingTarget(null);
      }, 8000);
    },
    [currentPathname, locale]
  );

  // Capture clicks on any internal <Link> / <a> so feedback is 0ms on tap/click
  useEffect(() => {
    const handleClickCapture = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const targetAttr = anchor.getAttribute("target");
      if (targetAttr && targetAttr !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") ||
        rawHref.startsWith("javascript:")
      ) {
        return;
      }

      try {
        const url = new URL(anchor.href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        const currentFull = `${window.location.pathname}${window.location.search}`;
        const nextFull = `${url.pathname}${url.search}`;
        if (currentFull === nextFull) return;

        startRouteTransition(`${url.pathname}${url.search}`);
      } catch {
        // Ignore malformed URLs
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stopRouteTransition();
      }
    };

    document.addEventListener("click", handleClickCapture, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleClickCapture, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [startRouteTransition, stopRouteTransition]);

  useEffect(() => {
    return () => {
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
  }, []);

  return (
    <RouteTransitionContext.Provider
      value={{ startRouteTransition, stopRouteTransition, brand }}
    >
      <Suspense fallback={null}>
        <RouteChangeWatcher onRouteSettled={stopRouteTransition} />
      </Suspense>

      {children}

      {pendingTarget && (
        <div
          role="status"
          aria-live="polite"
          aria-label={pendingTarget.title}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-background/82 px-4 backdrop-blur-md"
        >
          {/* Top indeterminate progress hairline */}
          <div className="pointer-events-none fixed inset-x-0 top-0 h-0.5 overflow-hidden bg-border/60">
            <div className="route-loader-sweep h-full w-1/3 bg-[var(--phase-0-accent)]" />
          </div>

          <div className="w-full max-w-sm rounded-[16px] border border-[var(--phase-0-border)] bg-card p-6 shadow-2xl">
            <div className="flex items-center gap-3.5">
              {brand.logoMode === "image" && brand.logoUrl ? (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--node-surface)]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- admin-provided logo on any domain */}
                  <img
                    src={brand.logoUrl}
                    alt={brand.brandTitle}
                    className="h-full w-full object-contain p-1"
                  />
                </div>
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
                  <BrandIconGlyph iconKey={brand.logoIcon} className="h-6 w-6" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-muted-foreground">
                  {brand.brandTitle}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--phase-0-accent)]"
                    aria-hidden="true"
                  />
                  <span className="truncate">{pendingTarget.title}</span>
                </div>
              </div>
            </div>

            <p className="mt-3.5 text-xs leading-relaxed text-muted-foreground">
              {pendingTarget.description}
            </p>

            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div className="route-loader-sweep h-full w-2/5 rounded-full bg-[var(--phase-0-accent)]" />
            </div>

            <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{isId ? "Sedang memproses halaman..." : "Loading destination..."}</span>
              <button
                type="button"
                onClick={stopRouteTransition}
                className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {isId ? "Tutup" : "Dismiss"}
              </button>
            </div>
          </div>
        </div>
      )}
    </RouteTransitionContext.Provider>
  );
}
