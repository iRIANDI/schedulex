"use client";

import { useLocale } from "next-intl";
import { BrandIconGlyph } from "@/components/brand-logo";
import { useRouteTransition } from "@/components/route-transition-loader";

export default function LocaleLoading() {
  const isId = useLocale() === "id";
  const { brand } = useRouteTransition();

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[calc(100vh-64px)] items-center justify-center bg-background px-4"
    >
      <div className="w-full max-w-sm rounded-[16px] border border-[var(--phase-0-border)] bg-card p-6 shadow-lg">
        <div className="flex items-center gap-3.5">
          {brand?.logoMode === "image" && brand.logoUrl ? (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--node-surface)]">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin-provided logo on any domain */}
              <img src={brand.logoUrl} alt={brand.brandTitle} className="h-full w-full object-contain p-1" />
            </div>
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
              <BrandIconGlyph iconKey={brand?.logoIcon ?? "network"} className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-foreground">{brand?.brandTitle ?? "Human Skill Tree"}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isId ? "Menyiapkan halaman & data pembelajaran..." : "Preparing page & learning workspace..."}
            </p>
          </div>
        </div>
        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div className="route-loader-sweep h-full w-2/5 rounded-full bg-[var(--phase-0-accent)]" />
        </div>
      </div>
    </div>
  );
}
