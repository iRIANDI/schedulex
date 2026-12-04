"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  Bot,
  CalendarCheck,
  Car,
  ChevronDown,
  Clock,
  Cloud,
  FileSpreadsheet,
  FileText,
  GripVertical,
  LayoutGrid,
  Loader2,
  Lock,
  Map as MapIcon,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sunrise,
  UserCog,
  Wifi,
  WifiOff,
} from "lucide-react";
import { triggerLoginModal } from "@/components/auth/login-button";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";
import { HairlineFigureHost } from "@/components/hairline-figure";
import { minutesToHHMM } from "@/lib/sunset-sabbath";
import { isSupabaseConfigured } from "@/lib/schedule-sync";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import { formatUserGradeLabel, inferExactGradeForAge } from "@/lib/schedule-i18n";
import { formatShortDayDate } from "@/lib/schedule-timeline";
import { generateUlid } from "@/lib/ulid";
import { LANDING_STUDIO_DRAFT_KEY } from "@/components/landing/AiScheduleLandingStudio";
import type { GeneratedLandingPlan } from "@/types/landing-studio";
import type { LearnerGender, ScheduleBlock } from "@/types/schedule";
import { ScheduleMatrixView } from "./ScheduleMatrixView";
import { ScheduleTodaysPath } from "./ScheduleTodaysPath";
import { useScheduleWorkspace } from "./useScheduleWorkspace";

// Code-split heavy interactive modals, drawers, timeline, and collapsible panels
const ProfileManagerModal = dynamic(
  () => import("./ProfileManagerModal").then((m) => m.ProfileManagerModal),
  { ssr: false }
);
const ActivityMentorDrawer = dynamic(
  () => import("./ActivityMentorDrawer").then((m) => m.ActivityMentorDrawer),
  { ssr: false }
);
const ScheduleOnboardingWizard = dynamic(
  () => import("./ScheduleOnboardingWizard").then((m) => m.ScheduleOnboardingWizard),
  { ssr: false }
);
const ScheduleTimelineView = dynamic(
  () => import("./ScheduleTimelineView").then((m) => m.ScheduleTimelineView),
  { ssr: false }
);
const ScheduleInlineTimePopover = dynamic(
  () => import("./ScheduleInlineTimePopover").then((m) => m.ScheduleInlineTimePopover),
  { ssr: false }
);
const ScheduleSheetsPanel = dynamic(
  () => import("./ScheduleSheetsPanel").then((m) => m.ScheduleSheetsPanel),
  { ssr: false }
);
const ScheduleRoadmapPanel = dynamic(
  () => import("./ScheduleRoadmapPanel").then((m) => m.ScheduleRoadmapPanel),
  { ssr: false }
);
const ScheduleSettingsPanel = dynamic(
  () => import("./ScheduleSettingsPanel").then((m) => m.ScheduleSettingsPanel),
  { ssr: false }
);

export function ScheduleWorkspace() {
  const t = useTranslations("schedule");
  const tt = useTranslations("toast");
  const tux = useTranslations("ux");
  const boardRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dayStripRef = useRef<HTMLElement>(null);
  const todayTabRef = useRef<HTMLButtonElement>(null);
  const ws = useScheduleWorkspace(boardRef, panelRef);
  const [mobileHeroOpen, setMobileHeroOpen] = useState(false);
  const isMobileAccordionOpen = mobileHeroOpen || ws.openPanel !== "none";
  const [studioDraft, setStudioDraft] = useState<{
    createdAt: string;
    profile: {
      displayName?: string;
      birthDate?: string;
      nationality?: string;
      gender?: LearnerGender;
    };
    plan: GeneratedLandingPlan;
  } | null>(null);
  const [applyingDraft, setApplyingDraft] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(LANDING_STUDIO_DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.plan?.weeklySchedule?.length) {
        setStudioDraft(parsed);
      }
    } catch {
      /* ignore corrupted draft */
    }
  }, []);

  const handleApplyStudioDraft = async () => {
    if (!studioDraft || !ws.canEdit) return;
    setApplyingDraft(true);
    try {
      const patch: Partial<typeof ws.profile> = {};
      if (studioDraft.profile?.birthDate) patch.birthDate = studioDraft.profile.birthDate;
      if (studioDraft.profile?.nationality) patch.nationality = studioDraft.profile.nationality;
      if (studioDraft.profile?.gender) patch.gender = studioDraft.profile.gender;
      if (Object.keys(patch).length > 0) {
        await ws.updateProfileQuick(patch);
      }

      const nowIso = new Date().toISOString();
      const newBlocks: ScheduleBlock[] = studioDraft.plan.weeklySchedule.map((slot) => ({
        id: generateUlid(),
        profileId: ws.profile.id,
        catalogObjectId: null,
        skillSlug: slot.skillSlug,
        objectTitle: slot.title,
        category: slot.category,
        recurrenceType: "weekly",
        dayOfWeek: slot.dayOfWeek,
        specificDate: null,
        startMin: slot.startMin,
        endMin: slot.endMin,
        modePreset: ws.modePreset,
        isLocked: false,
        sabbathPolicy: "protect",
        ...(slot.locationMode ? { locationMode: slot.locationMode } : {}),
        ...(typeof slot.travelBeforeMin === "number" ? { travelBeforeMin: slot.travelBeforeMin } : {}),
        ...(typeof slot.travelAfterMin === "number" ? { travelAfterMin: slot.travelAfterMin } : {}),
        notes: slot.notes || "",
        completedDates: [],
        version: 1,
        updatedAt: nowIso,
        deletedAt: null,
      }));
      await ws.handleSaveBlocksBatch(newBlocks);
      window.localStorage.removeItem(LANDING_STUDIO_DRAFT_KEY);
      setStudioDraft(null);
      notify.created(
        ws.locale === "id"
          ? `${newBlocks.length} sesi dari Studio AI berhasil ditambahkan ke jadwal Anda!`
          : `${newBlocks.length} sessions from AI Studio added to your schedule!`
      );
    } finally {
      setApplyingDraft(false);
    }
  };

  const centerTodayTabHorizontally = (behavior: ScrollBehavior = "auto") => {
    const strip = dayStripRef.current;
    const tab = todayTabRef.current;
    if (!strip || !tab) return;
    if (strip.scrollWidth <= strip.clientWidth) return;
    const targetLeft = Math.max(0, tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2);
    strip.scrollTo({ left: targetLeft, behavior });
  };

  // On mobile initial mount, center Today's (Hari H) tab horizontally inside the strip
  // WITHOUT moving outer window vertical scrollY.
  useEffect(() => {
    if (!ws.workspaceReady || ws.authLoading) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(max-width: 1023px)").matches) {
      centerTodayTabHorizontally("auto");
    }
  }, [ws.workspaceReady, ws.authLoading, ws.todayDowIdx]);

  if (ws.authLoading || !ws.workspaceReady) {
    return (
      <div className="mx-auto flex max-w-[1440px] items-center justify-center gap-2.5 px-4 py-20 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--phase-0-accent)]" aria-hidden="true" />
        <span>{t("loadingWorkspace")}</span>
      </div>
    );
  }

  // Logged-in user with 0 real profiles -> Zero-Hardcode Efficient Onboarding Wizard
  if (ws.user && ws.profiles.length === 0) {
    return (
      <ScheduleOnboardingWizard
        authEmail={ws.user.email || ""}
        userId={ws.user.id}
        suggestedName={
          ws.user.user_metadata?.full_name || ws.user.user_metadata?.user_name || ""
        }
        onComplete={ws.handleOnboardingComplete}
      />
    );
  }

  const resolvedGrade =
    formatUserGradeLabel(ws.profile.gradeLabel, ws.locale) ||
    inferExactGradeForAge(ws.activeAge, ws.locale);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 md:px-6">
      {/* Landing AI Studio Draft Import Banner (shown when arriving from `/` generator) */}
      {ws.canEdit && studioDraft && (
        <section className="flex flex-col justify-between gap-3 rounded-[12px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/75 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--node-surface)] text-[var(--phase-2-accent)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-bold text-foreground">
                {ws.locale === "id"
                  ? `Draft Studio AI siap diterapkan: ${studioDraft.plan.headline}`
                  : `AI Studio draft ready to import: ${studioDraft.plan.headline}`}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {ws.locale === "id"
                  ? `${studioDraft.plan.weeklySchedule.length} sesi mingguan & kalibrasi profil usia siap dimasukkan ke jadwal aktif.`
                  : `${studioDraft.plan.weeklySchedule.length} weekly sessions & age-calibrated profile ready to add.`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ActionButton
              loading={applyingDraft}
              onClick={handleApplyStudioDraft}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-2-accent)] px-3.5 py-2 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
            >
              {ws.locale === "id" ? "Terapkan ke Jadwal" : "Apply to Schedule"}
            </ActionButton>
            <button
              type="button"
              onClick={() => {
                window.localStorage.removeItem(LANDING_STUDIO_DRAFT_KEY);
                setStudioDraft(null);
              }}
              className="cursor-pointer rounded-[8px] border border-border bg-[var(--node-surface)] px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {ws.locale === "id" ? "Abaikan" : "Dismiss"}
            </button>
          </div>
        </section>
      )}

      {/* Guest Read-Only Preview Banner */}
      {!ws.canEdit && (
        <section className="flex flex-col justify-between gap-3 rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/75 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] text-[var(--phase-0-accent)]">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-bold text-foreground">{t("guestBannerTitle")}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("guestBannerDesc")}</p>
            </div>
          </div>
          <ActionButton
            onClick={() => triggerLoginModal()}
            lockMs={140}
            icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
          >
            {t("guestLoginCta")}
          </ActionButton>
        </section>
      )}

      {/* Command Header Surface — Sleek Collapsible Accordion on Mobile Portrait, Always Open on Tablet/Desktop */}
      <section
        data-command-header
        className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-3 sm:p-5"
      >
        {/* Always-Visible Identity & Accordion Trigger Row */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() =>
                ws.canEdit ? ws.setProfileModalOpen(true) : triggerLoginModal()
              }
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm font-bold text-white transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-ring"
              style={{ backgroundColor: ws.profile.avatarColor || "var(--phase-0-accent)" }}
              title={ws.canEdit ? t("profileModalTitle") : t("guestLoginCta")}
            >
              {ws.canEdit ? (
                (ws.profile.displayName || "S")[0].toUpperCase()
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="truncate text-[15px] font-bold tracking-[-0.02em] text-foreground sm:text-xl">
                  {ws.profile.displayName || t("guestPreviewTitle")}
                </h1>
                <span
                  className={`${
                    ws.mobileToolsOpen ? "hidden" : "hidden md:inline-flex"
                  } rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--phase-1-accent)]`}
                >
                  {t("ageBadge", { age: ws.activeAge, grade: resolvedGrade })}
                </span>
              </div>

              {/* Compact Mobile Collapsed Summary Pills (reclaims ~500px vertical space above the fold) */}
              {!isMobileAccordionOpen && (
                <div className="mt-1 flex flex-wrap items-center gap-1 md:hidden">
                  <span className="rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--phase-1-accent)]">
                    {resolvedGrade}
                  </span>
                  <span className="rounded-[5px] border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums text-foreground">
                    {ws.weeklyMetrics.totalActiveHours}
                    {t("hoursShort")}
                  </span>
                  <span className="max-w-[110px] truncate rounded-[5px] bg-secondary/75 px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground">
                    {ws.presetLabel}
                  </span>
                  {ws.conflictsMap.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setMobileHeroOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[5px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[var(--phase-3-accent)] focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      <span>
                        {ws.conflictsMap.size} {ws.locale === "id" ? "Sabat" : "Sabbath"}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <p
                className={`${
                  isMobileAccordionOpen ? "block" : "hidden md:block"
                } mt-0.5 line-clamp-1 text-[11px] text-muted-foreground sm:line-clamp-2 sm:text-xs`}
              >
                {ws.profile.longTermGoal || t("defaultGoalSubtitle")}
              </p>
            </div>
          </div>

          {/* Mobile Accordion Trigger (< 768px) */}
          <button
            type="button"
            data-mobile-hero-toggle
            aria-expanded={isMobileAccordionOpen}
            aria-controls="command-header-accordion-panel"
            onClick={() => {
              if (isMobileAccordionOpen && ws.openPanel !== "none") {
                ws.setOpenPanel("none");
              }
              setMobileHeroOpen((v) => !v);
            }}
            className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] border px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring md:hidden ${
              isMobileAccordionOpen
                ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                : "border-border bg-secondary text-foreground hover:bg-accent"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isMobileAccordionOpen
                ? ws.locale === "id"
                  ? "Tutup"
                  : "Close"
                : ws.locale === "id"
                  ? "Kontrol"
                  : "Controls"}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ease-out ${
                isMobileAccordionOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          {/* Desktop & Tablet All-Tools Toggle (>= 768px) */}
          <button
            type="button"
            onClick={ws.toggleTools}
            aria-expanded={ws.mobileToolsOpen}
            className={`hidden shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring md:inline-flex ${
              ws.mobileToolsOpen
                ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                : "border-border bg-secondary text-foreground hover:bg-accent"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ws.mobileToolsOpen ? tux("focusMode") : tux("allTools")}</span>
            <ChevronDown
              className={`h-3 w-3 transition-transform duration-200 ${
                ws.mobileToolsOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Collapsible Accordion Body (Smooth Grid-Row Glide on Mobile, Always Open on Tablet/Desktop) */}
        <div
          id="command-header-accordion-panel"
          data-mobile-hero-body
          data-open={isMobileAccordionOpen ? "true" : "false"}
          className="mobile-accordion-body"
        >
          <div className="min-h-0 overflow-hidden">
            <div className="space-y-3 pt-3 sm:space-y-4 md:pt-3.5">
              {/* Mobile-Only Expanded Sub-Row: Age/Grade Pill + Advanced All-Tools Toggle */}
              <div className="flex items-center justify-between gap-2 md:hidden">
                <span className="rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--phase-1-accent)]">
                  {t("ageBadge", { age: ws.activeAge, grade: resolvedGrade })}
                </span>
                <button
                  type="button"
                  onClick={ws.toggleTools}
                  aria-expanded={ws.mobileToolsOpen}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[7px] border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    ws.mobileToolsOpen
                      ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                      : "border-border bg-secondary text-foreground hover:bg-accent"
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                  <span>{ws.mobileToolsOpen ? tux("focusMode") : tux("allTools")}</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform duration-200 ${
                      ws.mobileToolsOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              {/* Metadata Strip (expandable in All-tools mode) */}
              <div
                className={`${
                  ws.mobileToolsOpen ? "flex" : "hidden"
                } flex-wrap items-center gap-1.5 text-xs sm:gap-2`}
              >
                {!ws.canEdit ? (
                  <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-2.5 py-0.5 font-semibold text-[var(--phase-3-accent)]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    {t("guestReadOnlyBadge")}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2.5 py-0.5 font-medium text-[var(--phase-2-accent)]">
                    {ws.bgSyncing ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : ws.isOnline ? (
                      <Wifi className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <WifiOff className="h-3 w-3" aria-hidden="true" />
                    )}
                    {ws.isOnline ? t("onlinePwa") : t("offlineIndexedDb")}
                  </span>
                )}
                <span className="rounded-[6px] border border-border bg-secondary px-2.5 py-0.5 font-mono text-[11px] text-foreground">
                  {t("ulidCursorBadge", { count: ws.catalogCount })}
                </span>
                <span className="rounded-[6px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2.5 py-0.5 font-medium text-[var(--phase-1-accent)]">
                  {t("ageBadge", { age: ws.activeAge, grade: resolvedGrade })}
                </span>
                <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-2.5 py-0.5 font-medium text-[var(--phase-3-accent)]">
                  <Sunrise className="h-3 w-3" aria-hidden="true" />
                  {t("sunsetBadge", {
                    time: minutesToHHMM(ws.sabbathWindow.fridaySunsetMin),
                    city: ws.profile.cityName,
                  })}
                </span>
              </div>

              {/* Primary Actions */}
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {ws.canEdit ? (
              <>
                <div className="grid grid-cols-2 gap-2 sm:contents">
                  <ActionButton
                    lockMs={140}
                    onClick={() => ws.openBlockDrawer(null, "ai")}
                    icon={<Bot className="h-4 w-4" aria-hidden="true" />}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-accent)] px-3 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 active:scale-[0.98]"
                  >
                    {t("aiMentorBtn")}
                  </ActionButton>
                  <ActionButton
                    lockMs={140}
                    onClick={() => ws.openBlockDrawer(null, "edit")}
                    icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 active:scale-[0.98]"
                  >
                    {t("addActivityBtn")}
                  </ActionButton>
                </div>

                <div
                  className={`${
                    ws.mobileToolsOpen ? "grid grid-cols-2 gap-2" : "hidden"
                  } sm:contents`}
                >
                  <ActionButton
                    lockMs={140}
                    onClick={() => ws.setProfileModalOpen(true)}
                    icon={<UserCog className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-2 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent"
                  >
                    {t("profilesBtn", { count: ws.profiles.length })}
                  </ActionButton>
                  <ActionButton
                    lockMs={140}
                    onClick={() =>
                      ws.setOpenPanel((p) => (p === "sheets" ? "none" : "sheets"))
                    }
                    icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                      ws.openPanel === "sheets"
                        ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                        : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                    }`}
                  >
                    {t("exportStudioBtn")}
                  </ActionButton>
                </div>

                <div
                  className={`${
                    ws.mobileToolsOpen ? "grid grid-cols-2 gap-2 sm:contents" : "hidden"
                  }`}
                >
                  <ActionButton
                    lockMs={140}
                    onClick={() =>
                      ws.setOpenPanel((p) => (p === "roadmap" ? "none" : "roadmap"))
                    }
                    icon={<MapIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                      ws.openPanel === "roadmap"
                        ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                        : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                    }`}
                  >
                    {t("ageMapBtn")}
                  </ActionButton>
                  <ActionButton
                    lockMs={140}
                    onClick={() =>
                      ws.setOpenPanel((p) => (p === "settings" ? "none" : "settings"))
                    }
                    icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                      ws.openPanel === "settings"
                        ? "border-primary bg-accent text-foreground"
                        : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                    }`}
                  >
                    {t("schoolSabbathBtn")}
                  </ActionButton>
                  <ActionButton
                    loading={ws.syncBusy}
                    onClick={ws.handleManualSync}
                    icon={<Cloud className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
                    className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50 sm:col-span-1"
                  >
                    {ws.syncBusy
                      ? t("syncing")
                      : `${t("syncBtn")} (${isSupabaseConfigured() ? ws.pendingSyncCount : t("localLabel")})`}
                  </ActionButton>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <ActionButton
                  lockMs={140}
                  onClick={() =>
                    ws.setOpenPanel((p) => (p === "sheets" ? "none" : "sheets"))
                  }
                  icon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                    ws.openPanel === "sheets"
                      ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                      : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                  }`}
                >
                  {t("exportStudioBtn")}
                </ActionButton>
                <ActionButton
                  lockMs={140}
                  onClick={() =>
                    ws.setOpenPanel((p) => (p === "roadmap" ? "none" : "roadmap"))
                  }
                  icon={<MapIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                    ws.openPanel === "roadmap"
                      ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                      : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                  }`}
                >
                  {t("ageMapBtn")}
                </ActionButton>
                <ActionButton
                  lockMs={140}
                  onClick={() => triggerLoginModal()}
                  icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  {t("guestCreateOwnBtn")}
                </ActionButton>
              </div>
            )}
              </div>

              {/* Dynamic Age Simulation & Mode Bar */}
              <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 lg:grid-cols-12 lg:items-center">
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:col-span-5 lg:flex-wrap">
            {(["normal", "exam", "holiday"] as const).map((m) => (
              <ActionButton
                key={m}
                lockMs={160}
                onClick={() => ws.handlePresetSwitch(m)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                  ws.modePreset === m
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-accent"
                }`}
              >
                {m === "normal"
                  ? t("presetNormal")
                  : m === "exam"
                    ? t("presetExam")
                    : t("presetHoliday")}
              </ActionButton>
            ))}
          </div>

          <div
            className={`${
              ws.mobileToolsOpen ? "flex" : "hidden"
            } flex-wrap items-center gap-3 lg:col-span-4`}
          >
            <div className="flex-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">
                  {t("ageSimulation", { age: ws.activeAge })}
                </span>
                {ws.canEdit && (
                  <ActionButton
                    onClick={ws.handleAdaptBlocksToActiveAge}
                    spinnerClassName="h-3 w-3"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--phase-0-accent)] hover:underline"
                  >
                    {t("applyToSchedule")}
                  </ActionButton>
                )}
              </div>
              <input
                type="range"
                min={0}
                max={15}
                value={ws.simulatedAgeOffset}
                onChange={(e) => ws.setSimulatedAgeOffset(Number(e.target.value))}
                className="mt-1 w-full accent-[var(--phase-0-accent)]"
                aria-label={t("ageSimulation", { age: ws.activeAge })}
              />
            </div>
            {ws.simulatedAgeOffset > 0 && (
              <ActionButton
                lockMs={120}
                onClick={() => ws.setSimulatedAgeOffset(0)}
                className="inline-flex items-center gap-1 rounded-[6px] border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
              >
                {t("reset")}
              </ActionButton>
            )}
          </div>

          <div
            className={`${
              ws.mobileToolsOpen ? "flex" : "hidden"
            } flex-wrap items-center gap-4 text-xs sm:justify-end lg:col-span-3`}
          >
            {ws.canEdit && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-foreground">
                <input
                  type="checkbox"
                  checked={ws.profile.sabbathEnabled}
                  onChange={(e) =>
                    void ws.updateProfileQuick({ sabbathEnabled: e.target.checked })
                  }
                />
                {t("sabbathGuard")}
              </label>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
              <input
                type="checkbox"
                checked={ws.hideRest}
                onChange={(e) => ws.setHideRest(e.target.checked)}
              />
              {t("hideRest")}
            </label>
            <button
              type="button"
              onClick={ws.toggleMotionPref}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[7px] border border-border bg-secondary px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Sparkles className="h-3 w-3 text-[var(--phase-0-accent)]" aria-hidden="true" />
              <span>
                {ws.motionPref === "dynamic"
                  ? ws.locale === "id"
                    ? "Animasi: Dinamis"
                    : "Motion: Dynamic"
                  : ws.locale === "id"
                    ? "Animasi: Tenang"
                    : "Motion: Calm"}
              </span>
            </button>
          </div>
        </div>

        {/* Collapsible Panels (Code-Split Lazy Modules) */}
        <div ref={panelRef}>
          {ws.openPanel === "sheets" && (
            <ScheduleSheetsPanel
              canEdit={ws.canEdit}
              syncBusy={ws.syncBusy}
              profile={ws.profile}
              blocks={ws.blocks}
              customCatalogItems={ws.customCatalogItems}
              modePreset={ws.modePreset}
              activeAge={ws.activeAge}
              todayIso={ws.todayIso}
              onClose={() => ws.setOpenPanel("none")}
              onExportDesignerPDF={ws.handleExportDesignerPDF}
              onCopyGoogleSheetsTable={ws.handleCopyGoogleSheetsTable}
              onImportGoogleSheetsCSV={ws.handleImportGoogleSheetsCSV}
              onImportJSONBackup={ws.handleImportJSONBackup}
              onEnsureCatalogMapLoaded={ws.ensureCatalogMapLoaded}
              onCopyAppsScript={ws.handleCopyAppsScript}
              onUpdateWebhookUrl={(url) =>
                void ws.updateProfileQuick({ googleSheetWebhookUrl: url })
              }
              onDirectGoogleSheetsSync={ws.handleDirectGoogleSheetsSync}
            />
          )}

          {ws.openPanel === "roadmap" && (
            <ScheduleRoadmapPanel
              roadmapSkills={ws.roadmapSkills}
              activeAge={ws.activeAge}
              activeAgeBand={ws.activeAgeBand}
              locale={ws.locale}
              canEdit={ws.canEdit}
              onAdaptBlocksToActiveAge={ws.handleAdaptBlocksToActiveAge}
            />
          )}

          {ws.openPanel === "settings" && ws.canEdit && (
            <ScheduleSettingsPanel
              profile={ws.profile}
              days={ws.days}
              presetLabel={ws.presetLabel}
              schoolEditMode={ws.schoolEditMode}
              setSchoolEditMode={ws.setSchoolEditMode}
              uniformStart={ws.uniformStart}
              setUniformStart={ws.setUniformStart}
              uniformEnd={ws.uniformEnd}
              setUniformEnd={ws.setUniformEnd}
              uniformFriEnd={ws.uniformFriEnd}
              setUniformFriEnd={ws.setUniformFriEnd}
              napStart={ws.napStart}
              setNapStart={ws.setNapStart}
              napDuration={ws.napDuration}
              setNapDuration={ws.setNapDuration}
              napDays={ws.napDays}
              setNapDays={ws.setNapDays}
              onUpdateSchoolWindow={ws.updateSchoolWindow}
              onApplyUniformSchoolHours={ws.handleApplyUniformSchoolHours}
              onApplyUniformAfternoonNap={ws.handleApplyUniformAfternoonNap}
              onClearAfternoonNap={ws.handleClearAfternoonNap}
              onRegenerateTemplate={ws.handleRegenerateTemplate}
              onClearCurrentModeBlocks={ws.handleClearCurrentModeBlocks}
            />
          )}
        </div>

        {/* Weekly Metrics Strip */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
          <span className="font-semibold text-foreground">
            {t("summary", {
              hours: ws.weeklyMetrics.totalActiveHours,
              skills: ws.weeklyMetrics.uniqueSkillCount,
              modules: ws.weeklyMetrics.totalModulesChecked,
              logs: ws.recentLogs.length,
            })}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ws.weeklyMetrics.sortedCats.slice(0, 8).map(([catKey, mins]) => {
              const meta = CATEGORY_THEME[catKey];
              const Icon = meta.icon;
              const isSpotlight = ws.spotlightCat === catKey;
              return (
                <button
                  key={catKey}
                  type="button"
                  onMouseEnter={() => ws.setSpotlightCat(catKey)}
                  onMouseLeave={() => ws.setSpotlightCat(null)}
                  onClick={() => ws.setSpotlightCat((cur) => (cur === catKey ? null : catKey))}
                  style={getCategoryCssVars(catKey)}
                  data-selected={isSpotlight ? "true" : "false"}
                  className="cat-choice-pill inline-flex cursor-pointer items-center gap-1 rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold"
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {t(`cat_${catKey}`)}: {(mins / 60).toFixed(1)}
                  {t("hoursShort")}
                </button>
              );
            })}
          </div>
        </div>

        {ws.conflictsMap.size > 0 && (
          <div className="flex flex-col justify-between gap-2 rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] p-3 sm:flex-row sm:items-center">
            <p className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[var(--phase-3-accent)]"
                aria-hidden="true"
              />
              {t("sabbathConflictText", {
                count: ws.conflictsMap.size,
                sunset: minutesToHHMM(ws.sabbathWindow.fridaySunsetMin),
                prep: minutesToHHMM(ws.sabbathWindow.prepStartMin),
              })}
            </p>
            {ws.canEdit && (
              <ActionButton
                onClick={ws.handleAutoFixSabbath}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[7px] bg-[var(--phase-3-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90"
              >
                {t("autoFixSabbath")}
              </ActionButton>
            )}
          </div>
        )}

        {ws.travelConflictsMap.size > 0 && (() => {
          const firstConflict = Array.from(ws.travelConflictsMap.values())[0];
          const targetBlk = ws.blocks.find((b) => b.id === firstConflict?.blockId);
          return (
            <div
              data-travel-conflict-banner
              className="flex flex-col justify-between gap-2.5 rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)]/75 p-3 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <p className="inline-flex items-start gap-2 text-xs font-semibold text-foreground">
                  <Car
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-3-accent)]"
                    aria-hidden="true"
                  />
                  <span>
                    {ws.locale === "id"
                      ? `${ws.travelConflictsMap.size} transisi jadwal di luar rumah belum punya jeda berangkat cukup (${firstConflict.previousBlockTitle} → ${targetBlk?.objectTitle ?? "Aktivitas"} butuh jeda ${firstConflict.requiredGapMin}m, saat ini ${firstConflict.actualGapMin}m).`
                      : `${ws.travelConflictsMap.size} off-site transition(s) lack enough travel buffer (${firstConflict.previousBlockTitle} → ${targetBlk?.objectTitle ?? "Activity"} needs ${firstConflict.requiredGapMin}m, currently ${firstConflict.actualGapMin}m).`}
                  </span>
                </p>
                <p className="inline-flex items-center gap-1.5 pl-6 text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
                  <span>
                    {ws.locale === "id"
                      ? "Patuh UU PDP (UU No. 27/2022): hanya estimasi menit perjalanan yang disimpan — tanpa alamat rumah atau GPS anak."
                      : "UU PDP Compliant: only abstract travel minutes are stored — zero home addresses or child GPS."}
                  </span>
                </p>
              </div>
              {ws.canEdit && (
                <ActionButton
                  onClick={ws.handleAutoSequenceOverlaps}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[7px] bg-[var(--phase-3-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90"
                >
                  {ws.locale === "id" ? "Beri Jeda Otomatis" : "Auto-Space Travel Gaps"}
                </ActionButton>
              )}
            </div>
          );
        })()}
            </div>
          </div>
        </div>
      </section>

      {/* Today's Path Focus Strip */}
      <ScheduleTodaysPath
        todaysPath={ws.todaysPath}
        nextBlock={ws.nextBlock}
        nextBlockStatus={ws.nextBlockStatus}
        todaysDoneCount={ws.todaysDoneCount}
        todaysPct={ws.todaysPct}
        profile={ws.profile}
        activeAge={ws.activeAge}
        locale={ws.locale}
        canEdit={ws.canEdit}
        onOpenBlockDrawer={ws.openBlockDrawer}
        onOpenTimePopover={(blk) => ws.setTimePopoverBlockId(blk.id)}
      />

      {/* Board View Switcher (Kartu Mingguan vs Timeline Jam) + Drag & Drop Safety Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] px-3 py-2">
        <div
          role="group"
          aria-label={ws.locale === "id" ? "Mode tampilan jadwal" : "Schedule board view mode"}
          className="inline-flex items-center rounded-[8px] border border-border bg-secondary/60 p-0.5"
        >
          <button
            type="button"
            aria-pressed={ws.boardView === "matrix"}
            onClick={() => ws.handleSelectBoardView("matrix")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
              ws.boardView === "matrix"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ws.locale === "id" ? "Kartu Mingguan" : "Weekly Cards"}</span>
          </button>
          <button
            type="button"
            aria-pressed={ws.boardView === "timeline"}
            onClick={() => ws.handleSelectBoardView("timeline")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
              ws.boardView === "timeline"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ws.locale === "id" ? "Timeline Jam" : "Hourly Timeline"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ws.mobileDay !== ws.todayDowIdx && (
            <button
              type="button"
              data-jump-today
              onClick={() => {
                ws.jumpToToday();
                centerTodayTabHorizontally("smooth");
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--today-col-border)] bg-[var(--today-col-header-bg)] px-3 py-1.5 text-xs font-bold text-[var(--today-col-accent)] transition-colors hover:bg-[var(--today-col-bg-hover)] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-ring lg:hidden"
            >
              <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ws.locale === "id" ? "Kembali ke Hari Ini" : "Jump to Today"}</span>
            </button>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={ws.canEdit && ws.dragModeEnabled}
            onClick={ws.handleToggleDragMode}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-ring ${
              ws.canEdit && ws.dragModeEnabled
                ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                : "border-border bg-secondary/70 text-foreground hover:bg-accent"
            }`}
          >
            <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {ws.locale === "id"
                ? `Geser Jadwal: ${ws.canEdit && ws.dragModeEnabled ? "AKTIF" : "MATI"}`
                : `Drag & Drop: ${ws.canEdit && ws.dragModeEnabled ? "ON" : "OFF"}`}
            </span>
          </button>
        </div>
      </div>

      {/* Sticky Mobile (snap-scroll, Today centered) & Tablet (7-col studio strip) Day Selector */}
      <nav
        ref={dayStripRef}
        aria-label={ws.locale === "id" ? "Pilih hari jadwal" : "Select schedule day"}
        className="sticky top-16 z-30 -mx-4 flex snap-x snap-mandatory gap-1.5 overflow-x-auto border-y border-border/70 bg-background/95 px-4 py-2 backdrop-blur-md md:-mx-6 md:grid md:grid-cols-7 md:gap-2 md:overflow-visible md:px-6 lg:hidden"
      >
        {ws.days.map((d, idx) => {
          const count = ws.visibleBlocks.filter((b) => b.dayOfWeek === idx).length;
          const isToday = idx === ws.todayDowIdx;
          const isSelected = ws.mobileDay === idx;
          const shortDate = ws.weekDates[idx] ? formatShortDayDate(ws.weekDates[idx], ws.locale) : "";
          return (
            <button
              key={d}
              ref={isToday ? todayTabRef : undefined}
              type="button"
              data-day-tab={idx}
              data-today={isToday ? "true" : undefined}
              data-active={isSelected ? "true" : undefined}
              aria-current={isToday ? "date" : undefined}
              aria-pressed={isSelected}
              onClick={() => ws.setMobileDay(idx)}
              className={`inline-flex shrink-0 cursor-pointer snap-center flex-col items-start justify-between gap-0.5 rounded-[9px] border px-3 py-1.5 text-left transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-ring md:w-full md:px-2 ${
                isToday && isSelected
                  ? "border-[var(--today-col-border)] bg-[var(--today-col-badge-bg)] text-[var(--today-col-badge-fg)] shadow-xs"
                  : isToday
                    ? "border-[var(--today-col-border)] bg-[var(--today-col-header-bg)] text-[var(--today-col-accent)] hover:bg-[var(--today-col-bg-hover)]"
                    : isSelected
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border bg-[var(--node-surface)] text-foreground hover:border-[var(--phase-0-border)]"
              }`}
            >
              <span className="flex w-full items-center justify-between gap-1">
                <span className="truncate text-xs font-bold leading-tight">{d}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums ${
                    isToday && isSelected
                      ? "bg-black/15 text-[var(--today-col-badge-fg)] dark:bg-white/25"
                      : isToday
                        ? "border border-[var(--today-col-border-soft)] bg-[var(--node-surface)]/85 text-[var(--today-col-accent)]"
                        : isSelected
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {count}
                </span>
              </span>
              <span className="flex w-full flex-wrap items-center justify-between gap-1">
                <span
                  className={`font-mono text-[10px] font-medium tabular-nums ${
                    isToday && isSelected
                      ? "text-[var(--today-col-badge-fg)]"
                      : isToday
                        ? "text-[var(--today-col-accent)]"
                        : isSelected
                          ? "text-primary-foreground/85"
                          : "text-muted-foreground"
                  }`}
                >
                  {shortDate}
                </span>
                {isToday && (
                  <span
                    className={`whitespace-nowrap rounded-[4px] px-1 py-0.2 text-[9px] font-bold tracking-tight ${
                      isSelected
                        ? "bg-black/15 text-[var(--today-col-badge-fg)] dark:bg-white/25"
                        : "bg-[var(--today-col-badge-bg)] text-[var(--today-col-badge-fg)]"
                    }`}
                  >
                    {ws.locale === "id" ? "Hari Ini" : "Today"}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Empty Week State */}
      {ws.canEdit && ws.visibleBlocks.length === 0 && (
        <section className="grid grid-cols-1 items-center gap-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4 sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)] sm:p-5">
          <HairlineFigureHost
            src="/hairline/week.js"
            label={tux("figureLabel")}
            className="mx-auto w-full max-w-[240px]"
          />
          <div className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-foreground">{tux("emptyWeekTitle")}</h2>
              <p className="mt-1 max-w-[56ch] text-xs leading-relaxed text-muted-foreground">
                {tux("emptyWeekDesc")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ActionButton
                onClick={() => ws.openBlockDrawer(null, "edit", 0)}
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                {t("addActivityBtn")}
              </ActionButton>
              <ActionButton
                onClick={ws.handleRegenerateTemplate}
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-[var(--node-surface)] px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
              >
                {t("regenerateTemplate", { mode: ws.presetLabel })}
              </ActionButton>
            </div>
          </div>
        </section>
      )}

      {/* 7-Day Schedule Board: Weekly Matrix Cards OR Hourly Timeline View */}
      {ws.boardView === "timeline" ? (
        <ScheduleTimelineView
          days={ws.days}
          visibleBlocks={ws.visibleBlocks}
          profile={ws.profile}
          activeAge={ws.activeAge}
          locale={ws.locale}
          canEdit={ws.canEdit}
          dragModeEnabled={ws.dragModeEnabled}
          mobileDay={ws.mobileDay}
          todayDowIdx={ws.todayDowIdx}
          todayIso={ws.todayIso}
          weekDates={ws.weekDates}
          nowMinOfDay={ws.nowMinOfDay}
          sabbathWindow={ws.sabbathWindow}
          conflictsMap={ws.conflictsMap}
          travelConflictsMap={ws.travelConflictsMap}
          sameDayOverlapCount={ws.sameDayOverlapCount}
          spotlightCat={ws.spotlightCat}
          onAutoSequenceOverlaps={ws.handleAutoSequenceOverlaps}
          onOpenBlockDrawer={ws.openBlockDrawer}
          onOpenTimePopover={(blk) => ws.setTimePopoverBlockId(blk.id)}
          onToggleDoneToday={ws.handleToggleDoneToday}
          onDropBlockAt={ws.handleDropBlockAt}
          onRequireLogin={() => triggerLoginModal()}
        />
      ) : (
        <ScheduleMatrixView
          boardRef={boardRef}
          days={ws.days}
          visibleBlocks={ws.visibleBlocks}
          profile={ws.profile}
          activeAge={ws.activeAge}
          locale={ws.locale}
          canEdit={ws.canEdit}
          dragModeEnabled={ws.dragModeEnabled}
          mobileDay={ws.mobileDay}
          todayDowIdx={ws.todayDowIdx}
          todayIso={ws.todayIso}
          weekDates={ws.weekDates}
          sabbathWindow={ws.sabbathWindow}
          conflictsMap={ws.conflictsMap}
          travelConflictsMap={ws.travelConflictsMap}
          syllabusMap={ws.syllabusMap}
          spotlightCat={ws.spotlightCat}
          onOpenBlockDrawer={ws.openBlockDrawer}
          onOpenTimePopover={(blk) => ws.setTimePopoverBlockId(blk.id)}
          onNudgeBlockTime={ws.handleNudgeBlockTime}
          onToggleDoneToday={ws.handleToggleDoneToday}
          onDropBlockAt={(blockId, dayIdx) => ws.handleDropBlockAt(blockId, dayIdx)}
          onRequireLogin={() => triggerLoginModal()}
        />
      )}

      {/* Edit-in-Place Quick Time Adjustment Modal (Single day or uniform across matching days) */}
      {ws.canEdit && ws.timePopoverBlock && (
        <ScheduleInlineTimePopover
          block={ws.timePopoverBlock}
          blocks={ws.blocks}
          profile={ws.profile}
          activeAge={ws.activeAge}
          days={ws.days}
          locale={ws.locale}
          onClose={() => ws.setTimePopoverBlockId(null)}
          onSaveSingle={ws.handleSaveBlock}
          onSaveBatch={ws.handleSaveBlocksBatch}
          onOpenFullEdit={(blk) => ws.openBlockDrawer(blk, "edit")}
        />
      )}

      {ws.canEdit && ws.profileModalOpen && (
        <ProfileManagerModal
          open={ws.profileModalOpen}
          onClose={() => ws.setProfileModalOpen(false)}
          profiles={ws.profiles}
          activeProfile={ws.profile}
          authEmail={ws.user?.email ?? null}
          onSwitchProfile={(id) => void ws.switchProfile(id)}
          onSaveProfile={ws.handleSaveProfileModal}
          onDeleteProfile={ws.handleDeleteProfile}
        />
      )}

      {ws.drawerOpen && (
        <ActivityMentorDrawer
          open={ws.drawerOpen}
          readOnly={!ws.canEdit}
          initialTab={ws.drawerTab}
          initialDay={ws.drawerInitialDay}
          block={ws.activeBlock}
          profile={ws.profile}
          activeAge={ws.activeAge}
          modePreset={ws.modePreset}
          blocks={ws.blocks}
          syllabusMap={ws.syllabusMap}
          userId={ws.user?.id}
          onClose={() => ws.setDrawerOpen(false)}
          onSaveBlock={ws.handleSaveBlock}
          onSaveBlocksBatch={ws.handleSaveBlocksBatch}
          onDeleteBlock={ws.handleDeleteBlock}
          onSaveSyllabus={ws.handleSaveSyllabus}
          onApplyAiMutations={ws.handleApplyAiMutations}
          onCustomCatalogCreated={(item) => {
            ws.setCustomCatalogItems((prev) => [...prev, item]);
            ws.setCatalogCount((c) => c + 1);
            notify.created(tt("catalogCreated"), {
              description: item.title,
              category: item.category,
            });
          }}
        />
      )}
    </div>
  );
}
