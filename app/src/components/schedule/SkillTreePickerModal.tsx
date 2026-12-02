"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Search,
  X,
  Check,
  Loader2,
  Network,
  Sparkles,
  Trash2,
  Plus,
  Languages,
} from "lucide-react";
import type {
  CatalogObjectKind,
  ScheduleCatalogObject,
  ScheduleCategory,
  SelectedWizardSkill,
} from "@/types/schedule";
import { resolveCatalogObjectForAge } from "@/lib/age-progression";
import { autoTranslateTier1 } from "@/lib/bilingual-translate";
import { createCustomCatalogObject } from "@/lib/catalog-builder";
import { localizeScheduleBlockTitle } from "@/lib/schedule-i18n";
import { saveCustomCatalogOfflineFirst, searchCatalogHybrid } from "@/lib/schedule-sync";
import { hhmmToMinutes } from "@/lib/sunset-sabbath";
import { PHASES } from "@/lib/constants";
import { ActionButton } from "@/components/ui/action-button";
import { animateSurfaceEntrance } from "@/lib/motion";

const CUSTOM_CATEGORIES: ScheduleCategory[] = [
  "sports",
  "music",
  "math",
  "communication",
  "ai_tech",
  "finance_biz",
  "learning_meta",
  "wellness",
  "play",
  "sabbath",
];

interface SkillTreePickerModalProps {
  open: boolean;
  learnerAge: number;
  userId?: string | null;
  selectedItems: SelectedWizardSkill[];
  onChangeSelected: (items: SelectedWizardSkill[]) => void;
  onClose: () => void;
}

export function SkillTreePickerModal({
  open,
  learnerAge,
  userId,
  selectedItems,
  onChangeSelected,
  onClose,
}: SkillTreePickerModalProps) {
  const t = useTranslations("schedule");
  const tTree = useTranslations("tree");
  const locale = useLocale();
  const days = [t("day0"), t("day1"), t("day2"), t("day3"), t("day4"), t("day5"), t("day6")];

  const dialogRef = useRef<HTMLDialogElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pressedOutsideRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [query, setQuery] = useState("");
  const [phaseFilter, setPhaseFilter] = useState<number | null>(null);
  const [kindFilter, setKindFilter] = useState<CatalogObjectKind | "all">("skill");
  const [includeAllAges, setIncludeAllAges] = useState(true);
  const [items, setItems] = useState<ScheduleCatalogObject[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalEstimate, setTotalEstimate] = useState(0);
  const [loading, setLoading] = useState(false);

  // Quick-add custom course / activity (Tier-1 Bilingual ID <-> EN with Auto-Translate)
  const [showCustomCreator, setShowCustomCreator] = useState(false);
  const [customTitleId, setCustomTitleId] = useState("");
  const [customTitleEn, setCustomTitleEn] = useState("");
  const [translatingModal, setTranslatingModal] = useState(false);
  const [customCategory, setCustomCategory] = useState<ScheduleCategory>("sports");
  const [customDuration, setCustomDuration] = useState(60);
  const [customDays, setCustomDays] = useState<number[]>([]);
  const [customStartTime, setCustomStartTime] = useState("");
  const [creatingCustom, setCreatingCustom] = useState(false);

  const selectedIds = useMemo(
    () => new Set(selectedItems.map((s) => s.catalog.id)),
    [selectedItems]
  );

  const runSearch = useCallback(
    async (cursor: string | null = null, append: boolean = false) => {
      setLoading(true);
      try {
        const page = await searchCatalogHybrid({
          query,
          age: learnerAge,
          includeAllAges,
          phase: phaseFilter,
          objectKind: kindFilter,
          category: "all",
          cursor,
          limit: 24,
        });
        setItems((prev) => {
          if (!append) return page.items;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...page.items.filter((x) => !seen.has(x.id))];
        });
        setNextCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setTotalEstimate(page.totalMatchedEstimate);
      } finally {
        setLoading(false);
      }
    },
    [query, learnerAge, includeAllAges, phaseFilter, kindFilter]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      animateSurfaceEntrance(surfaceRef.current);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void runSearch(null, false);
    }, 120);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [open, runSearch]);

  const toggleSkill = (catalog: ScheduleCatalogObject) => {
    if (selectedIds.has(catalog.id)) {
      onChangeSelected(selectedItems.filter((s) => s.catalog.id !== catalog.id));
    } else {
      onChangeSelected([...selectedItems, { catalog }]);
    }
  };

  const handleAutoTranslateModal = async (direction?: "id2en" | "en2id") => {
    const idVal = customTitleId.trim();
    const enVal = customTitleEn.trim();
    const dir =
      direction ??
      (idVal && !enVal ? "id2en" : enVal && !idVal ? "en2id" : locale === "id" ? "id2en" : "en2id");
    const source = dir === "id2en" ? idVal : enVal;
    if (!source || translatingModal) return;
    setTranslatingModal(true);
    try {
      const res = await autoTranslateTier1(
        source,
        dir === "id2en" ? "id" : "en",
        dir === "id2en" ? "en" : "id"
      );
      if (dir === "id2en") setCustomTitleEn(res.translated);
      else setCustomTitleId(res.translated);
    } finally {
      setTranslatingModal(false);
    }
  };

  const handleCreateCustomCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    let finalId = customTitleId.trim();
    let finalEn = customTitleEn.trim();
    if (!finalId && !finalEn && query.trim()) {
      if (locale === "id") finalId = query.trim();
      else finalEn = query.trim();
    }
    if ((!finalId && !finalEn) || creatingCustom) return;
    setCreatingCustom(true);
    try {
      if (finalId && !finalEn) {
        const res = await autoTranslateTier1(finalId, "id", "en");
        finalEn = res.translated;
      } else if (finalEn && !finalId) {
        const res = await autoTranslateTier1(finalEn, "en", "id");
        finalId = res.translated;
      }

      const displayTitle = locale === "id" ? finalId : finalEn;
      const customObj = createCustomCatalogObject({
        title: displayTitle,
        i18nTitles: { id: finalId, en: finalEn },
        summary: `${finalId} · ${finalEn}`,
        category: customCategory,
        defaultDurationMin: customDuration,
        minAge: 4,
        maxAge: 99,
        tags: [finalId, finalEn, customCategory, "custom"],
      });
      await saveCustomCatalogOfflineFirst(customObj, userId);

      const newEntry: SelectedWizardSkill = {
        catalog: customObj,
        preferredDays: customDays.length > 0 ? [...customDays].sort((a, b) => a - b) : undefined,
        preferredStartMin: customStartTime ? hhmmToMinutes(customStartTime) : undefined,
        durationMin: customDuration,
      };
      onChangeSelected([...selectedItems, newEntry]);
      setCustomTitleId("");
      setCustomTitleEn("");
      setCustomDays([]);
      setCustomStartTime("");
      setShowCustomCreator(false);
      void runSearch(null, false);
    } finally {
      setCreatingCustom(false);
    }
  };

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const d = dialogRef.current;
    if (!d) return false;
    const r = d.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="skill-picker-modal-title"
      onPointerDown={(e) => {
        pressedOutsideRef.current = isPointerOutside(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isPointerOutside(e)) {
          dialogRef.current?.close();
        }
      }}
      className="m-auto w-[min(820px,calc(100vw-1.5rem))] overflow-visible rounded-[14px] border border-[var(--node-border)] bg-transparent p-0 shadow-2xl"
    >
      <div
        ref={surfaceRef}
        className="flex max-h-[88vh] flex-col overflow-hidden rounded-[14px] bg-[var(--node-surface)] text-foreground"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-secondary/35 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
              <Network className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h1
                id="skill-picker-modal-title"
                className="text-base font-bold tracking-[-0.02em] text-foreground"
              >
                {t("skillPickerTitle")}
              </h1>
              <p className="text-xs text-muted-foreground">
                {t("skillPickerSubtitle", { count: totalEstimate })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ActionButton
              lockMs={100}
              onClick={() => {
                if (!showCustomCreator && query.trim() && !customTitleId && !customTitleEn) {
                  if (locale === "id") setCustomTitleId(query.trim());
                  else setCustomTitleEn(query.trim());
                }
                setShowCustomCreator((v) => !v);
              }}
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--phase-2-accent)] transition-opacity hover:opacity-90"
            >
              {t("customCourseBtn")}
            </ActionButton>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={t("closeBtn")}
              className="cursor-pointer rounded-[8px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Inline Custom Course Creator (Tier-1 Bilingual ID <-> EN + Auto-Translate) */}
        {showCustomCreator && (
          <form
            onSubmit={handleCreateCustomCourse}
            className="space-y-3 border-b border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/35 px-5 py-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground">{t("customCourseFormTitle")}</p>
              <div className="flex items-center gap-2">
                <ActionButton
                  loading={translatingModal}
                  loadingLabel={t("autoTranslatingLabel")}
                  disabled={!customTitleId.trim() && !customTitleEn.trim()}
                  onClick={() => handleAutoTranslateModal()}
                  icon={<Languages className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--phase-1-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {t("autoTranslatePairBtn")}
                </ActionButton>
                <button
                  type="button"
                  onClick={() => setShowCustomCreator(false)}
                  className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground"
                >
                  {t("closeBtn")}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
                  {t("customTitleIdLabel")}
                </label>
                <input
                  type="text"
                  value={customTitleId}
                  onChange={(e) => setCustomTitleId(e.target.value)}
                  onBlur={() => {
                    if (customTitleId.trim() && !customTitleEn.trim()) {
                      void handleAutoTranslateModal("id2en");
                    }
                  }}
                  placeholder={t("customTitleIdPlaceholder")}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-1.5 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
                  {t("customTitleEnLabel")}
                </label>
                <input
                  type="text"
                  value={customTitleEn}
                  onChange={(e) => setCustomTitleEn(e.target.value)}
                  onBlur={() => {
                    if (customTitleEn.trim() && !customTitleId.trim()) {
                      void handleAutoTranslateModal("en2id");
                    }
                  }}
                  placeholder={t("customTitleEnPlaceholder")}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-1.5 text-xs text-foreground"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <select
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value as ScheduleCategory)}
                className="rounded-[8px] border border-border bg-background px-2.5 py-1.5 text-xs text-foreground sm:col-span-2"
              >
                {CUSTOM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`cat_${c}`)}
                  </option>
                ))}
              </select>
              <select
                value={customDuration}
                onChange={(e) => setCustomDuration(Number(e.target.value))}
                className="rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              >
                {[30, 45, 60, 90, 120, 150, 180].map((m) => (
                  <option key={m} value={m}>
                    {m}m
                  </option>
                ))}
              </select>
              <input
                type="time"
                value={customStartTime}
                onChange={(e) => setCustomStartTime(e.target.value)}
                aria-label={t("editStartLabel")}
                className="rounded-[8px] border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[11px] text-muted-foreground">
                  {t("customCourseDayOptional")}
                </span>
                {days.map((d, idx) => {
                  const picked = customDays.includes(idx);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        setCustomDays((prev) =>
                          prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                        )
                      }
                      className={`cursor-pointer rounded-[5px] border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                        picked
                          ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {d.slice(0, 3)}
                    </button>
                  );
                })}
              </div>

              <ActionButton
                type="submit"
                loading={creatingCustom}
                disabled={!customTitleId.trim() && !customTitleEn.trim() && !query.trim()}
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1 rounded-[7px] bg-[var(--phase-2-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90 disabled:opacity-50"
              >
                {t("customCourseAddBtn")}
              </ActionButton>
            </div>
          </form>
        )}

        {/* Search & Dynamic Filters */}
        <div className="space-y-3 border-b border-border bg-background/60 px-5 py-3.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("skillPickerSearchPlaceholder")}
                className="w-full rounded-[9px] border border-border bg-[var(--node-surface)] py-2 pl-9 pr-3 text-xs text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
              />
            </div>

            <div className="inline-flex rounded-[8px] border border-border bg-secondary/50 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setKindFilter("skill")}
                className={`cursor-pointer rounded-[6px] px-2.5 py-1 font-semibold transition-colors ${
                  kindFilter === "skill"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("skillPickerScopeCore")}
              </button>
              <button
                type="button"
                onClick={() => setKindFilter("all")}
                className={`cursor-pointer rounded-[6px] px-2.5 py-1 font-semibold transition-colors ${
                  kindFilter === "all"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("skillPickerScopeAll")}
              </button>
            </div>
          </div>

          {/* Phase Pills (P0–P6) + Age Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPhaseFilter(null)}
                className={`cursor-pointer rounded-[6px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  phaseFilter === null
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-[var(--node-surface)] text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("allPhasesLabel")}
              </button>
              {PHASES.map((ph) => {
                const active = phaseFilter === ph.id;
                return (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => setPhaseFilter(active ? null : ph.id)}
                    className="cursor-pointer rounded-[6px] border px-2 py-0.5 text-[11px] font-medium transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: `var(--phase-${ph.id}-accent)`,
                            borderColor: `var(--phase-${ph.id}-accent)`,
                            color: "var(--phase-on-accent)",
                          }
                        : {
                            backgroundColor: `var(--phase-${ph.id}-tint)`,
                            borderColor: `var(--phase-${ph.id}-border)`,
                            color: `var(--phase-${ph.id}-accent)`,
                          }
                    }
                  >
                    P{ph.id} · {tTree(`phase${ph.id}`)}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={!includeAllAges}
                onChange={(e) => setIncludeAllAges(!e.target.checked)}
              />
              {t("skillPickerAgeOnly", { age: learnerAge })}
            </label>
          </div>
        </div>

        {/* Dynamic O(1) Cursor Results List */}
        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-3.5">
          {loading && items.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--phase-0-accent)]" aria-hidden="true" />
              <span>{t("skillPickerLoading")}</span>
            </div>
          ) : items.length === 0 ? (
            <div className="space-y-3 rounded-[10px] border border-dashed border-border p-6 text-center">
              <p className="text-xs text-muted-foreground">{t("skillPickerEmpty")}</p>
              {query.trim().length >= 2 && (
                <ActionButton
                  lockMs={120}
                  onClick={async () => {
                    const q = query.trim();
                    if (locale === "id") {
                      setCustomTitleId(q);
                      setShowCustomCreator(true);
                      const tr = await autoTranslateTier1(q, "id", "en");
                      setCustomTitleEn(tr.translated);
                    } else {
                      setCustomTitleEn(q);
                      setShowCustomCreator(true);
                      const tr = await autoTranslateTier1(q, "en", "id");
                      setCustomTitleId(tr.translated);
                    }
                  }}
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-2-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90"
                >
                  {t("customCourseCreateFromQuery", { query: query.trim() })}
                </ActionButton>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {items.map((item) => {
                const isSelected = selectedIds.has(item.id);
                const resolved = resolveCatalogObjectForAge(item, learnerAge, locale);
                const phaseIdx = Math.max(0, Math.min(6, item.phase));

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleSkill(item)}
                    aria-pressed={isSelected}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border p-3 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)]/55"
                        : "border-border bg-background hover:border-foreground/40 hover:bg-accent/40"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                        isSelected
                          ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]"
                          : "border-border bg-[var(--node-surface)] text-transparent"
                      }`}
                    >
                      <Check className="h-3 w-3" strokeWidth={2.75} aria-hidden="true" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                          style={{
                            backgroundColor: `var(--phase-${phaseIdx}-tint)`,
                            borderColor: `var(--phase-${phaseIdx}-border)`,
                            color: `var(--phase-${phaseIdx}-accent)`,
                          }}
                        >
                          P{phaseIdx}
                        </span>
                        <span className="rounded-[4px] bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {resolved.recommendedDurationMin}m
                        </span>
                        <span className="truncate text-[10px] text-muted-foreground">
                          {t(`cat_${item.category}`)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs font-semibold text-foreground">
                        {localizeScheduleBlockTitle(item.title, locale, item.i18nTitles)}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {resolved.adaptedGuidance || item.summary}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {hasMore && nextCursor && (
            <div className="pt-2 text-center">
              <ActionButton
                loading={loading}
                onClick={() => runSearch(nextCursor, true)}
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
              >
                {t("loadMoreSkillsBtn")}
              </ActionButton>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-secondary/30 px-5 py-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2.5 py-1 font-semibold text-[var(--phase-2-accent)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t("skillPickerSelectedCount", { count: selectedItems.length })}
            </span>
            {selectedItems.length > 0 && (
              <ActionButton
                lockMs={120}
                onClick={() => onChangeSelected([])}
                icon={<Trash2 className="h-3 w-3" aria-hidden="true" />}
                className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-destructive"
              >
                {t("clearSelectionBtn")}
              </ActionButton>
            )}
          </div>

          <ActionButton
            lockMs={140}
            onClick={() => dialogRef.current?.close()}
            icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
          >
            {t("skillPickerApplyBtn", { count: selectedItems.length })}
          </ActionButton>
        </div>
      </div>
    </dialog>
  );
}
