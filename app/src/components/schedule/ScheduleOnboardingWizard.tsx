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
} from "lucide-react";
import type {
  LearnerProfile,
  ScheduleCatalogObject,
  SchoolWindowRule,
} from "@/types/schedule";
import {
  calculateAgeYears,
  getAgeBandForAge,
  resolveCatalogObjectForAge,
} from "@/lib/age-progression";
import { localizeAgeBand } from "@/lib/schedule-i18n";
import { CITY_PRESETS, hhmmToMinutes, minutesToHHMM } from "@/lib/sunset-sabbath";
import { createDefaultSchoolWindows, createInitialLearnerProfile } from "@/lib/schedule-defaults";
import { searchCatalogHybrid } from "@/lib/schedule-sync";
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

interface ScheduleOnboardingWizardProps {
  authEmail: string;
  suggestedName?: string;
  onComplete: (
    profile: LearnerProfile,
    selectedSkills: ScheduleCatalogObject[]
  ) => Promise<void>;
}

export function ScheduleOnboardingWizard({
  authEmail,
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
  const [cityIdx, setCityIdx] = useState(0);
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
  const [longTermGoal, setLongTermGoal] = useState("");
  const [selectedSkills, setSelectedSkills] = useState<ScheduleCatalogObject[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useStaggerEntrance(rootRef, "[data-wizard-step]", [], { staggerMs: 45, duration: 460 });

  const age = calculateAgeYears(birthDate);
  const ageBand = localizeAgeBand(getAgeBandForAge(age).key, locale);
  const selectedCity = CITY_PRESETS[cityIdx] ?? CITY_PRESETS[0];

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
      setSelectedSkills(page.items);
    }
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

      await onComplete(newProfile, selectedSkills);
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
              {t("ageYears", { age })} · {ageBand.label}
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
                  {t("fullNameLabel")} *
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
                  {t("birthDateLabel")} *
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
                  placeholder={ageBand.gradeLabel}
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
                <select
                  value={cityIdx}
                  onChange={(e) => setCityIdx(Number(e.target.value))}
                  className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                >
                  {CITY_PRESETS.map((c, idx) => (
                    <option key={c.id} value={idx}>
                      {c.label}
                    </option>
                  ))}
                </select>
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
          </section>

          {/* Step 3: Dynamic Skill Tree Multi-Select Picker (Live Catalog — ZERO Hardcode!) */}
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
                  onClick={() => setPickerOpen(true)}
                  icon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1.5 text-[11px] font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-90"
                >
                  {t("wizardOpenSkillPickerBtn")}
                </ActionButton>
              </div>
            </div>

            {selectedSkills.length === 0 ? (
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
                  {selectedSkills.map((sk) => {
                    const phaseIdx = Math.max(0, Math.min(6, sk.phase));
                    const resolved = resolveCatalogObjectForAge(sk, age, locale);
                    return (
                      <span
                        key={sk.id}
                        className="inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-xs font-medium"
                        style={{
                          backgroundColor: `var(--phase-${phaseIdx}-tint)`,
                          borderColor: `var(--phase-${phaseIdx}-border)`,
                          color: `var(--phase-${phaseIdx}-accent)`,
                        }}
                      >
                        <span className="font-mono text-[10px] font-bold">P{phaseIdx}</span>
                        <span className="max-w-[200px] truncate text-foreground">{sk.title}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {resolved.recommendedDurationMin}m
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${sk.title}`}
                          onClick={() =>
                            setSelectedSkills((prev) => prev.filter((x) => x.id !== sk.id))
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
        selectedSkills={selectedSkills}
        onChangeSelected={setSelectedSkills}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}
