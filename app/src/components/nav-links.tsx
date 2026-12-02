"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, Network, Trophy } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { LanguageSwitcher } from "./language-switcher";
import { HelpButton } from "./help-button";
import { LoginButton } from "./auth/login-button";

export function NavLinks() {
  const t = useTranslations("nav");
  const pathname = usePathname();

  const isSchedule = pathname === "/" || pathname === "/schedule";
  const isTree = pathname === "/tree" || pathname.startsWith("/skill/");
  const isLeaderboard = pathname === "/leaderboard";

  const linkCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 font-medium transition-colors ${
      active
        ? "bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
    }`;

  return (
    <div className="flex items-center gap-1.5 text-xs sm:gap-2.5 sm:text-sm">
      <Link href="/" className={linkCls(isSchedule)}>
        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("schedule")}</span>
      </Link>
      <Link href="/tree" className={linkCls(isTree)}>
        <Network className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("skillTree")}</span>
      </Link>
      <Link href="/leaderboard" className={`hidden sm:inline-flex ${linkCls(isLeaderboard)}`}>
        <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("leaderboard")}</span>
      </Link>
      <div className="h-4 w-px bg-border" />
      <ThemeToggle />
      <LanguageSwitcher />
      <HelpButton />
      <div className="hidden h-4 w-px bg-border sm:block" />
      <LoginButton />
    </div>
  );
}
