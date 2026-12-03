"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Link, usePathname } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, Network, Trophy, Sparkles } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { LanguageSwitcher } from "./language-switcher";
import { HelpButton } from "./help-button";
import { LoginButton } from "./auth/login-button";

const subscribeNoop = () => () => {};

export function NavLinks() {
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const t = useTranslations("nav");
  const locale = useLocale();
  const isId = locale === "id";
  const pathname = usePathname();

  const isSchedule = pathname === "/" || pathname === "/schedule";
  const isTree = pathname === "/tree" || pathname.startsWith("/skill/");
  const isLeaderboard = pathname === "/leaderboard";
  const isPricing = pathname === "/pricing";

  const linkCls = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] px-2 py-1.5 font-medium transition-colors active:scale-[0.98] lg:px-2.5 ${
      active
        ? "bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
    }`;

  const mobileTabCls = (active: boolean) =>
    `flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10.5px] font-semibold transition-colors active:scale-95 ${
      active ? "text-[var(--phase-0-accent)]" : "text-muted-foreground"
    }`;

  return (
    <>
      {/* Top Navbar Controls — Uncluttered on Mobile, Single-Line on Tablet, Full Suite on Desktop */}
      <div className="flex shrink-0 items-center gap-1 text-xs sm:gap-1.5 lg:gap-2 lg:text-sm">
        <div className="hidden items-center gap-1 md:flex">
          <Link href="/" className={linkCls(isSchedule)}>
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">{isId ? "Jadwal" : "Schedule"}</span>
            <span className="hidden lg:inline">{t("schedule")}</span>
          </Link>
          <Link href="/tree" className={linkCls(isTree)} data-onboarding="nav-tree">
            <Network className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">{isId ? "Skill" : "Skills"}</span>
            <span className="hidden lg:inline">{t("skillTree")}</span>
          </Link>
          <Link href="/leaderboard" className={linkCls(isLeaderboard)}>
            <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{isId ? "Liga" : t("leaderboard")}</span>
          </Link>
          <Link
            href="/pricing"
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border px-2 py-1.5 font-semibold transition-colors active:scale-[0.98] lg:px-2.5 ${
              isPricing
                ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]"
                : "border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/70 text-[var(--phase-0-accent)] hover:bg-[var(--phase-0-tint)]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">{isId ? "Pro" : "Pro"}</span>
            <span className="hidden lg:inline">{isId ? "Paket Pro" : "Pricing"}</span>
          </Link>
          <div className="mx-0.5 h-4 w-px bg-border lg:mx-1" />
        </div>

        <ThemeToggle />
        <LanguageSwitcher />
        <span className="hidden sm:inline-flex">
          <HelpButton />
        </span>
        <div className="hidden h-4 w-px bg-border sm:block" />
        <LoginButton />
      </div>

      {/* Tactile Mobile Bottom Navigation Bar (44px+ WCAG touch targets, safe-area aware).
          Portaled to <body>: the header's backdrop-filter would otherwise become the containing
          block for this fixed element and pin it over the header instead of the screen bottom. */}
      {isClient &&
        createPortal(
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-50 flex border-t border-border bg-background/95 px-2 backdrop-blur-xl md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <Link href="/" className={mobileTabCls(isSchedule)}>
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
          <span>{isId ? "Jadwal" : "Schedule"}</span>
        </Link>
        <Link href="/tree" className={mobileTabCls(isTree)} data-onboarding="nav-tree">
          <Network className="h-5 w-5" aria-hidden="true" />
          <span>{isId ? "Skill" : "Skills"}</span>
        </Link>
        <Link href="/leaderboard" className={mobileTabCls(isLeaderboard)}>
          <Trophy className="h-5 w-5" aria-hidden="true" />
          <span>{isId ? "Liga" : "Leagues"}</span>
        </Link>
        <Link href="/pricing" className={mobileTabCls(isPricing)}>
          <Sparkles className="h-5 w-5" aria-hidden="true" />
          <span>{isId ? "Paket Pro" : "Pro"}</span>
        </Link>
      </nav>,
          document.body
        )}
    </>
  );
}
