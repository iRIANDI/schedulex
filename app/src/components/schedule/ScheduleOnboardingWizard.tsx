"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Sparkles,
  CalendarCheck2,
  MapPin,
  Clock,
  ShieldCheck,
  Target,
  Search,
  Wand2,
  X,
  Network,
  Plus,
  Languages,
  Moon,
} from "lucide-react";
import type {
  LearnerProfile,
  ScheduleCategory,
  SchoolWindowRule,
  SelectedWizardSkill,
} from "@/types/schedule";
import {
  calculateAgeYears,
  getAgeBandForAge,
  resolveCatalogObjectForAge,
} from "@/lib/age-progression";
import { formatUserGradeLabel, localizeAgeBand, localizeScheduleBlockTitle } from "@/lib/schedule-i18n";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import { autoTranslateTier1 } from "@/lib/bilingual-translate";
import {
  computeWeeklySabbathWindow,
  formatTimezoneShort,
  hhmmToMinutes,
  minutesToHHMM,
} from "@/lib/sunset-sabbath";
import {
  getAllWorldTimezones,
  type WorldTimezoneOption,
} from "@/lib/world-timezones";
import { GlobalTimezonePicker } from "./GlobalTimezonePicker";
import { createCustomCatalogObject } from "@/lib/catalog-builder";
import {
  createDefaultSchoolWindows,
  createInitialLearnerProfile,
  DEFAULT_AFTERNOON_NAP_CONFIG,
  type AfternoonNapConfig,
} from "@/lib/schedule-defaults";
import { saveCustomCatalogOfflineFirst, searchCatalogHybrid } from "@/lib/schedule-sync";
import { generateUlid } from "@/lib/ulid";
import { ActionButton } from "@/components/ui/action-button";
import { useStaggerEntrance } from "@/lib/motion";
import { SkillTreePickerModal } from "./SkillTreePickerModal";

const AVATAR_COLORS = [
  "#6d28d9",
  "#1d4ed8",
  "#047857",
  "#b45309",
  "#c2410c",
  "#be185d",
  "#0f766e",
  "#334155",
];

const CUSTOM_CATEGORIES: ScheduleCategory[] = [
  "sports",
  "music",
  "math",
  "communication",
  "ai_tech",
  "finance_biz",
  "learning_meta",
  "wellness",
  "rest",
  "play",
  "sabbath",
];

interface ScheduleOnboardingWizardProps {
  authEmail: string;
  userId?: string | null;
  suggestedName?: string;
  onComplete: (
    profile: LearnerProfile,
    selectedItems: SelectedWizardSkill[],
    napConfig?: AfternoonNapConfig
  ) => Promise<void>;
}

export function ScheduleOnboardingWizard({
  authEmail,
  userId,
  suggestedName = "",
  onComplete,
}: ScheduleOnboardingWizardProps) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const rootRef = useRef<HTMLDivElement>(null);

  const days = [
    t("day0"),
    t("day1"),
    t("day2"),
    t("day3"),
    t("day4"),
    t("day5"),
    t("day6"),
  ];

  const [displayName, setDisplayName] = useState(suggestedName);
  const [birthDate, setBirthDate] = useState("2016-05-15");
  const [gradeLabel, setGradeLabel] = useState("");
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [selectedCity, setSelectedCity] = useState<WorldTimezoneOption>(
    () => getAllWorldTimezones()[0]
  );
  const [schoolStart, setSchoolStart] = useState("07:30");
  const [schoolEnd, setSchoolEnd] = useState("12:30");
  const [friEnd, setFriEnd] = useState("11:30");
  const [schoolDays, setSchoolDays] = useState<boolean[]>([
    true,
    true,
    true,
    true,
    true,
    false,
    false,
  ]);
  const [sabbathEnabled, setSabbathEnabled] = useState(true);
  const [targetSleepHours, setTargetSleepHours] = useState(9);
  const [napEnabled, setNapEnabled] = useState(DEFAULT_AFTERNOON_NAP_CONFIG.enabled);
  const [napStart, setNapStart] = useState("13:00");
  const [napDuration, setNapDuration] = useState(DEFAULT_AFTERNOON_NAP_CONFIG.durationMin);
  const [longTermGoal, setLongTermGoal] = useState("");
  const [selectedItems, setSelectedItems] = useState<SelectedWizardSkill[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Inline Quick-Add Custom Activity / Course (Tier-1 Bilingual ID <-> EN with Auto-Translate)
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitleId, setCustomTitleId] = useState("");
  const [customTitleEn, setCustomTitleEn] = useState("");
  const [translatingCustom, setTranslatingCustom] = useState(false);
  const [customCategory, setCustomCategory] = useState<ScheduleCategory>("sports");
  const [customDuration, setCustomDuration] = useState(60);
  const [customDays, setCustomDays] = useState<number[]>([]);
  const [customStartTime, setCustomStartTime] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useStaggerEntrance(rootRef, "[data-wizard-step]", [], { staggerMs: 45, duration: 460 });

  const age = calculateAgeYears(birthDate);
  const ageBand = localizeAgeBand(getAgeBandForAge(age).key, locale);

  const toggleDay = (idx: number) => {
    setSchoolDays((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  // Dynamically load age-appropriate Skill Tree recommendations directly from the live catalog (ZERO hardcode)
  const handleAutoRecommendFromTree = async () => {
    const page = await searchCatalogHybrid({
      query: "",
      age,
      includeAllAges: false,
      phase: null,
      objectKind: "skill",
      category: "all",
      cursor: null,
      limit: 6,
    });
    if (page.items.length > 0) {
      const existingCustom = selectedItems.filter((s) => s.catalog.objectKind === "custom");
      const existingIds = new Set(existingCustom.map((s) => s.catalog.id));
      const nextTree = page.items
        .filter((item) => !existingIds.has(item.id))
        .map((catalog) => ({ catalog }));
      setSelectedItems([...existingCustom, ...nextTree]);
    }
  };

  const handleAutoTranslateInline = async (direction?: "id2en" | "en2id") => {
    const idVal = customTitleId.trim();
    const enVal = customTitleEn.trim();
    const dir = direction ?? (idVal && !enVal ? "id2en" : enVal && !idVal ? "en2id" : locale === "id" ? "id2en" : "en2id");
    const source = dir === "id2en" ? idVal : enVal;
    if (!source || translatingCustom) return;
    setTranslatingCustom(true);
    try {
      const res = await autoTranslateTier1(
        source,
        dir === "id2en" ? "id" : "en",
        dir === "id2en" ? "en" : "id"
      );
      if (dir === "id2en") setCustomTitleEn(res.translated);
      else setCustomTitleId(res.translated);
    } finally {
      setTranslatingCustom(false);
    }
  };

  const handleAddInlineCustomCourse = async () => {
    let finalId = customTitleId.trim();
    let finalEn = customTitleEn.trim();
    if (!finalId && !finalEn) return;

    // Guarantee BOTH Tier-1 languages (ID & EN) are populated automatically before saving!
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

    const entry: SelectedWizardSkill = {
      catalog: customObj,
      preferredDays: customDays.length > 0 ? [...customDays].sort((a, b) => a - b) : undefined,
      preferredStartMin: customStartTime ? hhmmToMinutes(customStartTime) : undefined,
      durationMin: customDuration,
    };
    setSelectedItems((prev) => [...prev, entry]);
    setCustomTitleId("");
    setCustomTitleEn("");
    setCustomDays([]);
    setCustomStartTime("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setErrorMsg(t("wizardNameRequired"));
      return;
    }

    setErrorMsg("");
    setSubmitting(true);
    try {
      const startMin = hhmmToMinutes(schoolStart);
      const endMin = Math.max(startMin + 30, hhmmToMinutes(schoolEnd));
      const friEndMin = Math.max(startMin + 30, hhmmToMinutes(friEnd));
      const baseWins = createDefaultSchoolWindows();
      const schoolWindows: SchoolWindowRule[] = baseWins.map((w, idx) => ({
        ...w,
        enabled: schoolDays[idx] ?? w.enabled,
        startMin,
        endMin: idx === 4 ? friEndMin : endMin,
      }));

      const newProfile = createInitialLearnerProfile({
        id: generateUlid(),
        displayName: trimmed,
        birthDate,
        gradeLabel: gradeLabel.trim(),
        avatarColor,
        cityName: selectedCity.label,
        latitude: selectedCity.latitude,
        longitude: selectedCity.longitude,
        timezone: selectedCity.timezone,
        tzOffsetHours: selectedCity.tzOffsetHours,
        sabbathEnabled,
        targetSleepHours,
        longTermGoal: longTermGoal.trim(),
        schoolWindows,
        version: 1,
        updatedAt: new Date().toISOString(),
      });

      const napConfig: AfternoonNapConfig = {
        enabled: napEnabled,
        startMin: hhmmToMinutes(napStart),
        durationMin: Math.max(20, Math.min(120, napDuration)),
        days: [0, 1, 2, 3, 4, 6],
      };

      await onComplete(newProfile, selectedItems, napConfig);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to initialize schedule");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div ref={rootRef} className="mx-auto max-w-4xl px-4 py-8 md:px-6">
      <div
        data-wizard-step
        className="overflow-hidden rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)]"
      >
        {/* Top Banner */}
        <div className="border-b border-border bg-[var(--phase-0-tint)]/55 px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-lg font-bold tracking-[-0.02em] text-foreground">
                  {t("wizardTitle")}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {t("wizardSubtitle", { email: authEmail })}
                </p>
              </div>
            </div>
            <span className="rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--phase-2-accent)]">
              {t("ageYears", { age })} · {formatUserGradeLabel(gradeLabel, locale) || ageBand.label}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          {/* Step 1: Identity & Birth Date */}
          <section data-wizard-step className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">{t("wizardStep1Title")}</h2>
              <div className="flex items-center gap-1.5">
                {AVATAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    onClick={() => setAvatarColor(hex)}
                    className={`h-5 w-5 cursor-pointer rounded-full border-2 transition-transform ${
                      avatarColor === hex ? "scale-110 border-foreground" : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <label className="mb-1 block text-xs font-medium text-foreground">
                  {t("fullNameLabel")}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t("wizardNamePlaceholder")}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  {t("birthDateLabel")}
                </label>
                <input
                  type="date"
                  required
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  {t("gradeLabel")}
                </label>
                <input
                  type="text"
                  value={gradeLabel}
                  onChange={(e) => setGradeLabel(e.target.value)}
                  placeholder={t("gradeInputExample")}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>
            </div>
          </section>

          {/* Step 2: Uniform School Hours (Default 07:30) + City Sunset + Sabbath */}
          <section
            data-wizard-step
            className="space-y-3 rounded-[10px] border border-border bg-secondary/35 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Clock className="h-4 w-4 text-[var(--phase-1-accent)]" aria-hidden="true" />
                {t("wizardStep2Title")}
              </h2>
              <span className="font-mono text-[11px] text-muted-foreground">
                {minutesToHHMM(hhmmToMinutes(schoolStart))}–{minutesToHHMM(hhmmToMinutes(schoolEnd))}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-foreground">
                  {t("uniformStartLabel")}
                </label>
                <input
                  type="time"
                  value={schoolStart}
                  onChange={(e) => setSchoolStart(e.target.value)}
                  className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 font-mono text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-foreground">
                  {t("uniformEndLabel")}
                </label>
                <input
                  type="time"
                  value={schoolEnd}
                  onChange={(e) => setSchoolEnd(e.target.value)}
                  className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 font-mono text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-foreground">
                  {t("uniformFriEndLabel")}
                </label>
                <input
                  type="time"
                  value={friEnd}
                  onChange={(e) => setFriEnd(e.target.value)}
                  className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 font-mono text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 inline-flex items-center gap-1 text-[11px] font-medium text-foreground">
                  <MapPin className="h-3 w-3 text-[var(--phase-3-accent)]" aria-hidden="true" />
                  {t("citySunsetLabel")}
                </label>
                <GlobalTimezonePicker
                  value={{
                    cityName: selectedCity.label,
                    timezone: selectedCity.timezone,
                    tzOffsetHours: selectedCity.tzOffsetHours,
                  }}
                  locale={locale}
                  compact
                  onChange={(opt) => setSelectedCity(opt)}
                />
                {(() => {
                  const preview = computeWeeklySabbathWindow(new Date(), {
                    latitude: selectedCity.latitude,
                    longitude: selectedCity.longitude,
                    timezone: selectedCity.timezone,
                    tzOffsetHours: selectedCity.tzOffsetHours,
                    sabbathStartDow: 4,
                    sabbathEndDow: 5,
                    sabbathBufferMin: 30,
                  });
                  const tz = formatTimezoneShort(selectedCity.tzOffsetHours, selectedCity.timezone);
                  return (
                    <p className="mt-1 font-mono text-[10px] text-[var(--phase-3-accent)]">
                      Sunset {minutesToHHMM(preview.fridaySunsetMin)} {tz}
                    </p>
                  );
                })()}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  {t("uniformDaysLabel")}
                </span>
                {days.map((d, idx) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={`cursor-pointer rounded-[6px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      schoolDays[idx]
                        ? "border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-foreground">
                  <input
                    type="checkbox"
                    checked={sabbathEnabled}
                    onChange={(e) => setSabbathEnabled(e.target.checked)}
                  />
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-[var(--phase-0-accent)]"
                    aria-hidden="true"
                  />
                  {t("sabbathGuard")}
                </label>
                <label className="inline-flex items-center gap-1.5 text-muted-foreground">
                  {t("sleepTargetLabel")}
                  <input
                    type="number"
                    min={6}
                    max={12}
                    step={0.5}
                    value={targetSleepHours}
                    onChange={(e) => setTargetSleepHours(Number(e.target.value) || 9)}
                    className="w-14 rounded-[6px] border border-border bg-background px-2 py-0.5 font-mono text-xs text-foreground"
                  />
                  {t("hoursShort")}
                </label>
              </div>
            </div>

            {/* Automatic Afternoon Nap ("Tidur Siang") Quick Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={napEnabled}
                  onChange={(e) => setNapEnabled(e.target.checked)}
                />
                <Moon className="h-3.5 w-3.5 text-[var(--phase-5-accent)]" aria-hidden="true" />
                <span>{t("afternoonNapToggle")}</span>
              </label>

              {napEnabled && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <label className="inline-flex items-center gap-1">
                    <span>{t("afternoonNapStartLabel")}</span>
                    <input
                      type="time"
                      value={napStart}
                      onChange={(e) => setNapStart(e.target.value)}
                      className="rounded-[6px] border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-foreground"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>{t("afternoonNapDurationLabel")}</span>
                    <select
                      value={napDuration}
                      onChange={(e) => setNapDuration(Number(e.target.value))}
                      className="rounded-[6px] border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-foreground"
                    >
                      <option value={30}>30m</option>
                      <option value={45}>45m</option>
                      <option value={60}>60m</option>
                      <option value={90}>90m</option>
                    </select>
                  </label>
                </div>
              )}
            </div>
          </section>

          {/* Step 3: Dynamic Skill Tree Search Modal + Custom Course / Les Creator (e.g. "Les Berenang") */}
          <section data-wizard-step className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Target className="h-4 w-4 text-[var(--phase-2-accent)]" aria-hidden="true" />
                {t("wizardStep3Title")}
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <ActionButton
                  onClick={() => handleAutoRecommendFromTree()}
                  icon={<Wand2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-2.5 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-accent"
                >
                  {t("wizardAutoRecommendBtn", { age })}
                </ActionButton>
                <ActionButton
                  lockMs={120}
                  onClick={() => setShowCustomForm((v) => !v)}
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  className={`inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    showCustomForm
                      ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]"
                      : "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)] hover:opacity-90"
                  }`}
                >
                  {t("customCourseBtn")}
                </ActionButton>
                <ActionButton
                  lockMs={120}
                  onClick={() => setPickerOpen(true)}
                  icon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1.5 text-[11px] font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-90"
                >
                  {t("wizardOpenSkillPickerBtn")}
                </ActionButton>
              </div>
            </div>

            {/* Inline Quick-Add Custom Les / Course Panel (Tier-1 Bilingual ID <-> EN + Bold Domain Theme Preview) */}
            {showCustomForm && (() => {
              const cMeta = CATEGORY_THEME[customCategory] ?? CATEGORY_THEME.sports;
              const CIcon = cMeta.icon;
              const previewTitle =
                (locale === "id" ? customTitleId.trim() : customTitleEn.trim()) ||
                customTitleId.trim() ||
                customTitleEn.trim() ||
                t("customTitleIdPlaceholder");
              return (
                <div
                  style={getCategoryCssVars(customCategory)}
                  className="space-y-3 rounded-[11px] border-2 bg-[var(--card-bg)] p-4 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-bold"
                        style={{
                          backgroundColor: cMeta.accentVar,
                          color: "var(--phase-on-accent)",
                        }}
                      >
                        <CIcon className="h-3 w-3" aria-hidden="true" />
                        {t(`cat_${customCategory}`)}
                      </span>
                      <p className="text-xs font-bold text-foreground">
                        {t("customCourseFormTitle")}
                      </p>
                    </div>
                    <ActionButton
                      loading={translatingCustom}
                      loadingLabel={t("autoTranslatingLabel")}
                      disabled={!customTitleId.trim() && !customTitleEn.trim()}
                      onClick={() => handleAutoTranslateInline()}
                      icon={<Languages className="h-3.5 w-3.5" aria-hidden="true" />}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--phase-1-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {t("autoTranslatePairBtn")}
                    </ActionButton>
                  </div>

                  {/* Live Schedule Matrix Card Preview */}
                  <div
                    style={getCategoryCssVars(customCategory)}
                    className="schedule-block-card flex overflow-hidden rounded-[9px] border"
                  >
                    <div
                      aria-hidden="true"
                      className="w-[4.5px] shrink-0"
                      style={{ backgroundColor: cMeta.accentVar }}
                    />
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span className="truncate text-xs font-bold text-foreground">
                        {previewTitle}
                      </span>
                      <span className="rounded bg-background/85 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-foreground tabular-nums">
                        {customStartTime
                          ? `${customStartTime} · ${customDuration}m`
                          : `${customDuration}m · ${t("smartSlotActiveBadge")}`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-foreground">
                        {t("customTitleIdLabel")}
                      </label>
                      <input
                        type="text"
                        value={customTitleId}
                        onChange={(e) => setCustomTitleId(e.target.value)}
                        onBlur={() => {
                          if (customTitleId.trim() && !customTitleEn.trim()) {
                            void handleAutoTranslateInline("id2en");
                          }
                        }}
                        placeholder={t("customTitleIdPlaceholder")}
                        className="w-full rounded-[8px] border border-border bg-background px-3 py-1.5 text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-foreground">
                        {t("customTitleEnLabel")}
                      </label>
                      <input
                        type="text"
                        value={customTitleEn}
                        onChange={(e) => setCustomTitleEn(e.target.value)}
                        onBlur={() => {
                          if (customTitleEn.trim() && !customTitleId.trim()) {
                            void handleAutoTranslateInline("en2id");
                          }
                        }}
                        placeholder={t("customTitleEnPlaceholder")}
                        className="w-full rounded-[8px] border border-border bg-background px-3 py-1.5 text-xs text-foreground"
                      />
                    </div>
                  </div>

                  {/* Bold Interactive Domain Color Chips */}
                  <div>
                    <label className="mb-1.5 block text-[10.5px] font-semibold text-foreground">
                      {t("editCategoryLabel")}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {CUSTOM_CATEGORIES.map((c) => {
                        const meta = CATEGORY_THEME[c];
                        const Icon = meta.icon;
                        const active = customCategory === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setCustomCategory(c)}
                            style={getCategoryCssVars(c)}
                            data-selected={active ? "true" : "false"}
                            className="cat-choice-pill inline-flex cursor-pointer items-center gap-1 rounded-[7px] border px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <Icon className="h-3 w-3" aria-hidden="true" />
                            <span>{t(`cat_${c}`)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-foreground">
                        {t("durationLabel")}
                      </label>
                      <select
                        value={customDuration}
                        onChange={(e) => setCustomDuration(Number(e.target.value))}
                        className="w-full rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                      >
                        {[15, 30, 45, 60, 90, 120, 150, 180].map((m) => (
                          <option key={m} value={m}>
                            {m}m
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-foreground">
                        {t("customStartOptionalLabel")}
                      </label>
                      <input
                        type="time"
                        value={customStartTime}
                        onChange={(e) => setCustomStartTime(e.target.value)}
                        aria-label={t("editStartLabel")}
                        className="w-full rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="mr-1 text-[11px] font-medium text-foreground">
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
                            className={`cursor-pointer rounded-[6px] border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                              picked
                                ? "border-[var(--card-accent)] bg-[var(--card-accent)] text-[var(--phase-on-accent)]"
                                : "border-border bg-background text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {d.slice(0, 3)}
                          </button>
                        );
                      })}
                    </div>

                    <ActionButton
                      onClick={() => handleAddInlineCustomCourse()}
                      disabled={!customTitleId.trim() && !customTitleEn.trim()}
                      icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      className="inline-flex items-center gap-1 rounded-[7px] bg-[var(--card-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90 disabled:opacity-50"
                    >
                      {t("customCourseAddBtn")}
                    </ActionButton>
                  </div>
                </div>
              );
            })()}

            {selectedItems.length === 0 ? (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] border border-dashed border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/25 px-4 py-4 text-left transition-colors hover:bg-[var(--phase-0-tint)]/45"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] text-[var(--phase-0-accent)]">
                    <Network className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {t("wizardEmptySkillPromptTitle")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t("wizardEmptySkillPromptDesc")}
                    </p>
                  </div>
                </div>
                <Search className="h-4 w-4 shrink-0 text-[var(--phase-0-accent)]" aria-hidden="true" />
              </button>
            ) : (
              <div className="space-y-2 rounded-[10px] border border-border bg-background/70 p-3">
                <div className="flex flex-wrap gap-2">
                  {selectedItems.map((entry) => {
                    const sk = entry.catalog;
                    const cMeta = CATEGORY_THEME[sk.category] ?? CATEGORY_THEME.learning_meta;
                    const CIcon = cMeta.icon;
                    const resolved = resolveCatalogObjectForAge(sk, age, locale);
                    const dur = entry.durationMin ?? resolved.recommendedDurationMin;
                    const pinLabel =
                      entry.preferredDays && entry.preferredDays.length > 0
                        ? `${entry.preferredDays.map((d) => days[d].slice(0, 3)).join(",")}${
                            entry.preferredStartMin !== undefined
                              ? ` ${minutesToHHMM(entry.preferredStartMin)}`
                              : ` · ${t("smartSlotActiveBadge")}`
                          }`
                        : t("smartSlotActiveBadge");

                    return (
                      <span
                        key={sk.id}
                        style={getCategoryCssVars(sk.category)}
                        className="schedule-block-card inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <span
                          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px]"
                          style={{
                            backgroundColor: cMeta.accentVar,
                            color: "var(--phase-on-accent)",
                          }}
                        >
                          <CIcon className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                        <span
                          className="max-w-[200px] truncate text-foreground"
                          title={sk.i18nTitles ? `${sk.i18nTitles.id} · ${sk.i18nTitles.en}` : sk.title}
                        >
                          {localizeScheduleBlockTitle(sk.title, locale, sk.i18nTitles)}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-muted-foreground tabular-nums">
                          {dur}m
                        </span>
                        <span className="rounded bg-background/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                          {pinLabel}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${sk.title}`}
                          onClick={() =>
                            setSelectedItems((prev) =>
                              prev.filter((x) => x.catalog.id !== sk.id)
                            )
                          }
                          className="ml-0.5 cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-background/80 hover:text-destructive"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                {t("goalLabel")}
              </label>
              <input
                type="text"
                value={longTermGoal}
                onChange={(e) => setLongTermGoal(e.target.value)}
                placeholder={t("wizardGoalPlaceholder")}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>
          </section>

          {errorMsg && (
            <p className="rounded-[8px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </p>
          )}

          {/* Submit CTA with Anti-Double-Click + Loader2 */}
          <div
            data-wizard-step
            className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
          >
            <p className="text-xs text-muted-foreground">{t("wizardAutoFillHint")}</p>
            <ActionButton
              type="submit"
              loading={submitting}
              loadingLabel={t("wizardGenerating")}
              icon={<CalendarCheck2 className="h-4 w-4" aria-hidden="true" />}
              className="inline-flex items-center gap-2 rounded-[9px] bg-[var(--phase-0-accent)] px-5 py-2.5 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {t("wizardSubmitBtn")}
            </ActionButton>
          </div>
        </form>
      </div>

      <SkillTreePickerModal
        open={pickerOpen}
        learnerAge={age}
        userId={userId}
        selectedItems={selectedItems}
        onChangeSelected={setSelectedItems}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}
