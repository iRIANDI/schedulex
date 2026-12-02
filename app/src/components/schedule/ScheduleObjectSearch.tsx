"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Search, Plus, ArrowUpRight } from "lucide-react";
import type {
  CatalogObjectKind,
  ResolvedCatalogObject,
  ScheduleCatalogObject,
  ScheduleCategory,
} from "@/types/schedule";
import { resolveCatalogObjectForAge } from "@/lib/age-progression";
import { createCustomCatalogObject } from "@/lib/catalog-builder";
import { saveCustomCatalogOfflineFirst, searchCatalogHybrid } from "@/lib/schedule-sync";
import { PHASES } from "@/lib/constants";

interface ScheduleObjectSearchProps {
  learnerAge: number;
  userId?: string | null;
  selectedId?: string | null;
  onSelect: (resolved: ResolvedCatalogObject) => void;
  onCustomCreated?: (item: ScheduleCatalogObject) => void;
}

const CATEGORIES: ScheduleCategory[] = [
  "learning_meta",
  "ai_tech",
  "finance_biz",
  "communication",
  "math",
  "music",
  "sports",
  "wellness",
  "school",
  "sabbath",
  "play",
  "rest",
];

const KINDS: Array<CatalogObjectKind | "all"> = [
  "all",
  "skill",
  "age_milestone",
  "module",
  "methodology",
  "custom",
];

const QUICK_SEARCH_CHIPS: { label: string; term: string }[] = [
  { label: "Active Recall", term: "active recall" },
  { label: "AI & Python", term: "python" },
  { label: "Finance & Biz", term: "finance" },
  { label: "Storytelling", term: "storytelling" },
  { label: "Negotiation", term: "negotiation" },
  { label: "SCAMPER", term: "scamper" },
  { label: "Badminton/Swim", term: "badminton" },
  { label: "Piano", term: "piano" },
  { label: "Math", term: "math" },
];

export function ScheduleObjectSearch({
  learnerAge,
  userId,
  selectedId,
  onSelect,
  onCustomCreated,
}: ScheduleObjectSearchProps) {
  const t = useTranslations("schedule");
  const tTree = useTranslations("tree");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [includeAllAges, setIncludeAllAges] = useState(false);
  const [phaseFilter, setPhaseFilter] = useState<number | null>(null);
  const [kindFilter, setKindFilter] = useState<CatalogObjectKind | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<ScheduleCategory | "all">("all");
  const [items, setItems] = useState<ScheduleCatalogObject[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalEstimate, setTotalEstimate] = useState(0);
  const [sourceLabel, setSourceLabel] = useState<string>("indexeddb");
  const [loading, setLoading] = useState(false);

  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customSummary, setCustomSummary] = useState("");
  const [customCategory, setCustomCategory] = useState<ScheduleCategory>("learning_meta");
  const [customDuration, setCustomDuration] = useState(30);
  const [customMinAge, setCustomMinAge] = useState(6);
  const [customMaxAge, setCustomMaxAge] = useState(99);
  const [customTags, setCustomTags] = useState("");

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runSearch = async (cursor: string | null = null, append: boolean = false) => {
    setLoading(true);
    try {
      const page = await searchCatalogHybrid({
        query,
        age: learnerAge,
        includeAllAges,
        phase: phaseFilter,
        objectKind: kindFilter,
        category: categoryFilter,
        cursor,
        limit: 25,
      });
      setItems((prev) => {
        if (!append) return page.items;
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...page.items.filter((x) => !seen.has(x.id))];
      });
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setTotalEstimate(page.totalMatchedEstimate);
      setSourceLabel(page.source);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void runSearch(null, false);
    }, 140);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, learnerAge, includeAllAges, phaseFilter, kindFilter, categoryFilter]);

  const handleCreateCustom = async () => {
    if (!customTitle.trim()) return;
    const parsedTags = customTags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const customObj = createCustomCatalogObject({
      title: customTitle,
      summary: customSummary,
      category: customCategory,
      defaultDurationMin: customDuration,
      minAge: Math.min(customMinAge, customMaxAge),
      maxAge: Math.max(customMinAge, customMaxAge),
      tags: parsedTags,
    });
    await saveCustomCatalogOfflineFirst(customObj, userId);
    onCustomCreated?.(customObj);
    setCustomTitle("");
    setCustomSummary("");
    setCustomTags("");
    setShowCustomForm(false);
    onSelect(resolveCatalogObjectForAge(customObj, learnerAge, locale));
    void runSearch(null, false);
  };

  return (
    <div className="space-y-3 rounded-[10px] border border-border bg-secondary/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Search className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {t("searchHeader", { age: learnerAge })}
        </span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-muted-foreground">
            {hasMore ? `${items.length}+` : totalEstimate} · {sourceLabel}
          </span>
          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-[7px] border border-border bg-[var(--node-surface)] px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            {showCustomForm ? t("closeBtn") : t("customObjectBtn")}
          </button>
        </div>
      </div>

      {showCustomForm && (
        <div className="space-y-2 rounded-[8px] border border-border bg-[var(--node-surface)] p-3">
          <p className="text-xs font-semibold text-foreground">
            {t("customObjectTitle")}
          </p>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder={t("customTitlePlaceholder")}
            className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
          <input
            type="text"
            value={customSummary}
            onChange={(e) => setCustomSummary(e.target.value)}
            placeholder={t("customSummaryPlaceholder")}
            className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <select
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value as ScheduleCategory)}
              className="col-span-2 rounded-[7px] border border-border bg-background px-2 py-1.5 text-xs text-foreground"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`cat_${c}`)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={5}
              max={300}
              step={5}
              value={customDuration}
              onChange={(e) => setCustomDuration(Number(e.target.value) || 30)}
              className="rounded-[7px] border border-border bg-background px-2 py-1.5 text-xs text-foreground"
              aria-label="Duration minutes"
            />
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={4}
                max={99}
                value={customMinAge}
                onChange={(e) => setCustomMinAge(Number(e.target.value) || 6)}
                className="w-full rounded-[7px] border border-border bg-background px-1.5 py-1.5 text-xs text-foreground"
                aria-label="Min age"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <input
                type="number"
                min={4}
                max={99}
                value={customMaxAge}
                onChange={(e) => setCustomMaxAge(Number(e.target.value) || 99)}
                className="w-full rounded-[7px] border border-border bg-background px-1.5 py-1.5 text-xs text-foreground"
                aria-label="Max age"
              />
            </div>
          </div>
          <input
            type="text"
            value={customTags}
            onChange={(e) => setCustomTags(e.target.value)}
            placeholder={t("customTagsPlaceholder")}
            className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
          <button
            type="button"
            onClick={handleCreateCustom}
            className="w-full rounded-[7px] bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            {t("customSaveSelect")}
          </button>
        </div>
      )}

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("searchInputPlaceholder")}
        className="w-full rounded-[8px] border border-border bg-[var(--node-surface)] px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
      />

      <div className="flex flex-wrap gap-1.5">
        {QUICK_SEARCH_CHIPS.map((chip) => {
          const active = query.trim().toLowerCase() === chip.term;
          return (
            <button
              key={chip.term}
              type="button"
              onClick={() => setQuery(active ? "" : chip.term)}
              className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-[var(--node-surface)] text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={phaseFilter === null ? "all" : String(phaseFilter)}
          onChange={(e) =>
            setPhaseFilter(e.target.value === "all" ? null : Number(e.target.value))
          }
          className="rounded-[7px] border border-border bg-[var(--node-surface)] px-2 py-1 text-xs text-foreground"
        >
          <option value="all">{t("allPhases")}</option>
          {PHASES.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.shortCode}: {tTree(`phase${p.id}`)}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(e.target.value as ScheduleCategory | "all")
          }
          className="rounded-[7px] border border-border bg-[var(--node-surface)] px-2 py-1 text-xs text-foreground"
        >
          <option value="all">{t("allCategories")}</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`cat_${c}`)}
            </option>
          ))}
        </select>

        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as CatalogObjectKind | "all")}
          className="rounded-[7px] border border-border bg-[var(--node-surface)] px-2 py-1 text-xs text-foreground"
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kind_${k}`)}
            </option>
          ))}
        </select>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={includeAllAges}
            onChange={(e) => setIncludeAllAges(e.target.checked)}
          />
          {t("allAges")}
        </label>
      </div>

      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
        {loading && items.length === 0 && (
          <p className="py-3 text-center text-xs text-muted-foreground">
            {t("searchingIndex")}
          </p>
        )}
        {!loading && items.length === 0 && (
          <p className="py-3 text-center text-xs text-muted-foreground">
            {t("noMatches")}
          </p>
        )}
        {items.map((item) => {
          const resolved = resolveCatalogObjectForAge(item, learnerAge, locale);
          const isSelected = selectedId === item.id;
          const phaseInfo = PHASES[item.phase] || PHASES[0];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(resolved)}
              className={`flex w-full overflow-hidden rounded-[8px] border text-left transition-colors ${
                isSelected
                  ? "border-primary bg-accent"
                  : "border-border bg-[var(--node-surface)] hover:bg-accent/60"
              }`}
            >
              <div
                aria-hidden="true"
                className="w-[3px] shrink-0"
                style={{ backgroundColor: phaseInfo.accentVar }}
              />
              <div className="min-w-0 flex-1 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-foreground">
                    {item.title}
                  </span>
                  <span className="shrink-0 rounded-[4px] bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {phaseInfo.shortCode} · {resolved.recommendedDurationMin}m
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {resolved.adaptedGuidance}
                </p>
                {resolved.nextAgePreview && (
                  <p className="mt-1 inline-flex line-clamp-1 items-center gap-1 text-[11px] font-medium text-[var(--phase-0-accent)]">
                    <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {resolved.nextAgePreview}
                  </p>
                )}
              </div>
            </button>
          );
        })}

        {hasMore && nextCursor && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void runSearch(nextCursor, true)}
            className="w-full rounded-[8px] border border-dashed border-border py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {loading ? "..." : t("loadMoreCursor")}
          </button>
        )}
      </div>
    </div>
  );
}
