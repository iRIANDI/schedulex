"use client";

import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Network, CalendarDays, ArrowUpRight, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export function HeroSection() {
  const t = useTranslations("landing");

  return (
    <section className="relative mx-auto flex max-w-5xl flex-col items-center justify-center px-4 pt-16 pb-12 text-center sm:pt-24">
      {/* Crisp Editorial Kicker */}
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3.5 py-1 text-xs font-medium text-[var(--phase-0-accent)]">
        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("badge")}</span>
      </div>

      <h1 className="max-w-4xl text-4xl font-bold tracking-[-0.03em] text-foreground sm:text-6xl lg:text-[64px] lg:leading-[1.06]">
        {t("heroTitle")}{" "}
        <span className="text-[var(--phase-0-accent)]">
          {t("heroHighlight")}
        </span>
      </h1>

      <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
        {t("heroSubtitle")}
      </p>

      <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
        <Link href="/tree" data-onboarding="explore-cta">
          <Button
            size="lg"
            className="h-11 rounded-[9px] bg-[var(--phase-0-accent)] px-6 text-sm font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
          >
            <Network className="mr-2 h-4 w-4" aria-hidden="true" />
            {t("exploreCTA")}
          </Button>
        </Link>

        <Link href="/schedule">
          <Button
            size="lg"
            variant="outline"
            className="h-11 rounded-[9px] border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-5 text-sm font-semibold text-[var(--phase-0-accent)] transition-colors hover:bg-accent"
          >
            <CalendarDays className="mr-2 h-4 w-4" aria-hidden="true" />
            {t("scheduleCTA")}
          </Button>
        </Link>

        <a
          href="https://github.com/24kchengYe/human-skill-tree-app"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Button
            size="lg"
            variant="outline"
            className="h-11 rounded-[9px] border-[var(--node-border)] bg-[var(--node-surface)] px-5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            GitHub
            <ArrowUpRight className="ml-1.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </Button>
        </a>
      </div>
    </section>
  );
}
