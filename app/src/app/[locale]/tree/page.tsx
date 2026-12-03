"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useTranslations, useLocale } from "next-intl";
import { Search, LayoutGrid, Network, CalendarDays, X } from "lucide-react";
import { SkillListView } from "@/components/skill-tree/skill-list-view";
import { ReviewReminder } from "@/components/review-reminder";
import { StreakBar } from "@/components/ui/streak-bar";
import { getSkillIndex } from "@/lib/skills-index";
import { PHASES } from "@/lib/constants";
import { Link, useRouter } from "@/i18n/navigation";
import { useRouteTransition } from "@/components/route-transition-loader";

// Lazy-load ReactFlow canvas so @xyflow/react CSS is never preloaded unused on /admin or mobile list views
const SkillTreeCanvas = dynamic(
  () => import("@/components/skill-tree/skill-tree-canvas").then((m) => m.SkillTreeCanvas),
  { ssr: false }
);

export default function TreePage() {
  const [isMobile, setIsMobile] = useState(false);
  const [viewMode, setViewMode] = useState<"diagram" | "list">("diagram");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const t = useTranslations("tree");
  const tNav = useTranslations("nav");
  const locale = useLocale();
  const router = useRouter();
  const { startRouteTransition } = useRouteTransition();

  const skills = getSkillIndex(locale);
  const filteredSkills = searchQuery
    ? skills.filter(
        (s) =>
          s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.slug.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : [];

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  if (isMobile || viewMode === "list") {
    return (
      <div className="min-h-[calc(100vh-64px)] bg-background pb-10">
        <div className="mx-auto max-w-5xl px-4 pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StreakBar />
            <div className="flex items-center gap-2">
              {!isMobile && (
                <button
                  type="button"
                  onClick={() => setViewMode("diagram")}
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Network className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("diagramView")}
                </button>
              )}
              <Link
                href="/schedule"
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {tNav("schedule")}
              </Link>
            </div>
          </div>
          <ReviewReminder />

          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="w-full rounded-[10px] border border-border bg-card py-2.5 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground"
            />
          </div>
          {searchQuery && (
            <div className="rounded-[10px] border border-border bg-card overflow-hidden">
              <div className="max-h-60 overflow-y-auto divide-y divide-border/60">
                {filteredSkills.map((skill) => {
                  const phase = PHASES[skill.phase] || PHASES[0];
                  return (
                    <button
                      key={skill.slug}
                      type="button"
                      onClick={() => {
                        startRouteTransition(`/skill/${skill.slug}`);
                        router.push(`/skill/${skill.slug}`);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-accent"
                    >
                      <span className="font-medium">{skill.title}</span>
                      <span
                        className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]"
                        style={{
                          backgroundColor: phase.tintVar,
                          borderColor: phase.borderVar,
                          color: phase.accentVar,
                        }}
                      >
                        {phase.shortCode}
                      </span>
                    </button>
                  );
                })}
                {filteredSkills.length === 0 && (
                  <p className="px-4 py-3 text-sm text-muted-foreground">{t("noSkillsFound")}</p>
                )}
              </div>
            </div>
          )}
        </div>
        <SkillListView />
      </div>
    );
  }

  return (
    <div className="relative h-[calc(100vh-64px)]">
      <SkillTreeCanvas />

      {/* Top-Left Telemetry */}
      <div className="absolute top-4 left-4 z-10 flex items-center gap-2">
        <StreakBar />
      </div>

      {/* Top-Center Review Reminder (pointer-events-none wrapper so canvas stays draggable) */}
      <div className="pointer-events-none absolute top-4 left-1/2 z-10 w-full max-w-md -translate-x-1/2 px-4">
        <ReviewReminder />
      </div>

      {/* Top-Right Architectural Toolbar */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <Link
          href="/schedule"
          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--node-border)] bg-[var(--node-surface)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        >
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {tNav("schedule")}
        </Link>

        <button
          type="button"
          onClick={() => setViewMode("list")}
          aria-label="Switch to List View"
          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--node-border)] bg-[var(--node-surface)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        >
          <LayoutGrid className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {t("listView")}
        </button>

        {searchOpen ? (
          <div className="w-72 rounded-[10px] border border-[var(--node-border)] bg-[var(--node-surface)]">
            <div className="flex items-center border-b border-border px-3">
              <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="w-full bg-transparent px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setSearchOpen(false);
                    setSearchQuery("");
                  }
                }}
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery("");
                }}
                className="p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-border/60">
              {filteredSkills.map((skill) => {
                const phase = PHASES[skill.phase] || PHASES[0];
                return (
                  <button
                    key={skill.slug}
                    type="button"
                    onClick={() => {
                        startRouteTransition(`/skill/${skill.slug}`);
                        router.push(`/skill/${skill.slug}`);
                      }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
                  >
                    <span className="truncate font-medium">{skill.title}</span>
                    <span
                      className="shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]"
                      style={{
                        backgroundColor: phase.tintVar,
                        borderColor: phase.borderVar,
                        color: phase.accentVar,
                      }}
                    >
                      {phase.shortCode}
                    </span>
                  </button>
                );
              })}
              {filteredSkills.length === 0 && searchQuery && (
                <p className="px-3 py-3 text-xs text-muted-foreground">{t("noSkillsFound")}</p>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            aria-label={t("searchPlaceholder")}
            onClick={() => setSearchOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--node-border)] bg-[var(--node-surface)] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
