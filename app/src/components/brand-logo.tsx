"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Network,
  Sparkles,
  Brain,
  Compass,
  GraduationCap,
  Rocket,
  ShieldCheck,
  Layers,
} from "lucide-react";
import type { BrandIconKey, BrandSettings } from "@/lib/brand-settings-store";

export const BRAND_UPDATED_EVENT = "schedulex:brand-updated";

export function dispatchBrandUpdated(settings: BrandSettings) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(BRAND_UPDATED_EVENT, { detail: settings }));
  }
}

export function BrandIconGlyph({
  iconKey,
  className = "h-4 w-4",
}: {
  iconKey: BrandIconKey;
  className?: string;
}) {
  switch (iconKey) {
    case "sparkles":
      return <Sparkles className={className} strokeWidth={2} aria-hidden="true" />;
    case "brain":
      return <Brain className={className} strokeWidth={2} aria-hidden="true" />;
    case "compass":
      return <Compass className={className} strokeWidth={2} aria-hidden="true" />;
    case "graduation":
      return <GraduationCap className={className} strokeWidth={2} aria-hidden="true" />;
    case "rocket":
      return <Rocket className={className} strokeWidth={2} aria-hidden="true" />;
    case "shield":
      return <ShieldCheck className={className} strokeWidth={2} aria-hidden="true" />;
    case "layers":
      return <Layers className={className} strokeWidth={2} aria-hidden="true" />;
    default:
      return <Network className={className} strokeWidth={2} aria-hidden="true" />;
  }
}

export function BrandLogo({
  locale,
  initialBrand,
}: {
  locale: string;
  initialBrand: BrandSettings;
}) {
  const [brand, setBrand] = useState<BrandSettings>(initialBrand);

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent<BrandSettings>).detail;
      if (detail?.brandTitle) setBrand(detail);
    };
    window.addEventListener(BRAND_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(BRAND_UPDATED_EVENT, onUpdate);
  }, []);

  return (
    <Link
      href={`/${locale}`}
      className="group flex shrink-0 items-center gap-2 font-semibold text-foreground transition-opacity hover:opacity-90 sm:gap-2.5"
    >
      {brand.logoMode === "image" && brand.logoUrl ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[8px] border border-[var(--node-border)] bg-[var(--node-surface)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin-provided logo URL/data URI */}
          <img
            src={brand.logoUrl}
            alt={brand.brandTitle}
            className="h-full w-full object-contain p-0.5"
          />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)] transition-transform duration-200 ease-out group-hover:scale-105"
        >
          <BrandIconGlyph iconKey={brand.logoIcon} className="h-4 w-4" />
        </span>
      )}
      <span className="wordmark truncate text-sm font-bold tracking-[-0.02em] sm:text-base">
        {brand.brandTitle}
      </span>
    </Link>
  );
}
