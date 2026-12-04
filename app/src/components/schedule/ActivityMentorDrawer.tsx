"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  X,
  ListChecks,
  PlayCircle,
  Flame,
  Bot,
  Pencil,
  CheckSquare,
  Square,
  Plus,
  ExternalLink,
  Timer,
  Pause,
  RotateCcw,
  Send,
  Database,
  Sparkles,
  Bell,
  ArrowRight,
  Trash2,
  Clock,
  Lock,
  AlertTriangle,
  Wand2,
  Zap,
  Car,
  Home,
  Wifi,
  ShieldCheck,
} from "lucide-react";
import type {
  ActivityLocationMode,
  ActivitySyllabusProgress,
  AiAssistantTelemetry,
  AiClientMutation,
  LearnerProfile,
  ResolvedCatalogObject,
  ScheduleBlock,
  ScheduleCatalogObject,
  ScheduleCategory,
  SyllabusModuleItem,
} from "@/types/schedule";
import { buildActivityBlueprint } from "@/lib/activity-syllabus";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import { findSmartOpenSlot, findSmartOpenSlotAcrossWeek } from "@/lib/schedule-defaults";
import { localizeScheduleBlockTitle } from "@/lib/schedule-i18n";
import {
  getEffectiveTravelAfterMin,
  getEffectiveTravelBeforeMin,
  inferDefaultLocationMode,
} from "@/lib/schedule-timeline";
import { hhmmToMinutes, minutesToHHMM } from "@/lib/sunset-sabbath";
import { generateUlid } from "@/lib/ulid";
import { ActionButton } from "@/components/ui/action-button";
import { triggerLoginModal } from "@/components/auth/login-button";
import { animateSurfaceEntrance } from "@/lib/motion";
import { ScheduleObjectSearch } from "./ScheduleObjectSearch";
import { SkillQuizArenaPanel } from "./SkillQuizArenaPanel";

const QUICK_DURATIONS = [15, 30, 45, 60, 90, 120];
const CATEGORIES: ScheduleCategory[] = [
  "math",
  "music",
  "sports",
  "ai_tech",
  "finance_biz",
  "communication",
  "learning_meta",
  "wellness",
  "school",
  "sabbath",
  "play",
  "rest",
];

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  telemetry?: AiAssistantTelemetry;
}

interface ActivityMentorDrawerProps {
  open: boolean;
  readOnly?: boolean;
  initialTab: "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit";
  initialDay?: number;
  block: ScheduleBlock | null;
  profile: LearnerProfile;
  activeAge: number;
  modePreset: string;
  blocks: ScheduleBlock[];
  syllabusMap: Record<string, ActivitySyllabusProgress>;
  userId?: string | null;
  onClose: () => void;
  onSaveBlock: (block: ScheduleBlock) => Promise<void>;
  onSaveBlocksBatch?: (blocks: ScheduleBlock[]) => Promise<void>;
  onDeleteBlock: (block: ScheduleBlock) => Promise<void>;
  onSaveSyllabus: (progress: ActivitySyllabusProgress) => Promise<void>;
  onApplyAiMutations: (mutations: AiClientMutation[]) => Promise<void>;
  onCustomCatalogCreated: (item: ScheduleCatalogObject) => void;
}

function findSimilarWeeklyBlocks(
  target: ScheduleBlock | null,
  allBlocks: ScheduleBlock[],
  modePreset: string
): ScheduleBlock[] {
  if (!target) return [];
  const normKey = (title: string) =>
    title
      .toLowerCase()
      .replace(/\([^)]*\)/g, "")
      .replace(/·.*/g, "")
      .trim();
  const targetKey = normKey(target.objectTitle);
  return allBlocks.filter((b) => {
    if (b.deletedAt || b.modePreset !== modePreset) return false;
    if (b.id === target.id) return true;
    if (b.category !== target.category) return false;
    if (target.category === "school") return true;
    // Match strictly by exact catalogObjectId OR exact normalized title (NEVER broad parent skillSlug!)
    if (target.catalogObjectId && b.catalogObjectId === target.catalogObjectId) return true;
    return targetKey.length >= 3 && normKey(b.objectTitle) === targetKey;
  });
}

export function ActivityMentorDrawer({
  open,
  readOnly = false,
  initialTab,
  initialDay = 0,
  block,
  profile,
  activeAge,
  modePreset,
  blocks,
  syllabusMap,
  userId,
  onClose,
  onSaveBlock,
  onSaveBlocksBatch,
  onDeleteBlock,
  onSaveSyllabus,
  onApplyAiMutations,
  onCustomCatalogCreated,
}: ActivityMentorDrawerProps) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const days = useMemo(
    () => [t("day0"), t("day1"), t("day2"), t("day3"), t("day4"), t("day5"), t("day6")],
    [t]
  );

  const [tab, setTab] = useState<"syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit">(
    initialTab
  );

  const [newModTitle, setNewModTitle] = useState("");
  const [newModMin, setNewModMin] = useState(20);
  const [timerSec, setTimerSec] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const [formTitle, setFormTitle] = useState("");
  const [formI18nTitles, setFormI18nTitles] = useState<{ id: string; en: string } | undefined>(
    undefined
  );
  const [formSkillSlug, setFormSkillSlug] = useState<string | null>(null);
  const [formCatalogId, setFormCatalogId] = useState<string | null>(null);
  const [formCategory, setFormCategory] = useState<ScheduleCategory>("learning_meta");
  const [formDay, setFormDay] = useState(0);
  const [formStart, setFormStart] = useState("15:30");
  const [formEnd, setFormEnd] = useState("16:00");
  const [formNotes, setFormNotes] = useState("");
  const [formLocked, setFormLocked] = useState(false);
  const [formSabbathPolicy, setFormSabbathPolicy] =
    useState<ScheduleBlock["sabbathPolicy"]>("protect");
  const [formLocationMode, setFormLocationMode] = useState<ActivityLocationMode>("home");
  const [formTravelBefore, setFormTravelBefore] = useState(0);
  const [formTravelAfter, setFormTravelAfter] = useState(0);
  const [applyScope, setApplyScope] = useState<"single" | "all_similar">("single");
  const [autoSmartTime, setAutoSmartTime] = useState(false);
  const [smartDurationMin, setSmartDurationMin] = useState(30);
  const [formError, setFormError] = useState("");

  const similarBlocks = useMemo(
    () => findSimilarWeeklyBlocks(block, blocks, modePreset),
    [block, blocks, modePreset]
  );

  const smartSlot = useMemo(() => {
    if (!autoSmartTime) return null;
    return (
      findSmartOpenSlot({
        dayOfWeek: formDay,
        durationMin: smartDurationMin,
        category: formCategory,
        existingBlocks: blocks,
        profile,
        modePreset,
        excludeBlockId: block?.id,
      }) ??
      findSmartOpenSlotAcrossWeek({
        durationMin: smartDurationMin,
        category: formCategory,
        existingBlocks: blocks,
        profile,
        modePreset,
        excludeBlockId: block?.id,
      })
    );
  }, [autoSmartTime, formDay, smartDurationMin, formCategory, blocks, profile, modePreset, block?.id]);

  const effectiveDay = autoSmartTime && smartSlot ? smartSlot.dayOfWeek : formDay;
  const formStartMin = autoSmartTime && smartSlot ? smartSlot.startMin : hhmmToMinutes(formStart);
  const formEndMin = autoSmartTime && smartSlot ? smartSlot.endMin : hhmmToMinutes(formEnd);
  const timeRangeInvalid = formEndMin <= formStartMin;

  const overlappingBlocks = useMemo(() => {
    if (timeRangeInvalid) return [];
    const excludeIds = new Set<string>();
    if (block) excludeIds.add(block.id);
    if (block && applyScope === "all_similar") {
      for (const s of similarBlocks) excludeIds.add(s.id);
    }
    return blocks
      .filter(
        (b) =>
          !b.deletedAt &&
          b.modePreset === modePreset &&
          b.dayOfWeek === effectiveDay &&
          !excludeIds.has(b.id) &&
          b.startMin < formEndMin &&
          b.endMin > formStartMin
      )
      .sort((a, b) => a.startMin - b.startMin);
  }, [blocks, modePreset, effectiveDay, formStartMin, formEndMin, timeRangeInvalid, block, applyScope, similarBlocks]);

  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const drawerPanelRef = useRef<HTMLDivElement>(null);

  const hasBlock = Boolean(block);
  useEffect(() => {
    if (open) {
      animateSurfaceEntrance(drawerPanelRef.current);
    }
    const nextTab = readOnly
      ? hasBlock
        ? initialTab === "edit" || initialTab === "ai"
          ? "syllabus"
          : initialTab
        : "syllabus"
      : hasBlock
        ? initialTab
        : initialTab === "edit"
          ? "edit"
          : "ai";
    queueMicrotask(() => setTab(nextTab));
  }, [initialTab, hasBlock, open, readOnly]);

  useEffect(() => {
    setFormError("");
    if (block) {
      setFormTitle(localizeScheduleBlockTitle(block.objectTitle, locale, block.i18nTitles, profile.gradeLabel, activeAge));
      setFormI18nTitles(block.i18nTitles);
      setFormSkillSlug(block.skillSlug ?? null);
      setFormCatalogId(block.catalogObjectId ?? null);
      setFormCategory(block.category);
      setFormDay(block.dayOfWeek);
      setFormStart(minutesToHHMM(block.startMin));
      setFormEnd(minutesToHHMM(block.endMin));
      setFormNotes(block.notes);
      setFormLocked(block.isLocked);
      setFormSabbathPolicy(block.sabbathPolicy);
      const inferredLoc = inferDefaultLocationMode(block);
      setFormLocationMode(inferredLoc);
      setFormTravelBefore(getEffectiveTravelBeforeMin(block));
      setFormTravelAfter(getEffectiveTravelAfterMin(block));
      setTimerSec(Math.max(5, block.endMin - block.startMin) * 60);
      setTimerRunning(false);
      setApplyScope("single");
      setAutoSmartTime(false);
      setSmartDurationMin(Math.max(15, block.endMin - block.startMin));
    } else {
      setFormTitle("");
      setFormI18nTitles(undefined);
      setFormSkillSlug(null);
      setFormCatalogId(null);
      setFormCategory("learning_meta");
      setFormDay(Math.max(0, Math.min(6, initialDay)));
      setFormStart("15:30");
      setFormEnd("16:00");
      setFormNotes("");
      setFormLocked(false);
      setFormSabbathPolicy("protect");
      setFormLocationMode("home");
      setFormTravelBefore(0);
      setFormTravelAfter(0);
      setAutoSmartTime(true);
      setSmartDurationMin(30);
    }
  }, [block, initialDay, open, locale, profile.gradeLabel, activeAge]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const blueprint = useMemo(
    () => (block ? buildActivityBlueprint(block, activeAge, profile.longTermGoal, locale, profile.gradeLabel) : null),
    [block, activeAge, profile.longTermGoal, profile.gradeLabel, locale]
  );

  const currentProgress: ActivitySyllabusProgress | null = useMemo(() => {
    if (!block) return null;
    return (
      syllabusMap[block.id] ?? {
        id: generateUlid(),
        profileId: profile.id,
        blockId: block.id,
        skillSlug: block.skillSlug ?? null,
        checkedModuleIds: [],
        customModules: [],
        targetMasteryWeeks: blueprint?.targetMasteryWeeks ?? 8,
        reminderEnabled: true,
        reminderMinutesBefore: 15,
        notes: "",
        version: 1,
        updatedAt: new Date().toISOString(),
      }
    );
  }, [block, syllabusMap, profile.id, blueprint?.targetMasteryWeeks]);

  const allModules: SyllabusModuleItem[] = useMemo(() => {
    if (!blueprint) return [];
    return [...blueprint.modules, ...(currentProgress?.customModules ?? [])];
  }, [blueprint, currentProgress]);

  const checkedSet = useMemo(
    () => new Set(currentProgress?.checkedModuleIds ?? []),
    [currentProgress]
  );
  const doneCount = allModules.filter((m) => checkedSet.has(m.id)).length;
  const pctDone = allModules.length > 0 ? Math.round((doneCount / allModules.length) * 100) : 0;

  if (!open) return null;

  // 1-Click Live Time Shift right from Drawer Header (supports Single or Uniform Bulk Shift!)
  const handleQuickShiftBlock = async (deltaMin: number) => {
    if (readOnly) {
      triggerLoginModal();
      return;
    }
    if (!block) return;
    const nowIso = new Date().toISOString();
    const targets =
      applyScope === "all_similar" && similarBlocks.length > 1 ? similarBlocks : [block];
    const updatedList = targets.map((b) => {
      const dur = Math.max(15, b.endMin - b.startMin);
      const nextStart = Math.max(0, Math.min(1439 - dur, b.startMin + deltaMin));
      return {
        ...b,
        startMin: nextStart,
        endMin: nextStart + dur,
        version: b.version + 1,
        updatedAt: nowIso,
      };
    });
    if (updatedList.length > 1 && onSaveBlocksBatch) {
      await onSaveBlocksBatch(updatedList);
    } else if (updatedList[0]) {
      await onSaveBlock(updatedList[0]);
    }
  };

  const toggleModule = async (moduleId: string) => {
    if (readOnly) {
      triggerLoginModal();
      return;
    }
    if (!currentProgress) return;
    const nextIds = checkedSet.has(moduleId)
      ? currentProgress.checkedModuleIds.filter((id) => id !== moduleId)
      : [...currentProgress.checkedModuleIds, moduleId];
    await onSaveSyllabus({
      ...currentProgress,
      checkedModuleIds: nextIds,
      version: currentProgress.version + 1,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddCustomModule = async () => {
    if (readOnly) {
      triggerLoginModal();
      return;
    }
    if (!currentProgress || !newModTitle.trim()) return;
    const nextMod: SyllabusModuleItem = {
      id: `custom-${generateUlid().slice(-8)}`,
      title: newModTitle.trim(),
      objective: newModTitle.trim(),
      estimatedMin: newModMin,
      kind: "custom",
    };
    await onSaveSyllabus({
      ...currentProgress,
      customModules: [...currentProgress.customModules, nextMod],
      version: currentProgress.version + 1,
      updatedAt: new Date().toISOString(),
    });
    setNewModTitle("");
  };

  const handleUpdateReminder = async (patch: Partial<ActivitySyllabusProgress>) => {
    if (readOnly) {
      triggerLoginModal();
      return;
    }
    if (!currentProgress) return;
    await onSaveSyllabus({
      ...currentProgress,
      ...patch,
      version: currentProgress.version + 1,
      updatedAt: new Date().toISOString(),
    });
  };

  const sendAiPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || chatBusy) return;
    const nextHistory: ChatMsg[] = [...chatMessages, { role: "user", content: clean }];
    setChatMessages(nextHistory);
    setChatInput("");
    setChatBusy(true);

    try {
      const res = await fetch("/api/schedule/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          profile,
          blocks,
          activeBlockId: block?.id ?? null,
          modePreset,
          syllabusMap,
          locale,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        mutations?: AiClientMutation[];
        telemetry?: AiAssistantTelemetry;
        error?: string;
      };

      if (Array.isArray(data.mutations) && data.mutations.length > 0) {
        await onApplyAiMutations(data.mutations);
      }

      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply || data.error || "No response.",
          telemetry: data.telemetry,
        },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: t("offlineIndexedDb"),
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  const handleSelectCatalogObject = (resolved: ResolvedCatalogObject) => {
    setFormTitle(localizeScheduleBlockTitle(resolved.title, locale, resolved.i18nTitles));
    setFormI18nTitles(resolved.i18nTitles);
    setFormSkillSlug(resolved.parentSkillSlug === "custom" ? null : resolved.parentSkillSlug);
    setFormCatalogId(resolved.id);
    setFormCategory(resolved.category);
    setFormNotes(resolved.adaptedGuidance);
    const dur = Math.max(15, resolved.recommendedDurationMin);
    setSmartDurationMin(dur);
    if (!autoSmartTime) {
      const s = hhmmToMinutes(formStart);
      setFormEnd(minutesToHHMM(Math.min(1439, s + dur)));
    }
    setFormSabbathPolicy(
      resolved.category === "rest"
        ? "rest_allowed"
        : resolved.sabbathAllowed
          ? "worship_allowed"
          : "protect"
    );
  };

  const handleJumpToFreeSlot = () => {
    const dur = Math.max(15, formEndMin > formStartMin ? formEndMin - formStartMin : smartDurationMin);
    const found = findSmartOpenSlot({
      dayOfWeek: formDay,
      durationMin: dur,
      category: formCategory,
      existingBlocks: blocks,
      profile,
      modePreset,
      excludeBlockId: block?.id,
    });
    if (found) {
      setAutoSmartTime(false);
      setFormDay(found.dayOfWeek);
      setFormStart(minutesToHHMM(found.startMin));
      setFormEnd(minutesToHHMM(found.endMin));
      setSmartDurationMin(dur);
      setFormError("");
    }
  };

  const shiftFormTime = (delta: number) => {
    setAutoSmartTime(false);
    const s = formStartMin;
    const e = formEndMin;
    const dur = Math.max(15, e - s);
    const ns = Math.max(0, Math.min(1439 - dur, s + delta));
    setFormStart(minutesToHHMM(ns));
    setFormEnd(minutesToHHMM(ns + dur));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    const startMin = formStartMin;
    const endMin = formEndMin;
    const targetDay = effectiveDay;
    if (endMin <= startMin) {
      setFormError(t("editInvalidTimeRange"));
      return;
    }
    setFormError("");

    const nowIso = new Date().toISOString();
    const next: ScheduleBlock = block
      ? {
          ...block,
          objectTitle: formTitle.trim(),
          i18nTitles: formI18nTitles,
          catalogObjectId: formCatalogId,
          skillSlug: formSkillSlug,
          category: formCategory,
          dayOfWeek: targetDay,
          startMin,
          endMin,
          isLocked: formLocked,
          sabbathPolicy: formSabbathPolicy,
          locationMode: formLocationMode,
          travelBeforeMin: formLocationMode === "onsite" ? formTravelBefore : 0,
          travelAfterMin: formLocationMode === "onsite" ? formTravelAfter : 0,
          notes: formNotes.trim(),
          version: block.version + 1,
          updatedAt: nowIso,
        }
      : {
          id: generateUlid(),
          profileId: profile.id,
          catalogObjectId: formCatalogId,
          skillSlug: formSkillSlug,
          objectTitle: formTitle.trim(),
          i18nTitles: formI18nTitles,
          category: formCategory,
          recurrenceType: "weekly",
          dayOfWeek: targetDay,
          startMin,
          endMin,
          modePreset,
          isLocked: formLocked,
          sabbathPolicy: formSabbathPolicy,
          locationMode: formLocationMode,
          travelBeforeMin: formLocationMode === "onsite" ? formTravelBefore : 0,
          travelAfterMin: formLocationMode === "onsite" ? formTravelAfter : 0,
          notes: formNotes.trim(),
          completedDates: [],
          version: 1,
          updatedAt: nowIso,
        };
    if (readOnly) {
      triggerLoginModal();
      return;
    }
    if (savingForm) return;
    setSavingForm(true);
    try {
      if (block && applyScope === "all_similar" && similarBlocks.length > 1 && onSaveBlocksBatch) {
        const batch: ScheduleBlock[] = similarBlocks.map((b) => {
          // When uniformly updating school start/end across Mon-Fri, preserve Friday's shorter end if editing Mon-Thu
          const preserveShorterFriEnd =
            b.category === "school" &&
            b.dayOfWeek === 4 &&
            block.dayOfWeek !== 4 &&
            b.endMin < endMin &&
            b.endMin > startMin;
          return {
            ...b,
            objectTitle: b.id === block.id ? formTitle.trim() : b.objectTitle,
            i18nTitles: b.id === block.id ? formI18nTitles : b.i18nTitles,
            catalogObjectId: b.id === block.id ? formCatalogId : b.catalogObjectId,
            skillSlug: b.id === block.id ? formSkillSlug : b.skillSlug,
            category: formCategory,
            dayOfWeek: b.id === block.id ? formDay : b.dayOfWeek,
            startMin,
            endMin: preserveShorterFriEnd ? b.endMin : endMin,
            isLocked: formLocked,
            sabbathPolicy: formSabbathPolicy,
            locationMode: formLocationMode,
            travelBeforeMin: formLocationMode === "onsite" ? formTravelBefore : 0,
            travelAfterMin: formLocationMode === "onsite" ? formTravelAfter : 0,
            notes: formNotes.trim(),
            version: b.version + 1,
            updatedAt: nowIso,
          };
        });
        await onSaveBlocksBatch(batch);
        onClose();
        return;
      }

      await onSaveBlock(next);
      onClose();
    } finally {
      setSavingForm(false);
    }
  };

  const fmtTimer = `${String(Math.floor(timerSec / 60)).padStart(2, "0")}:${String(
    timerSec % 60
  ).padStart(2, "0")}`;

  const tabs: Array<{
    key: "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit";
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    disabled?: boolean;
    highlight?: boolean;
  }> = [
    { key: "syllabus", label: t("tabSyllabus"), icon: ListChecks, disabled: !block },
    {
      key: "quiz",
      label: locale === "id" ? "Kuis & Arena" : "Quiz & Arena",
      icon: Zap,
      disabled: !block,
      highlight: true,
    },
    { key: "references", label: t("tabReferences"), icon: PlayCircle, disabled: !block },
    { key: "mindset", label: t("tabMindset"), icon: Flame, disabled: !block },
    { key: "ai", label: t("tabAi"), icon: Bot, disabled: readOnly },
    { key: "edit", label: block ? t("tabEdit") : t("tabAdd"), icon: Pencil, disabled: readOnly },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/55 backdrop-blur-xs sm:items-stretch"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("aiHeaderTitle")}
    >
      <div
        ref={drawerPanelRef}
        className="flex h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[18px] border-t border-[var(--node-border)] bg-[var(--node-surface)] shadow-2xl sm:h-full sm:rounded-none sm:border-l sm:border-t-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag affordance */}
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>
        {/* Header with Direct 1-Click Time Controls */}
        <div className="space-y-2 border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono font-medium text-[var(--phase-0-accent)]">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {block
                    ? `${days[block.dayOfWeek]} · ${minutesToHHMM(block.startMin)}–${minutesToHHMM(block.endMin)}`
                    : t("aiCommandCenter")}
                </span>
                {block && (
                  <span className="font-mono text-[11px]">
                    {doneCount}/{allModules.length} {t("modulesUnit")} ({pctDone}%)
                  </span>
                )}
              </div>
              <h2 className="mt-1 truncate text-base font-semibold text-foreground">
                {block ? localizeScheduleBlockTitle(block.objectTitle, locale, block.i18nTitles, profile.gradeLabel, activeAge) : t("aiHeaderTitle")}
              </h2>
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

          {block && readOnly && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--phase-3-accent)]">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t("guestDrawerLockedHint")}
              </span>
              <ActionButton
                onClick={() => {
                  onClose();
                  triggerLoginModal();
                }}
                lockMs={140}
                className="rounded-[6px] bg-[var(--phase-0-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--phase-on-accent)] hover:opacity-90"
              >
                {t("guestLoginCta")}
              </ActionButton>
            </div>
          )}

          {block && !readOnly && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
              <span className="text-muted-foreground">{t("shiftLabel")}</span>
              {[-30, -15, 15, 30].map((d) => (
                <ActionButton
                  key={d}
                  onClick={() => handleQuickShiftBlock(d)}
                  spinnerClassName="h-3 w-3"
                  className="inline-flex items-center gap-1 rounded-[5px] border border-border bg-secondary px-2 py-0.5 font-mono font-medium text-secondary-foreground transition-colors hover:bg-accent"
                >
                  {d > 0 ? `+${d}m` : `${d}m`}
                </ActionButton>
              ))}
              {similarBlocks.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setApplyScope((s) => (s === "all_similar" ? "single" : "all_similar"))
                  }
                  className={`rounded-[5px] border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                    applyScope === "all_similar"
                      ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {applyScope === "all_similar"
                    ? t("scopeUniformShort", { count: similarBlocks.length })
                    : t("scopeSingleShort")}
                </button>
              )}
              {tab !== "edit" && (
                <button
                  type="button"
                  onClick={() => setTab("edit")}
                  className="ml-auto inline-flex items-center gap-1 rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2 py-0.5 font-medium text-[var(--phase-1-accent)] transition-opacity hover:opacity-90"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  {t("tabEdit")}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-border bg-secondary/40 px-3 py-2">
          {tabs
            .filter((tb) => !tb.disabled)
            .map((tb) => {
              const Icon = tb.icon;
              const active = tab === tb.key;
              return (
                <button
                  key={tb.key}
                  type="button"
                  onClick={() => setTab(tb.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)] shadow-xs"
                      : tb.highlight
                        ? "border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/70 text-[var(--phase-0-accent)] hover:bg-[var(--phase-0-tint)]"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {tb.label}
                </button>
              );
            })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === "quiz" && block && (
            <SkillQuizArenaPanel
              block={block}
              activeAge={activeAge}
              locale={locale}
              profileId={profile.id}
            />
          )}
          {tab === "syllabus" && blueprint && currentProgress && (
            <div className="space-y-5">
              <div className="space-y-3 rounded-[10px] border border-border bg-secondary/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {t("masteryTarget", { band: blueprint.ageBandLabel })}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {blueprint.measurableTarget}
                    </p>
                  </div>
                  <span className="rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--phase-2-accent)]">
                    {t("completedPct", { pct: pctDone })}
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${pctDone}%`,
                      backgroundColor: "var(--phase-2-accent)",
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex items-center gap-2">
                    <Timer className="h-4 w-4 text-[var(--phase-0-accent)]" aria-hidden="true" />
                    <span className="font-mono text-sm font-semibold text-foreground">
                      {fmtTimer}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTimerRunning((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-[var(--node-surface)] px-2 py-1 text-[11px] font-medium text-foreground hover:bg-accent"
                    >
                      {timerRunning ? (
                        <>
                          <Pause className="h-3 w-3" /> {t("focusPause")}
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3 w-3" /> {t("focusStart")}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTimerRunning(false);
                        setTimerSec(blueprint.targetSessionMin * 60);
                      }}
                      aria-label={t("reset")}
                      className="rounded-[6px] border border-border bg-[var(--node-surface)] p-1 text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-muted-foreground">
                    {t("targetFinish")}
                    <input
                      type="number"
                      min={1}
                      max={52}
                      value={currentProgress.targetMasteryWeeks}
                      onChange={(e) =>
                        void handleUpdateReminder({
                          targetMasteryWeeks: Math.max(1, Number(e.target.value) || 6),
                        })
                      }
                      className="w-14 rounded-[6px] border border-border bg-background px-2 py-0.5 font-mono text-xs text-foreground"
                    />
                    {t("weeksUnit")}
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-foreground">
                    {t("measurableModules", { done: doneCount, total: allModules.length })}
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    {t("clickToCheck")}
                  </span>
                </div>

                {allModules.map((mod) => {
                  const isDone = checkedSet.has(mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => void toggleModule(mod.id)}
                      className={`flex w-full items-start gap-3 rounded-[9px] border p-3 text-left transition-colors ${
                        isDone
                          ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/60"
                          : "border-border bg-background hover:bg-accent/50"
                      }`}
                    >
                      {isDone ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-2-accent)]" />
                      ) : (
                        <Square className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              isDone ? "text-muted-foreground line-through" : "text-foreground"
                            }`}
                          >
                            {mod.title}
                          </span>
                          <span className="shrink-0 rounded-[4px] bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {mod.estimatedMin}m · {mod.kind}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {mod.objective}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2 border-t border-border pt-3">
                <input
                  type="text"
                  value={newModTitle}
                  onChange={(e) => setNewModTitle(e.target.value)}
                  placeholder={t("addCustomModPlaceholder")}
                  className="flex-1 rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleAddCustomModule();
                    }
                  }}
                />
                <input
                  type="number"
                  min={5}
                  max={180}
                  step={5}
                  value={newModMin}
                  onChange={(e) => setNewModMin(Number(e.target.value) || 20)}
                  className="w-16 rounded-[8px] border border-border bg-background px-2 py-2 font-mono text-xs text-foreground"
                  aria-label="Minutes"
                />
                <ActionButton
                  onClick={() => handleAddCustomModule()}
                  disabled={readOnly || !newModTitle.trim()}
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1 rounded-[8px] bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {t("addBtn")}
                </ActionButton>
              </div>

              {(blueprint.prerequisites.length > 0 || blueprint.unlocks.length > 0) && (
                <div className="grid grid-cols-1 gap-2 rounded-[10px] border border-border bg-secondary/30 p-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      {t("kagPrerequisites")}
                    </p>
                    <p className="mt-1 text-xs text-foreground">
                      {blueprint.prerequisites.length
                        ? blueprint.prerequisites.join(" · ")
                        : t("kagFoundation")}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      {t("kagUnlocks")}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-foreground">
                      <ArrowRight className="h-3 w-3 shrink-0 text-[var(--phase-0-accent)]" />
                      {blueprint.unlocks.length
                        ? blueprint.unlocks.join(" · ")
                        : t("kagMastery")}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "references" && blueprint && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                {t("referencesIntro", { band: blueprint.ageBandLabel })}
              </p>

              {blueprint.references.map((ref, idx) => (
                <a
                  key={idx}
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-start justify-between gap-3 rounded-[10px] border border-border bg-background p-3.5 transition-colors hover:border-[var(--phase-1-accent)] hover:bg-accent/40"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-[4px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--phase-1-accent)]">
                        {ref.platform}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{ref.ageFit}</span>
                    </div>
                    <h4 className="text-xs font-semibold text-foreground group-hover:underline">
                      {ref.title}
                    </h4>
                    <p className="text-xs text-muted-foreground">{ref.reason}</p>
                  </div>
                  <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                </a>
              ))}
            </div>
          )}

          {tab === "mindset" && blueprint && currentProgress && (
            <div className="space-y-4">
              <div className="rounded-[10px] border border-[var(--phase-4-border)] bg-[var(--phase-4-tint)] p-4">
                <p className="text-xs font-semibold text-[var(--phase-4-accent)]">
                  {t("motivationTitle")}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                  {blueprint.mindset.motivationalInsight}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-foreground">
                  {t("antiBoredomTitle")}
                </h3>
                {blueprint.mindset.antiBoredomTips.map((tip, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 rounded-[9px] border border-border bg-background p-3 text-xs text-foreground"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--phase-0-tint)] font-mono text-[11px] font-bold text-[var(--phase-0-accent)]">
                      {i + 1}
                    </span>
                    <p className="leading-relaxed">{tip}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-foreground">{t("gritTitle")}</h3>
                {blueprint.mindset.antiGiveUpPrompts.map((p, i) => (
                  <div
                    key={i}
                    className="rounded-[9px] border border-border bg-secondary/40 p-3 text-xs leading-relaxed text-foreground"
                  >
                    {p}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border bg-background p-3.5">
                <div className="flex items-start gap-2.5">
                  <Bell className="mt-0.5 h-4 w-4 text-[var(--phase-3-accent)]" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {t("smartReminderTitle")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {blueprint.mindset.reminderPrompt}
                    </p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={currentProgress.reminderEnabled}
                    onChange={(e) =>
                      void handleUpdateReminder({ reminderEnabled: e.target.checked })
                    }
                  />
                  {t("reminderActive", { min: currentProgress.reminderMinutesBefore })}
                </label>
              </div>
            </div>
          )}

          {tab === "ai" && (
            <div className="flex h-full flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5 rounded-[9px] border border-border bg-secondary/40 px-3 py-2 text-[11px] text-muted-foreground">
                <Database className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" aria-hidden="true" />
                <span className="font-semibold text-foreground">{t("activeArch")}</span>
                <span className="rounded bg-background px-1.5 py-0.5 font-mono">KB (37 Skills)</span>
                <span className="rounded bg-background px-1.5 py-0.5 font-mono">CAG</span>
                <span className="rounded bg-background px-1.5 py-0.5 font-mono">RAG (776 Obj)</span>
                <span className="rounded bg-background px-1.5 py-0.5 font-mono">KAG</span>
                <span className="rounded bg-background px-1.5 py-0.5 font-mono">CRUD Tools</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  block
                    ? t("quickPromptBreakdown", {
                        title: localizeScheduleBlockTitle(block.objectTitle, locale, block.i18nTitles, profile.gradeLabel, activeAge),
                      })
                    : t("quickPromptOverview"),
                  t("quickPromptBored"),
                  t("quickPromptAdd"),
                  block ? t("quickPromptCheck") : t("quickPromptSearch"),
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={chatBusy}
                    onClick={() => void sendAiPrompt(q)}
                    className="rounded-[7px] border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="min-h-[260px] flex-1 space-y-3 overflow-y-auto rounded-[10px] border border-border bg-background p-3.5">
                {chatMessages.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <Sparkles className="h-6 w-6 text-[var(--phase-0-accent)]" />
                    <p className="mt-2 text-xs font-semibold text-foreground">
                      {t("aiWelcomeTitle")}
                    </p>
                    <p className="mt-1 max-w-md text-xs text-muted-foreground">
                      {t("aiWelcomeDesc")}
                    </p>
                  </div>
                )}

                {chatMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col gap-1.5 ${
                      msg.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[92%] rounded-[10px] px-3.5 py-2.5 text-xs ${
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-secondary/50 text-foreground"
                      }`}
                    >
                      {msg.role === "assistant" ? (
                        <div className="prose prose-xs dark:prose-invert max-w-none prose-headings:text-foreground prose-p:text-foreground prose-li:text-foreground prose-a:text-[var(--phase-1-accent)]">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {msg.content}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        msg.content
                      )}
                    </div>

                    {msg.telemetry && (
                      <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
                        <span className="rounded border border-border px-1.5 py-0.5 font-mono">
                          {msg.telemetry.providerUsed && msg.telemetry.modelUsed
                            ? `${msg.telemetry.providerUsed} · ${msg.telemetry.modelUsed}`
                            : msg.telemetry.engine}
                        </span>
                        {msg.telemetry.fallbackAttempts && msg.telemetry.fallbackAttempts.length > 1 && (
                          <span className="rounded border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-1.5 py-0.5 font-mono text-[var(--phase-3-accent)]">
                            failover:{msg.telemetry.fallbackAttempts.length}x
                          </span>
                        )}
                        <span className="rounded border border-border px-1.5 py-0.5 font-mono">
                          CAG:{msg.telemetry.cagHit ? "HIT" : "WARM"}
                        </span>
                        <span className="rounded border border-border px-1.5 py-0.5 font-mono">
                          RAG:{msg.telemetry.ragHits.length}
                        </span>
                        {msg.telemetry.toolsExecuted.map((tl, ti) => (
                          <span
                            key={ti}
                            className="rounded border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-1.5 py-0.5 font-mono text-[var(--phase-2-accent)]"
                          >
                            CRUD:{tl.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {chatBusy && (
                  <p className="text-xs text-muted-foreground">{t("aiThinking")}</p>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendAiPrompt(chatInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={t("aiInputPlaceholder")}
                  className="flex-1 rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
                <ActionButton
                  type="submit"
                  loading={chatBusy}
                  disabled={!chatInput.trim()}
                  icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {t("sendBtn")}
                </ActionButton>
              </form>
            </div>
          )}

          {tab === "edit" && (
            <div className="space-y-4">
              <ScheduleObjectSearch
                learnerAge={activeAge}
                userId={userId}
                selectedId={formCatalogId}
                onSelect={handleSelectCatalogObject}
                onCustomCreated={onCustomCatalogCreated}
              />

              <form onSubmit={handleFormSubmit} className="space-y-3.5">
                {/* Live Colored Schedule Matrix Card Preview */}
                {(() => {
                  const previewMeta = CATEGORY_THEME[formCategory] ?? CATEGORY_THEME.learning_meta;
                  const PreviewIcon = previewMeta.icon;
                  return (
                    <div
                      style={getCategoryCssVars(formCategory)}
                      className="schedule-block-card flex overflow-hidden rounded-[10px] border"
                    >
                      <div
                        aria-hidden="true"
                        className="w-[5px] shrink-0"
                        style={{ backgroundColor: previewMeta.accentVar }}
                      />
                      <div className="flex flex-1 flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold leading-none"
                              style={{
                                backgroundColor: previewMeta.accentVar,
                                color: "var(--phase-on-accent)",
                              }}
                            >
                              <PreviewIcon className="h-2.5 w-2.5" aria-hidden="true" />
                              {t(`cat_${formCategory}`)}
                            </span>
                            <span className="rounded bg-background/80 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-foreground">
                              {days[effectiveDay]} · {minutesToHHMM(formStartMin)}–{minutesToHHMM(formEndMin)} ({Math.max(0, formEndMin - formStartMin)}m)
                            </span>
                          </div>
                          <p className="truncate text-xs font-bold text-foreground">
                            {formTitle.trim() || t("editTitlePlaceholder")}
                          </p>
                        </div>
                        {autoSmartTime && smartSlot && (
                          <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--phase-2-accent)]">
                            <Wand2 className="h-3 w-3" aria-hidden="true" />
                            {t("smartSlotActiveBadge")}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    {t("editTitleLabel")}
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => {
                      setFormTitle(e.target.value);
                      // Clear stale bilingual title pair whenever user manually renames
                      setFormI18nTitles(undefined);
                    }}
                    placeholder={t("editTitlePlaceholder")}
                    className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                </div>

                {/* Bold 12-Domain Visual Color Chip Picker */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    {t("editCategoryLabel")}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORIES.map((k) => {
                      const cMeta = CATEGORY_THEME[k];
                      const CIcon = cMeta.icon;
                      const selected = formCategory === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setFormCategory(k);
                            if (k === "rest") setFormSabbathPolicy("rest_allowed");
                            else if (k === "sabbath") setFormSabbathPolicy("worship_allowed");
                            if (k === "sports" || k === "school") {
                              setFormLocationMode("onsite");
                              setFormTravelBefore((prev) => (prev === 0 ? 15 : prev));
                              if (k === "sports") {
                                setFormTravelAfter((prev) => (prev === 0 ? 15 : prev));
                              }
                            }
                          }}
                          style={getCategoryCssVars(k)}
                          data-selected={selected ? "true" : "false"}
                          className="cat-choice-pill inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border px-2.5 py-1.5 text-[11px] font-semibold"
                        >
                          <CIcon className="h-3 w-3" aria-hidden="true" />
                          <span>{t(`cat_${k}`)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Smart Auto-Time Toggle Bar (Duration-only Intelligent Placement!) */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/45 px-3 py-2 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={autoSmartTime}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAutoSmartTime(checked);
                        if (!checked && smartSlot) {
                          setFormDay(smartSlot.dayOfWeek);
                          setFormStart(minutesToHHMM(smartSlot.startMin));
                          setFormEnd(minutesToHHMM(smartSlot.endMin));
                        }
                      }}
                    />
                    <Wand2 className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" aria-hidden="true" />
                    <span>{t("autoSmartTimeToggle")}</span>
                  </label>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {autoSmartTime && smartSlot
                      ? `${days[smartSlot.dayOfWeek]} ${minutesToHHMM(smartSlot.startMin)}–${minutesToHHMM(smartSlot.endMin)}`
                      : t("autoSmartTimeHint")}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground">
                      {t("editDayLabel")}
                    </label>
                    <select
                      value={effectiveDay}
                      onChange={(e) => setFormDay(Number(e.target.value))}
                      className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                    >
                      {days.map((d, idx) => (
                        <option key={d} value={idx}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground">
                      {t("editStartLabel")}
                    </label>
                    <input
                      type="time"
                      value={minutesToHHMM(formStartMin)}
                      onChange={(e) => {
                        setAutoSmartTime(false);
                        setFormStart(e.target.value);
                      }}
                      className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 font-mono text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground">
                      {t("editEndLabel")}
                    </label>
                    <input
                      type="time"
                      value={minutesToHHMM(formEndMin)}
                      onChange={(e) => {
                        setAutoSmartTime(false);
                        setFormEnd(e.target.value);
                      }}
                      className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 font-mono text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground">
                      {t("editSabbathLabel")}
                    </label>
                    <select
                      value={formSabbathPolicy}
                      onChange={(e) =>
                        setFormSabbathPolicy(
                          e.target.value as ScheduleBlock["sabbathPolicy"]
                        )
                      }
                      className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                    >
                      <option value="protect">{t("sabbathProtect")}</option>
                      <option value="worship_allowed">{t("sabbathWorship")}</option>
                      <option value="rest_allowed">{t("sabbathRest")}</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-muted-foreground">{t("shiftLabel")}</span>
                  <button
                    type="button"
                    onClick={() => shiftFormTime(-30)}
                    className="rounded-[6px] border border-border bg-secondary px-2 py-1 font-mono text-secondary-foreground"
                  >
                    -30m
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftFormTime(-15)}
                    className="rounded-[6px] border border-border bg-secondary px-2 py-1 font-mono text-secondary-foreground"
                  >
                    -15m
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftFormTime(15)}
                    className="rounded-[6px] border border-border bg-secondary px-2 py-1 font-mono text-secondary-foreground"
                  >
                    +15m
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftFormTime(30)}
                    className="rounded-[6px] border border-border bg-secondary px-2 py-1 font-mono text-secondary-foreground"
                  >
                    +30m
                  </button>
                  <span className="ml-2 text-muted-foreground">{t("durationLabel")}</span>
                  {QUICK_DURATIONS.map((dur) => {
                    const isActiveDur = Math.max(0, formEndMin - formStartMin) === dur;
                    return (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => {
                          setSmartDurationMin(dur);
                          if (!autoSmartTime) {
                            const s = formStartMin;
                            setFormEnd(minutesToHHMM(Math.min(1439, s + dur)));
                          }
                        }}
                        className={`cursor-pointer rounded-[6px] border px-2 py-1 font-mono transition-colors ${
                          isActiveDur
                            ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] font-bold text-[var(--phase-0-accent)]"
                            : "border-border bg-background text-foreground hover:bg-accent"
                        }`}
                      >
                        {dur}m
                      </button>
                    );
                  })}
                  <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={formLocked}
                      onChange={(e) => setFormLocked(e.target.checked)}
                    />
                    {t("lockDuration")}
                  </label>
                </div>

                {/* UU PDP Privacy-by-Design Location Mode & Commute Travel Buffers */}
                <div
                  data-travel-buffer-controls
                  className="space-y-2.5 rounded-[9px] border border-border bg-secondary/25 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Car className="h-3.5 w-3.5 text-[var(--phase-1-accent)]" aria-hidden="true" />
                      {locale === "id"
                        ? "Lokasi & Jeda Perjalanan"
                        : "Venue Mode & Travel Buffer"}
                    </span>
                    <div
                      role="radiogroup"
                      aria-label={locale === "id" ? "Mode lokasi aktivitas" : "Activity location mode"}
                      className="inline-flex items-center rounded-[7px] border border-border bg-background p-0.5"
                    >
                      {(
                        [
                          { id: "home", labelId: "Di Rumah", labelEn: "At Home", Icon: Home },
                          { id: "onsite", labelId: "Di Luar Lokasi", labelEn: "Off-Site", Icon: Car },
                          { id: "online", labelId: "Online", labelEn: "Online", Icon: Wifi },
                        ] as const
                      ).map(({ id, labelId, labelEn, Icon }) => {
                        const active = formLocationMode === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              setFormLocationMode(id);
                              if (id === "onsite") {
                                setFormTravelBefore((prev) => (prev === 0 ? 15 : prev));
                              } else {
                                setFormTravelBefore(0);
                                setFormTravelAfter(0);
                              }
                            }}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-[5px] px-2 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                              active
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <Icon className="h-3 w-3" aria-hidden="true" />
                            <span>{locale === "id" ? labelId : labelEn}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {formLocationMode === "onsite" && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-muted-foreground">
                          {locale === "id"
                            ? "Jeda Berangkat Sebelum Mulai"
                            : "Departure Buffer Before"}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {[0, 10, 15, 20, 30, 45].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setFormTravelBefore(m)}
                              className={`cursor-pointer rounded-[6px] border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                                formTravelBefore === m
                                  ? "border-[var(--phase-1-accent)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]"
                                  : "border-border bg-background text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {m}m
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-muted-foreground">
                          {locale === "id"
                            ? "Jeda Pulang Setelah Selesai"
                            : "Return Buffer After"}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {[0, 10, 15, 20, 30].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setFormTravelAfter(m)}
                              className={`cursor-pointer rounded-[6px] border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                                formTravelAfter === m
                                  ? "border-[var(--phase-1-accent)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]"
                                  : "border-border bg-background text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {m}m
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <p className="inline-flex items-start gap-1.5 text-[10.5px] leading-relaxed text-muted-foreground">
                    <ShieldCheck
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]"
                      aria-hidden="true"
                    />
                    <span>
                      {locale === "id"
                        ? "Patuh UU PDP (UU No. 27/2022): hanya estimasi menit perjalanan yang disimpan — tanpa alamat rumah atau koordinat GPS anak."
                        : "UU PDP Compliant: only abstract travel minutes are stored — zero home addresses or child GPS coordinates."}
                    </span>
                  </p>
                </div>

                {/* Live Validation & Time-Overlap Conflict Alert */}
                {(formError || timeRangeInvalid) && (
                  <div className="flex items-center gap-2 rounded-[8px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{formError || t("editInvalidTimeRange")}</span>
                  </div>
                )}

                {overlappingBlocks.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-3 py-2 text-xs">
                    <div className="flex items-start gap-2 text-[var(--phase-3-accent)]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">
                          {t("overlapWarningTitle", { count: overlappingBlocks.length })}
                        </p>
                        <p className="text-[11px] opacity-90">
                          {overlappingBlocks
                            .slice(0, 2)
                            .map(
                              (b) =>
                                `${localizeScheduleBlockTitle(b.objectTitle, locale, b.i18nTitles, profile.gradeLabel, activeAge)} (${minutesToHHMM(b.startMin)}–${minutesToHHMM(b.endMin)})`
                            )
                            .join(" · ")}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleJumpToFreeSlot}
                      className="cursor-pointer rounded-[6px] border border-[var(--phase-3-border)] bg-background px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-accent"
                    >
                      {t("jumpToFreeSlotBtn")}
                    </button>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground">
                    {t("notesLabel")}
                  </label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                </div>

                {/* Unified Bulk vs Individual Day Apply Selector */}
                {block && similarBlocks.length > 1 && (
                  <div className="space-y-2 rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/35 p-3">
                    <p className="text-xs font-semibold text-foreground">
                      {t("applyScopeTitle")}
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setApplyScope("single")}
                        className={`rounded-[7px] border px-3 py-2 text-left text-xs transition-colors ${
                          applyScope === "single"
                            ? "border-primary bg-[var(--node-surface)] font-semibold text-foreground"
                            : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div>{t("scopeSingleLabel", { day: days[formDay] })}</div>
                        <div className="mt-0.5 text-[10.5px] font-normal text-muted-foreground">
                          {t("scopeSingleDesc")}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setApplyScope("all_similar")}
                        className={`rounded-[7px] border px-3 py-2 text-left text-xs transition-colors ${
                          applyScope === "all_similar"
                            ? "border-[var(--phase-2-accent)] bg-[var(--node-surface)] font-semibold text-foreground"
                            : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div>{t("scopeUniformLabel", { count: similarBlocks.length })}</div>
                        <div className="mt-0.5 text-[10.5px] font-normal text-muted-foreground">
                          {t("scopeUniformDesc")}
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-border pt-3">
                  {block ? (
                    <ActionButton
                      onClick={async () => {
                        await onDeleteBlock(block);
                        onClose();
                      }}
                      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      className="inline-flex items-center gap-1.5 rounded-[8px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive hover:bg-destructive/20"
                    >
                      {t("deleteBlock")}
                    </ActionButton>
                  ) : (
                    <span />
                  )}
                  <ActionButton
                    type="submit"
                    loading={savingForm}
                    loadingLabel={t("saving")}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
                  >
                    {t("saveSchedule")}
                  </ActionButton>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
