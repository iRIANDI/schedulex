"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  User,
  UserPlus,
  Trash2,
  X,
  Check,
  ShieldCheck,
  Sparkles,
  MapPin,
  Clock,
} from "lucide-react";
import type { LearnerGender, LearnerProfile, PreferredAiStyle } from "@/types/schedule";
import { calculateAgeYears, getAgeBandForAge } from "@/lib/age-progression";
import { formatUserGradeLabel, localizeAgeBand } from "@/lib/schedule-i18n";
import {
  computeWeeklySabbathWindow,
  formatTimezoneShort,
  minutesToHHMM,
} from "@/lib/sunset-sabbath";
import { Sunrise } from "lucide-react";
import { GlobalTimezonePicker } from "./GlobalTimezonePicker";
import { createInitialLearnerProfile } from "@/lib/schedule-defaults";
import { generateUlid } from "@/lib/ulid";
import { ActionButton } from "@/components/ui/action-button";
import { animateSurfaceEntrance } from "@/lib/motion";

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

interface ProfileManagerModalProps {
  open: boolean;
  onClose: () => void;
  profiles: LearnerProfile[];
  activeProfile: LearnerProfile;
  authEmail?: string | null;
  onSwitchProfile: (profileId: string) => void;
  onSaveProfile: (profile: LearnerProfile, isNew: boolean) => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
}

export function ProfileManagerModal({
  open,
  onClose,
  profiles,
  activeProfile,
  authEmail,
  onSwitchProfile,
  onSaveProfile,
  onDeleteProfile,
}: ProfileManagerModalProps) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const [editing, setEditing] = useState<LearnerProfile>(activeProfile);
  const [isCreating, setIsCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      animateSurfaceEntrance(panelRef.current);
      if (!isCreating) {
        queueMicrotask(() => setEditing(activeProfile));
      }
    }
  }, [open, activeProfile, isCreating]);

  if (!open) return null;

  const computedAge = calculateAgeYears(editing.birthDate);
  const computedBand = localizeAgeBand(getAgeBandForAge(computedAge).key, locale);
  const previewSunset = computeWeeklySabbathWindow(new Date(), editing);
  const previewTzShort = formatTimezoneShort(editing.tzOffsetHours, editing.timezone);
  const isId = locale === "id";

  const startNew = () => {
    setIsCreating(true);
    setEditing(
      createInitialLearnerProfile({
        id: generateUlid(),
        displayName: "",
        birthDate: "2017-04-06",
        avatarColor: AVATAR_COLORS[profiles.length % AVATAR_COLORS.length],
        gradeLabel: "",
        bio: "",
        longTermGoal: "",
      })
    );
  };

  const selectForEdit = (p: LearnerProfile) => {
    setIsCreating(false);
    setEditing(p);
    onSwitchProfile(p.id);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing.displayName.trim()) return;
    setSaving(true);
    try {
      const next: LearnerProfile = {
        ...editing,
        displayName: editing.displayName.trim(),
        version: isCreating ? 1 : editing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      await onSaveProfile(next, isCreating);
      setIsCreating(false);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("profileModalTitle")}
    >
      <div
        ref={panelRef}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
              <User className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {t("profileModalTitle")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {authEmail
                  ? t("accountConnected", { email: authEmail })
                  : t("offlineLocalMode")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeBtn")}
            className="rounded-[8px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
          <div className="border-b border-border bg-secondary/40 p-4 md:col-span-4 md:border-r md:border-b-0">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                {t("profileList", { count: profiles.length })}
              </span>
              <button
                type="button"
                onClick={startNew}
                className="inline-flex items-center gap-1 rounded-[7px] bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("newProfileBtn")}
              </button>
            </div>

            <div className="space-y-1.5">
              {profiles.map((p) => {
                const isSelected = !isCreating && editing.id === p.id;
                const pAge = calculateAgeYears(p.birthDate);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectForEdit(p)}
                    className={`flex w-full items-center gap-2.5 rounded-[8px] border px-2.5 py-2 text-left transition-colors ${
                      isSelected
                        ? "border-primary bg-[var(--node-surface)]"
                        : "border-transparent hover:border-border hover:bg-[var(--node-surface)]/70"
                    }`}
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: p.avatarColor || "#6d28d9" }}
                    >
                      {(p.displayName || "L")[0].toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {p.displayName}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {t("ageYears", { age: pAge })} · {p.cityName}
                      </p>
                    </div>
                    {activeProfile.id === p.id && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-5 md:col-span-8">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                {isCreating
                  ? t("createProfileTitle")
                  : t("editProfileTitle", { name: editing.displayName })}
              </h3>
              <span className="rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono text-[11px] text-[var(--phase-0-accent)]">
                {t("ageYears", { age: computedAge })} ·{" "}
                {formatUserGradeLabel(editing.gradeLabel, locale) || computedBand.label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {t("avatarColor")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {AVATAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    onClick={() => setEditing({ ...editing, avatarColor: hex })}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      (editing.avatarColor || "#6d28d9") === hex
                        ? "scale-110 border-foreground"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  {t("fullNameLabel")}
                </label>
                <input
                  type="text"
                  required
                  value={editing.displayName}
                  onChange={(e) => setEditing({ ...editing, displayName: e.target.value })}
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
                  value={editing.birthDate}
                  onChange={(e) => setEditing({ ...editing, birthDate: e.target.value })}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  {t("gradeLabel")}
                </label>
                <input
                  type="text"
                  value={editing.gradeLabel || ""}
                  onChange={(e) => setEditing({ ...editing, gradeLabel: e.target.value })}
                  placeholder={t("gradeInputExample")}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  {isId ? "Kewarganegaraan" : "Nationality"}
                </label>
                <input
                  type="text"
                  value={editing.nationality || ""}
                  onChange={(e) => setEditing({ ...editing, nationality: e.target.value })}
                  placeholder={isId ? "Indonesia" : "Indonesia / United States / etc."}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  {isId ? "Jenis Kelamin" : "Gender"}
                </label>
                <select
                  value={editing.gender || "prefer_not_to_say"}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      gender: e.target.value as LearnerGender,
                    })
                  }
                  className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                >
                  <option value="male">{isId ? "Laki-laki" : "Male"}</option>
                  <option value="female">{isId ? "Perempuan" : "Female"}</option>
                  <option value="prefer_not_to_say">
                    {isId ? "Memilih tidak menyebutkan" : "Prefer not to say"}
                  </option>
                </select>
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-medium text-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  {t("aiStyleLabel")}
                </label>
                <select
                  value={editing.preferredAiStyle || "socratic_mentor"}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      preferredAiStyle: e.target.value as PreferredAiStyle,
                    })
                  }
                  className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                >
                  <option value="socratic_mentor">{t("aiStyleSocratic")}</option>
                  <option value="coach_direct">{t("aiStyleDirect")}</option>
                  <option value="playful_story">{t("aiStyleStory")}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                {t("longTermGoalLabel")}
              </label>
              <input
                type="text"
                value={editing.longTermGoal || ""}
                onChange={(e) => setEditing({ ...editing, longTermGoal: e.target.value })}
                placeholder={t("longTermGoalPlaceholder")}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                {t("bioLabel")}
              </label>
              <textarea
                rows={2}
                value={editing.bio || ""}
                onChange={(e) => setEditing({ ...editing, bio: e.target.value })}
                placeholder={t("bioPlaceholder")}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
            </div>

            <div className="space-y-3 border-t border-border pt-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 flex items-center gap-1 text-xs font-medium text-foreground">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    {t("cityLabel")}
                  </label>
                  <GlobalTimezonePicker
                    value={{
                      cityName: editing.cityName,
                      timezone: editing.timezone,
                      tzOffsetHours: editing.tzOffsetHours,
                    }}
                    locale={locale}
                    onChange={(opt) => {
                      setEditing({
                        ...editing,
                        cityName: opt.label,
                        timezone: opt.timezone,
                        tzOffsetHours: opt.tzOffsetHours,
                        latitude: opt.latitude,
                        longitude: opt.longitude,
                      });
                    }}
                  />
                  <div
                    data-profile-sunset-preview
                    className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/55 px-3 py-2 text-[11px]"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--phase-3-accent)]">
                      <Sunrise className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {isId
                        ? `Sunset minggu ini: Jumat ${minutesToHHMM(previewSunset.fridaySunsetMin)} ${previewTzShort} | Sabtu ${minutesToHHMM(previewSunset.saturdaySunsetMin)} ${previewTzShort}`
                        : `This week's sunset: Fri ${minutesToHHMM(previewSunset.fridaySunsetMin)} ${previewTzShort} | Sat ${minutesToHHMM(previewSunset.saturdaySunsetMin)} ${previewTzShort}`}
                    </span>
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {isId
                        ? `Persiapan ${minutesToHHMM(previewSunset.prepStartMin)} ${previewTzShort}`
                        : `Prep ${minutesToHHMM(previewSunset.prepStartMin)} ${previewTzShort}`}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-medium text-foreground">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    {t("sleepTargetLabel")}
                  </label>
                  <input
                    type="number"
                    min={6}
                    max={12}
                    step={0.5}
                    value={editing.targetSleepHours}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        targetSleepHours: Math.max(6, Math.min(12, Number(e.target.value) || 9)),
                      })
                    }
                    className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-medium text-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    {t("sabbathBufferLabel")}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    step={5}
                    value={editing.sabbathBufferMin}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        sabbathBufferMin: Math.max(0, Math.min(120, Number(e.target.value) || 30)),
                      })
                    }
                    className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-border pt-3">
              {!isCreating && profiles.length > 1 ? (
                <ActionButton
                  onClick={async () => {
                    await onDeleteProfile(editing.id);
                    onClose();
                  }}
                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20"
                >
                  {t("deleteProfile")}
                </ActionButton>
              ) : (
                <span className="font-mono text-[11px] text-muted-foreground">
                  ULID: {editing.id.slice(0, 12)}…
                </span>
              )}

              <ActionButton
                type="submit"
                loading={saving}
                loadingLabel={t("saving")}
                disabled={!editing.displayName.trim()}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {isCreating ? t("createProfileSubmit") : t("saveChangesSubmit")}
              </ActionButton>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
