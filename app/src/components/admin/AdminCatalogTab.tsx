"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  Languages,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { ActionButton } from "@/components/ui/action-button";
import type { ToastKind } from "@/components/ui/toast";
import { animateSurfaceEntrance } from "@/lib/motion";
import { ultimateGlobalCatalogSeed } from "@/lib/ultimate-global-catalog-seed";
import { autoTranslateTier1, registerBilingualTitle } from "@/lib/bilingual-translate";
import type { ScheduleCategory } from "@/types/schedule";
import {
  ADMIN_CATALOG_CATEGORIES,
  CORE_SKILL_TREE_COUNT,
  type AdminCatalogRow,
  type AdminOverviewQueryOpts,
  type SeedTelemetryResult,
} from "./admin-types";

interface AdminCatalogTabProps {
  catalogItems: AdminCatalogRow[];
  setCatalogItems: React.Dispatch<React.SetStateAction<AdminCatalogRow[]>>;
  catalogHasMore: boolean;
  catalogNextCursor: string | null;
  totalCatalogCount: number;
  onDecrementCatalogStat: () => void;
  busy: boolean;
  onLoadOverview: (opts?: AdminOverviewQueryOpts) => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string, kind?: ToastKind) => void;
}

export function AdminCatalogTab({
  catalogItems,
  setCatalogItems,
  catalogHasMore,
  catalogNextCursor,
  totalCatalogCount,
  onDecrementCatalogStat,
  busy,
  onLoadOverview,
  onError,
  onNotice,
}: AdminCatalogTabProps) {
  const t = useTranslations("admin");
  const tSched = useTranslations("schedule");

  const seedResultRef = useRef<HTMLDivElement>(null);
  const catalogSearchRef = useRef("");
  const catalogCategoryRef = useRef("");

  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState("");
  const [deletingCatalogId, setDeletingCatalogId] = useState<string | null>(null);

  const [selectedSeedCats, setSelectedSeedCats] = useState<ScheduleCategory[]>([]);
  const [seedingMode, setSeedingMode] = useState<"ultimate" | "all" | null>(null);
  const [seedResult, setSeedResult] = useState<SeedTelemetryResult | null>(null);

  const [creatingCat, setCreatingCat] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [catTitleId, setCatTitleId] = useState("");
  const [catTitleEn, setCatTitleEn] = useState("");
  const [catSummary, setCatSummary] = useState("");
  const [catCategory, setCatCategory] = useState<ScheduleCategory>("sports");
  const [catPhase, setCatPhase] = useState(6);
  const [catDuration, setCatDuration] = useState(60);
  const [catMinAge, setCatMinAge] = useState(6);
  const [catMaxAge, setCatMaxAge] = useState(99);
  const [catSabbathAllowed, setCatSabbathAllowed] = useState(false);
  const [catTags, setCatTags] = useState("");

  useEffect(() => {
    if (seedResult) animateSurfaceEntrance(seedResultRef.current);
  }, [seedResult]);

  const ultimateCountsByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of ultimateGlobalCatalogSeed) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, []);

  const selectedUltimateCount = useMemo(() => {
    if (selectedSeedCats.length === 0) return ultimateGlobalCatalogSeed.length;
    const set = new Set(selectedSeedCats);
    return ultimateGlobalCatalogSeed.filter((i) => set.has(i.category)).length;
  }, [selectedSeedCats]);

  const masterTotalCount = CORE_SKILL_TREE_COUNT + ultimateGlobalCatalogSeed.length;

  const toggleSeedCategory = (cat: ScheduleCategory) => {
    setSelectedSeedCats((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleRunUltimateSeed = async (mode: "ultimate" | "all") => {
    if (seedingMode) return;
    setSeedingMode(mode);
    onError("");
    onNotice("");
    try {
      const res = await fetch("/api/admin/seed-catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          categories: selectedSeedCats.length > 0 ? selectedSeedCats : undefined,
        }),
      });
      const json = (await res.json()) as SeedTelemetryResult & { ok?: boolean; error?: string };
      if (!res.ok) {
        onError(json.error || `Seed HTTP ${res.status}`);
        return;
      }
      setSeedResult(json);
      onNotice(
        t("seedSuccessSummary", {
          upserted: json.upserted,
          total: json.totalCatalogInDb,
          ms: json.durationMs,
        }),
        "synced"
      );
      setCatalogSearch("");
      setCatalogCategoryFilter("");
      catalogSearchRef.current = "";
      catalogCategoryRef.current = "";
      await onLoadOverview({ catalogSearch: "", catalogCategory: "" });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed executing Ultimate Seeder");
    } finally {
      setSeedingMode(null);
    }
  };

  const handleAutoTranslate = async (direction?: "id-to-en" | "en-to-id") => {
    if (translating) return;
    const idVal = catTitleId.trim();
    const enVal = catTitleEn.trim();
    const dir =
      direction ??
      (idVal && !enVal ? "id-to-en" : enVal && !idVal ? "en-to-id" : idVal ? "id-to-en" : null);
    if (!dir) return;

    setTranslating(true);
    try {
      if (dir === "id-to-en" && idVal) {
        const res = await autoTranslateTier1(idVal, "id", "en");
        if (res.translated) setCatTitleEn(res.translated);
      } else if (dir === "en-to-id" && enVal) {
        const res = await autoTranslateTier1(enVal, "en", "id");
        if (res.translated) setCatTitleId(res.translated);
      }
    } finally {
      setTranslating(false);
    }
  };

  const handleCreateGlobalCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!catTitleId.trim() && !catTitleEn.trim()) || creatingCat) return;
    setCreatingCat(true);
    onError("");
    try {
      let finalId = catTitleId.trim();
      let finalEn = catTitleEn.trim();
      if (finalId && !finalEn) {
        const auto = await autoTranslateTier1(finalId, "id", "en");
        finalEn = auto.translated || finalId;
      } else if (finalEn && !finalId) {
        const auto = await autoTranslateTier1(finalEn, "en", "id");
        finalId = auto.translated || finalEn;
      }

      const res = await fetch("/api/admin/overview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titleId: finalId,
          titleEn: finalEn,
          summary: catSummary.trim(),
          category: catCategory,
          phase: catPhase,
          minAge: catMinAge,
          maxAge: catMaxAge,
          defaultDurationMin: catDuration,
          sabbathAllowed: catSabbathAllowed,
          tags: catTags
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        item?: AdminCatalogRow;
        error?: string;
      };
      if (!res.ok) {
        onError(json.error || "Failed creating catalog object");
        return;
      }
      registerBilingualTitle(finalId, finalEn);
      setCatTitleId("");
      setCatTitleEn("");
      setCatSummary("");
      setCatTags("");
      onNotice(
        `${t("catalogCreated")}: ${finalId} / ${finalEn} (${json.item?.id.slice(0, 10)}…)`,
        "created"
      );
      await onLoadOverview();
    } finally {
      setCreatingCat(false);
    }
  };

  const handleDeleteCatalog = async (catalogId: string) => {
    if (deletingCatalogId === catalogId) return;
    setDeletingCatalogId(catalogId);
    onError("");
    try {
      const res = await fetch(`/api/admin/overview?catalogId=${encodeURIComponent(catalogId)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        onError(json.error || "Failed deleting catalog object");
        return;
      }
      setCatalogItems((prev) => prev.filter((item) => item.id !== catalogId));
      onDecrementCatalogStat();
      onNotice(`${t("catalogDeleted")} (${catalogId.slice(0, 10)}…)`, "deleted");
    } finally {
      setDeletingCatalogId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* PANEL 1: Ultimate One-Click Global Seeder Studio */}
      <section className="rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-foreground">{t("ultimateSeederTitle")}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("ultimateSeederDesc", {
                  ultimate: ultimateGlobalCatalogSeed.length,
                  core: CORE_SKILL_TREE_COUNT,
                  total: masterTotalCount,
                })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSeedCats([...ADMIN_CATALOG_CATEGORIES])}
              className="cursor-pointer rounded-[6px] border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
            >
              {t("seederSelectAll")}
            </button>
            {selectedSeedCats.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedSeedCats([])}
                className="cursor-pointer rounded-[6px] border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {t("seederClearFilter")}
              </button>
            )}
          </div>
        </div>

        <p className="mt-3 text-[11px] text-muted-foreground">{t("seederFilterHint")}</p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {ADMIN_CATALOG_CATEGORIES.map((cat) => {
            const active = selectedSeedCats.includes(cat);
            const count = ultimateCountsByCategory[cat] ?? 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleSeedCategory(cat)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                    : "border-border bg-secondary/50 text-foreground hover:bg-accent"
                }`}
              >
                <span>{tSched(`cat_${cat}`)}</span>
                <span className="rounded bg-background/80 px-1 py-0.2 font-mono text-[10px] tabular-nums text-muted-foreground">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <ActionButton
            loading={seedingMode === "ultimate"}
            disabled={seedingMode !== null}
            onClick={() => handleRunUltimateSeed("ultimate")}
            icon={<Zap className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t("seedUltimateBtn", { count: selectedUltimateCount })}
          </ActionButton>
          <ActionButton
            loading={seedingMode === "all"}
            disabled={seedingMode !== null}
            onClick={() => handleRunUltimateSeed("all")}
            icon={<Database className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-4 py-2 text-xs font-semibold text-[var(--phase-2-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t("seedAllMasterBtn", { total: masterTotalCount })}
          </ActionButton>
        </div>

        {seedResult && (
          <div
            ref={seedResultRef}
            className="mt-4 rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] p-3.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--phase-2-accent)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("seedSuccessSummary", {
                  upserted: seedResult.upserted,
                  total: seedResult.totalCatalogInDb,
                  ms: seedResult.durationMs,
                })}
              </span>
              <span className="font-mono text-[11px] tabular-nums">ULID · Idempotent UPSERT</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.entries(seedResult.breakdownByCategory).map(([cat, cnt]) => (
                <span
                  key={cat}
                  className="rounded-[5px] border border-border bg-background/90 px-2 py-0.5 font-mono text-[10px] tabular-nums text-foreground"
                >
                  {cat}: +{cnt}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* PANEL 2: Create Single Global Skill / Activity Object (ULID) */}
      <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{t("addGlobalCatalogTitle")}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{t("addGlobalCatalogDesc")}</p>
          </div>
          <ActionButton
            type="button"
            loading={translating}
            disabled={!catTitleId.trim() && !catTitleEn.trim()}
            onClick={() => handleAutoTranslate()}
            icon={<Languages className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-3 py-1.5 text-[11px] font-semibold text-[var(--phase-1-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t("autoTranslateBtn")}
          </ActionButton>
        </div>

        <form onSubmit={handleCreateGlobalCatalog} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                {t("fieldTitleId")}
              </label>
              <input
                type="text"
                value={catTitleId}
                onChange={(e) => setCatTitleId(e.target.value)}
                onBlur={() => {
                  if (catTitleId.trim() && !catTitleEn.trim()) {
                    void handleAutoTranslate("id-to-en");
                  }
                }}
                placeholder="Contoh: Les Berenang, Kelas Robotik"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                {t("fieldTitleEn")}
              </label>
              <input
                type="text"
                value={catTitleEn}
                onChange={(e) => setCatTitleEn(e.target.value)}
                onBlur={() => {
                  if (catTitleEn.trim() && !catTitleId.trim()) {
                    void handleAutoTranslate("en-to-id");
                  }
                }}
                placeholder="Example: Swimming Lesson, Robotics Class"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                {t("colCategory")}
              </label>
              <select
                value={catCategory}
                onChange={(e) => {
                  const nextCat = e.target.value as ScheduleCategory;
                  setCatCategory(nextCat);
                  if (nextCat === "sabbath" || nextCat === "rest") setCatSabbathAllowed(true);
                }}
                className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
              >
                {ADMIN_CATALOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {tSched(`cat_${c}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                {t("fieldPhase")}
              </label>
              <select
                value={catPhase}
                onChange={(e) => setCatPhase(Number(e.target.value))}
                className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 font-mono text-xs text-foreground"
              >
                {[0, 1, 2, 3, 4, 5, 6].map((p) => (
                  <option key={p} value={p}>
                    Phase {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                {t("fieldDurationMin")}
              </label>
              <input
                type="number"
                min={10}
                max={240}
                step={5}
                value={catDuration}
                onChange={(e) => setCatDuration(Number(e.target.value) || 30)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                {t("fieldMinAge")}
              </label>
              <input
                type="number"
                min={4}
                max={99}
                value={catMinAge}
                onChange={(e) => setCatMinAge(Number(e.target.value) || 6)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                {t("fieldMaxAge")}
              </label>
              <input
                type="number"
                min={4}
                max={99}
                value={catMaxAge}
                onChange={(e) => setCatMaxAge(Number(e.target.value) || 99)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={catSummary}
              onChange={(e) => setCatSummary(e.target.value)}
              placeholder={tSched("customSummaryPlaceholder")}
              className="rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
            <input
              type="text"
              value={catTags}
              onChange={(e) => setCatTags(e.target.value)}
              placeholder={tSched("customTagsPlaceholder")}
              className="rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={catSabbathAllowed}
                onChange={(e) => setCatSabbathAllowed(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border"
              />
              <span>{t("fieldSabbathAllowed")}</span>
            </label>
            <ActionButton
              type="submit"
              loading={creatingCat}
              disabled={!catTitleId.trim() && !catTitleEn.trim()}
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {t("createGlobalBtn")}
            </ActionButton>
          </div>
        </form>
      </section>

      {/* PANEL 3: Live Global ULID Catalog Explorer */}
      <section className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]">
        <div className="border-b border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">{t("explorerTitle")}</h2>
              <p className="text-xs text-muted-foreground">{t("explorerDesc")}</p>
            </div>
            <span className="rounded-[6px] border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] tabular-nums text-foreground">
              {catalogItems.length} / {totalCatalogCount} ULID
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => {
                  setCatalogSearch(e.target.value);
                  catalogSearchRef.current = e.target.value;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void onLoadOverview({
                      catalogSearch: e.currentTarget.value,
                      catalogCategory: catalogCategoryRef.current,
                    });
                  }
                }}
                placeholder={t("explorerSearchPlaceholder")}
                className="w-full rounded-[8px] border border-border bg-background py-1.5 pr-3 pl-8 text-xs text-foreground"
              />
            </div>
            <select
              value={catalogCategoryFilter}
              onChange={(e) => {
                const next = e.target.value;
                setCatalogCategoryFilter(next);
                catalogCategoryRef.current = next;
                void onLoadOverview({
                  catalogSearch: catalogSearchRef.current,
                  catalogCategory: next,
                });
              }}
              className="rounded-[8px] border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="">{t("explorerAllCategories")}</option>
              {ADMIN_CATALOG_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {tSched(`cat_${c}`)}
                </option>
              ))}
            </select>
            <ActionButton
              loading={busy}
              onClick={() =>
                onLoadOverview({
                  catalogSearch,
                  catalogCategory: catalogCategoryFilter,
                })
              }
              icon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
            >
              {t("explorerSearchBtn")}
            </ActionButton>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-secondary/40 text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">ULID</th>
                <th className="px-4 py-2.5 font-semibold">{t("colCatalogTitle")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("colCategory")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("colSpecs")}</th>
                <th className="px-4 py-2.5 text-right font-semibold">{t("colActions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {catalogItems.map((item) => (
                <tr key={item.id} className="hover:bg-accent/30">
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                    <span title={item.id}>{item.id.slice(0, 12)}…</span>
                  </td>
                  <td className="max-w-xs px-4 py-2.5">
                    <div className="font-semibold text-foreground">{item.title}</div>
                    {item.summary && (
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                        {item.summary}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 text-[10px] font-medium text-foreground">
                      {tSched(`cat_${item.category}`)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                    P{item.phase} · {item.min_age}–{item.max_age}y · {item.default_duration_min}m
                    {item.sabbath_allowed ? " · Sabbath OK" : ""}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <ActionButton
                      loading={deletingCatalogId === item.id}
                      onClick={() => handleDeleteCatalog(item.id)}
                      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      aria-label={t("deleteCatalogBtn")}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-destructive/30 bg-destructive/10 px-2 py-1 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20"
                    >
                      {t("deleteCatalogBtn")}
                    </ActionButton>
                  </td>
                </tr>
              ))}
              {catalogItems.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    {t("noRows")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {catalogHasMore && catalogNextCursor && (
          <div className="border-t border-border p-3 text-center">
            <ActionButton
              loading={busy}
              onClick={() =>
                onLoadOverview({
                  catalogCursor: catalogNextCursor,
                  catalogSearch,
                  catalogCategory: catalogCategoryFilter,
                  append: true,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              {t("loadMoreCursor")}
            </ActionButton>
          </div>
        )}
      </section>
    </div>
  );
}
