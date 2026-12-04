"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { notify } from "@/components/ui/toast";
import {
  animateSurfaceEntrance,
  animateTactilePop,
  getMotionMode,
  setMotionMode,
  useStaggerEntrance,
  type MotionMode,
} from "@/lib/motion";
import type {
  ActivitySyllabusProgress,
  AiClientMutation,
  LearnerProfile,
  SabbathConflict,
  ScheduleActivityLog,
  ScheduleBlock,
  ScheduleCatalogObject,
  ScheduleCategory,
  SchoolWindowRule,
  SelectedWizardSkill,
} from "@/types/schedule";
import { calculateAgeYears, getAgeBandForAge } from "@/lib/age-progression";
import {
  computeWeeklySabbathWindow,
  evaluateBlockAgainstSabbath,
  formatTimezoneShort,
  hhmmToMinutes,
  minutesToHHMM,
  reconcileProfileCityCoordinates,
  syncSabbathSunsetBlocks,
} from "@/lib/sunset-sabbath";
import {
  getAllProfilesLocal,
  getAllSyllabusProgressForProfile,
  getBlocksLocal,
  getCatalogByIds,
  getCatalogCount,
  getPendingOutbox,
  listActivityLogsLocalCursor,
  upsertBlocksLocal,
} from "@/lib/offline-db";
import {
  deleteProfileOfflineFirst,
  ensureLocalCatalogSeeded,
  flushOutboxToSupabase,
  pullDeltaFromSupabase,
  pullProfilesFromSupabase,
  pullSyllabusFromSupabase,
  saveActivityLogOfflineFirst,
  saveBlockOfflineFirst,
  saveBlocksBatchOfflineFirst,
  saveProfileOfflineFirst,
  saveSyllabusProgressOfflineFirst,
  syncWithGoogleSheetsWebhook,
} from "@/lib/schedule-sync";
import {
  adaptBlocksToLearnerAge,
  buildAfternoonNapBlock,
  createInitialLearnerProfile,
  DEFAULT_AFTERNOON_NAP_CONFIG,
  DEFAULT_PROFILE_ID,
  generateDynamicScheduleTemplate,
  isAfternoonNapBlock,
  type AfternoonNapConfig,
} from "@/lib/schedule-defaults";
import {
  formatUserGradeLabel,
  inferExactGradeForAge,
  localizeScheduleBlockTitle,
} from "@/lib/schedule-i18n";
import {
  autoSequenceSameDayOverlaps,
  countSameDayOverlaps,
  detectTravelBufferConflicts,
  getLocalDateIso,
  getLocalMondayFirstDow,
  getWeekDatesForReference,
} from "@/lib/schedule-timeline";
import { generateUlid } from "@/lib/ulid";
import {
  copyGoogleAppsScriptToClipboard,
  copyGoogleSheetsTableAction,
  exportDesignerPdfAction,
  importGoogleSheetsCsvFile,
  importJsonBackupFile,
} from "./schedule-io-helpers";

export type ScheduleDrawerTab = "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit";
export type ScheduleBoardView = "matrix" | "timeline";
export type ScheduleOpenPanel = "none" | "settings" | "sheets" | "roadmap";

export function useScheduleWorkspace(
  boardRef: RefObject<HTMLDivElement | null>,
  panelRef: RefObject<HTMLDivElement | null>
) {
  const { user, loading: authLoading } = useAuth();
  const canEdit = Boolean(user);
  const t = useTranslations("schedule");
  const tt = useTranslations("toast");
  const tux = useTranslations("ux");
  const locale = useLocale();
  const days = useMemo(
    () => [t("day0"), t("day1"), t("day2"), t("day3"), t("day4"), t("day5"), t("day6")],
    [t]
  );

  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [profiles, setProfiles] = useState<LearnerProfile[]>([]);
  const [profile, setProfile] = useState<LearnerProfile>(() =>
    createInitialLearnerProfile({ displayName: "" })
  );
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const blocksRef = useRef<ScheduleBlock[]>([]);
  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);

  const [syllabusMap, setSyllabusMap] = useState<Record<string, ActivitySyllabusProgress>>({});
  const [recentLogs, setRecentLogs] = useState<ScheduleActivityLog[]>([]);
  const [customCatalogItems, setCustomCatalogItems] = useState<ScheduleCatalogObject[]>([]);
  const [modePreset, setModePreset] = useState<"normal" | "exam" | "holiday">("normal");
  const [simulatedAgeOffset, setSimulatedAgeOffset] = useState(0);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [catalogCount, setCatalogCount] = useState(0);
  const [hideRest, setHideRest] = useState(false);

  const [motionPref, setMotionPref] = useState<MotionMode>("dynamic");
  useEffect(() => {
    const id = window.setTimeout(() => setMotionPref(getMotionMode()), 0);
    return () => window.clearTimeout(id);
  }, []);
  const toggleMotionPref = () => {
    const next: MotionMode = motionPref === "dynamic" ? "calm" : "dynamic";
    setMotionMode(next);
    setMotionPref(next);
    notify.updated(
      next === "dynamic"
        ? locale === "id"
          ? "Animasi UI: Dinamis"
          : "UI Motion: Dynamic"
        : locale === "id"
          ? "Animasi UI: Tenang"
          : "UI Motion: Calm",
      { id: "motion-mode" }
    );
  };

  const [mobileDay, setMobileDay] = useState(() => getLocalMondayFirstDow());
  const userPickedMobileDayRef = useRef(false);
  const handleSelectMobileDay = useCallback((idx: number) => {
    userPickedMobileDayRef.current = true;
    setMobileDay(idx);
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      const localNow = new Date();
      setNowTick(localNow.getTime());
      if (!userPickedMobileDayRef.current) {
        setMobileDay(getLocalMondayFirstDow(localNow));
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem("hst:tools-open") === "1") setMobileToolsOpen(true);
    } catch {
      /* storage blocked */
    }
  }, []);
  const toggleTools = () => {
    const next = !mobileToolsOpen;
    setMobileToolsOpen(next);
    try {
      window.localStorage.setItem("hst:tools-open", next ? "1" : "0");
    } catch {
      /* storage blocked */
    }
    if (!next) notify.info(tt("focusOn"), { id: "focus-mode", description: tt("focusOnDesc") });
  };

  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const [boardView, setBoardView] = useState<ScheduleBoardView>("matrix");
  const [dragModeEnabled, setDragModeEnabled] = useState(false);
  const [timePopoverBlockId, setTimePopoverBlockId] = useState<string | null>(null);
  const autoSequencedKeyRef = useRef<string>("");
  const sunsetSyncedKeyRef = useRef<string>("");

  useEffect(() => {
    try {
      const savedView = window.localStorage.getItem("hst:board-view");
      if (savedView === "timeline" || savedView === "matrix") {
        setBoardView(savedView);
      }
      if (window.localStorage.getItem("hst:drag-mode") === "1") {
        setDragModeEnabled(true);
      }
    } catch {
      /* storage blocked */
    }
  }, []);

  const handleSelectBoardView = (next: ScheduleBoardView) => {
    setBoardView(next);
    try {
      window.localStorage.setItem("hst:board-view", next);
    } catch {
      /* storage blocked */
    }
  };

  const handleToggleDragMode = () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const next = !dragModeEnabled;
    setDragModeEnabled(next);
    try {
      window.localStorage.setItem("hst:drag-mode", next ? "1" : "0");
    } catch {
      /* storage blocked */
    }
    notify.info(
      next
        ? locale === "id"
          ? "Mode Geser (Drag & Drop): AKTIF"
          : "Drag & Drop Mode: ON"
        : locale === "id"
          ? "Mode Geser (Drag & Drop): MATI"
          : "Drag & Drop Mode: OFF",
      {
        id: "drag-mode-toggle",
        description: next
          ? locale === "id"
            ? "Seret kartu ke hari atau slot jam lain. Matikan kembali agar tidak tergeser saat scroll."
            : "Drag any unlocked card to another day or hour slot. Switch off again to lock against accidental drags."
          : locale === "id"
            ? "Kartu terkunci dari geseran tidak sengaja saat menggulir."
            : "Cards are locked against accidental dragging while scrolling.",
      }
    );
  };

  const [spotlightCat, setSpotlightCat] = useState<ScheduleCategory | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [bgSyncing, setBgSyncing] = useState(false);
  const [seedCatalogItems, setSeedCatalogItems] = useState<ScheduleCatalogObject[]>([]);
  const seedLoadPromiseRef = useRef<Promise<Map<string, ScheduleCatalogObject>> | null>(null);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<ScheduleDrawerTab>("syllabus");
  const [drawerInitialDay, setDrawerInitialDay] = useState(0);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [openPanel, setOpenPanel] = useState<ScheduleOpenPanel>("none");
  const [schoolEditMode, setSchoolEditMode] = useState<"uniform" | "individual">("uniform");
  const [uniformStart, setUniformStart] = useState("07:30");
  const [uniformEnd, setUniformEnd] = useState("12:30");
  const [uniformFriEnd, setUniformFriEnd] = useState("11:30");
  const [napStart, setNapStart] = useState("13:00");
  const [napDuration, setNapDuration] = useState(DEFAULT_AFTERNOON_NAP_CONFIG.durationMin);
  const [napDays, setNapDays] = useState<number[]>(DEFAULT_AFTERNOON_NAP_CONFIG.days);

  const catalogMap = useMemo(() => {
    const map = new Map<string, ScheduleCatalogObject>();
    for (const item of seedCatalogItems) {
      map.set(item.id, item);
      if (item.catalogKey) map.set(item.catalogKey, item);
      if (item.objectKind === "skill") map.set(`skill:${item.slug}`, item);
    }
    for (const custom of customCatalogItems) {
      map.set(custom.id, custom);
      if (custom.catalogKey) map.set(custom.catalogKey, custom);
    }
    return map;
  }, [seedCatalogItems, customCatalogItems]);

  const ensureCatalogMapLoaded = useCallback(async (): Promise<Map<string, ScheduleCatalogObject>> => {
    if (seedCatalogItems.length > 0) return catalogMap;
    if (seedLoadPromiseRef.current) return seedLoadPromiseRef.current;

    const promise = (async () => {
      let coreItems: ScheduleCatalogObject[] = [];
      try {
        const res = await fetch("/data/schedule-catalog-seed.json");
        if (res.ok) {
          const json = (await res.json()) as { items?: ScheduleCatalogObject[] };
          if (Array.isArray(json.items)) coreItems = json.items;
        }
      } catch {
        // Fallback to dynamic chunk import offline
      }
      if (coreItems.length === 0) {
        const coreMod = await import("@/lib/schedule-catalog-seed");
        coreItems = coreMod.scheduleCatalogSeed;
      }
      const ultMod = await import("@/lib/ultimate-global-catalog-seed");
      const merged = [...coreItems, ...ultMod.ultimateGlobalCatalogSeed];
      setSeedCatalogItems(merged);
      const map = new Map<string, ScheduleCatalogObject>();
      for (const item of merged) {
        map.set(item.id, item);
        if (item.catalogKey) map.set(item.catalogKey, item);
        if (item.objectKind === "skill") map.set(`skill:${item.slug}`, item);
      }
      for (const custom of customCatalogItems) {
        map.set(custom.id, custom);
        if (custom.catalogKey) map.set(custom.catalogKey, custom);
      }
      return map;
    })();

    seedLoadPromiseRef.current = promise;
    return promise;
  }, [seedCatalogItems.length, catalogMap, customCatalogItems]);

  useEffect(() => {
    if (openPanel === "roadmap" && seedCatalogItems.length === 0) {
      void ensureCatalogMapLoaded();
    }
  }, [openPanel, seedCatalogItems.length, ensureCatalogMapLoaded]);

  const realAge = useMemo(() => calculateAgeYears(profile.birthDate), [profile.birthDate]);
  const activeAge = Math.min(99, Math.max(4, realAge + simulatedAgeOffset));
  const activeAgeBand = useMemo(() => getAgeBandForAge(activeAge), [activeAge]);

  const effectiveProfile = useMemo(
    () => reconcileProfileCityCoordinates(profile),
    [profile]
  );

  const sabbathWindow = useMemo(
    () => computeWeeklySabbathWindow(new Date(), effectiveProfile),
    [effectiveProfile]
  );

  const visibleBlocks = useMemo(
    () =>
      blocks.filter(
        (b) =>
          !b.deletedAt &&
          b.modePreset === modePreset &&
          (!hideRest || b.category !== "rest")
      ),
    [blocks, modePreset, hideRest]
  );

  const activeBlock = useMemo(
    () =>
      activeBlockId ? blocks.find((b) => b.id === activeBlockId && !b.deletedAt) ?? null : null,
    [activeBlockId, blocks]
  );

  const timePopoverBlock = useMemo(
    () =>
      timePopoverBlockId
        ? blocks.find((b) => b.id === timePopoverBlockId && !b.deletedAt) ?? null
        : null,
    [timePopoverBlockId, blocks]
  );

  const conflictsMap = useMemo(() => {
    const map = new Map<string, SabbathConflict>();
    for (const b of blocks) {
      if (b.modePreset !== modePreset || b.deletedAt) continue;
      const c = evaluateBlockAgainstSabbath(b, sabbathWindow, profile);
      if (c) map.set(b.id, c);
    }
    return map;
  }, [blocks, modePreset, sabbathWindow, profile]);

  const sameDayOverlapCount = useMemo(
    () => countSameDayOverlaps(blocks, modePreset),
    [blocks, modePreset]
  );

  const travelConflictsMap = useMemo(
    () => detectTravelBufferConflicts(blocks, modePreset),
    [blocks, modePreset]
  );

  const nowDate = useMemo(() => new Date(nowTick), [nowTick]);
  const todayIso = useMemo(() => getLocalDateIso(nowDate), [nowDate]);
  const todayDowIdx = useMemo(() => getLocalMondayFirstDow(nowDate), [nowDate]);
  const weekDates = useMemo(() => getWeekDatesForReference(nowDate), [nowDate]);
  const jumpToToday = useCallback(() => {
    userPickedMobileDayRef.current = true;
    setMobileDay(todayDowIdx);
  }, [todayDowIdx]);

  const weeklyMetrics = useMemo(() => {
    const byCat = new Map<ScheduleCategory, number>();
    let totalActiveMin = 0;
    let doneTodayCount = 0;
    let totalModulesChecked = 0;
    const uniqueSkills = new Set<string>();

    for (const b of blocks) {
      if (b.deletedAt || b.modePreset !== modePreset) continue;
      const dur = Math.max(0, b.endMin - b.startMin);
      if (b.category !== "rest" && b.category !== "school") {
        totalActiveMin += dur;
        byCat.set(b.category, (byCat.get(b.category) ?? 0) + dur);
      }
      if (b.skillSlug) uniqueSkills.add(b.skillSlug);
      if (b.completedDates?.includes(todayIso)) doneTodayCount++;
      totalModulesChecked += syllabusMap[b.id]?.checkedModuleIds?.length ?? 0;
    }

    const sortedCats = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1]);
    return {
      totalActiveHours: (totalActiveMin / 60).toFixed(1),
      doneTodayCount,
      totalModulesChecked,
      uniqueSkillCount: uniqueSkills.size,
      sortedCats,
    };
  }, [blocks, modePreset, todayIso, syllabusMap]);

  const roadmapSkills = useMemo(() => {
    const seen = new Set<string>();
    const list: ScheduleCatalogObject[] = [];
    for (const b of blocks) {
      if (b.deletedAt || b.modePreset !== modePreset) continue;
      const key = b.skillSlug ? `skill:${b.skillSlug}` : b.catalogObjectId || "";
      if (!key || seen.has(key)) continue;
      const obj = catalogMap.get(key);
      if (obj) {
        seen.add(key);
        list.push(obj);
      }
    }
    return list;
  }, [blocks, modePreset, catalogMap]);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => {
      setIsOnline(true);
      if (user?.id) {
        void (async () => {
          const res = await flushOutboxToSupabase(user.id);
          setPendingSyncCount(res.remaining);
          await pullDeltaFromSupabase(profile.id);
          const refreshed = await getBlocksLocal(profile.id);
          setBlocks(refreshed);
        })();
      }
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [user?.id, profile.id]);

  useStaggerEntrance(boardRef, "[data-day-col]", [modePreset, profile.id, workspaceReady, canEdit], {
    staggerMs: 28,
    duration: 400,
  });

  useEffect(() => {
    if (openPanel !== "none") {
      animateSurfaceEntrance(panelRef.current);
    }
  }, [openPanel, panelRef]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;

    const applySchoolHoursFromProfile = (p: LearnerProfile) => {
      const firstSchoolWin =
        p.schoolWindows.find((w) => w.enabled && w.dayOfWeek <= 3) ??
        p.schoolWindows.find((w) => w.enabled);
      const friSchoolWin = p.schoolWindows.find((w) => w.dayOfWeek === 4);
      if (firstSchoolWin) {
        setUniformStart(minutesToHHMM(firstSchoolWin.startMin));
        setUniformEnd(minutesToHHMM(firstSchoolWin.endMin));
      }
      if (friSchoolWin) {
        setUniformFriEnd(minutesToHHMM(friSchoolWin.endMin));
      }
    };

    const hydrateLocalProfileData = async (currentProfile: LearnerProfile) => {
      const [savedBlocks, sylRows, logPage, pending] = await Promise.all([
        getBlocksLocal(currentProfile.id),
        getAllSyllabusProgressForProfile(currentProfile.id),
        listActivityLogsLocalCursor(currentProfile.id, null, 20),
        getPendingOutbox(),
      ]);
      if (!active) return;

      const sylRecord: Record<string, ActivitySyllabusProgress> = {};
      for (const s of sylRows) sylRecord[s.blockId] = s;

      setBlocks(savedBlocks);
      setSyllabusMap(sylRecord);
      setRecentLogs(logPage.items);
      setPendingSyncCount(pending.length);

      const unknownIds = savedBlocks
        .map((b) => b.catalogObjectId)
        .filter((id): id is string => Boolean(id));
      if (unknownIds.length > 0) {
        void getCatalogByIds(unknownIds).then((customRows) => {
          if (active && customRows.length > 0) {
            setCustomCatalogItems((prev) => {
              const seen = new Set(prev.map((x) => x.id));
              return [...prev, ...customRows.filter((x) => !seen.has(x.id))];
            });
          }
        });
      }
    };

    (async () => {
      if (!user?.id) {
        const previewProfile = createInitialLearnerProfile({
          id: DEFAULT_PROFILE_ID,
          displayName: t("guestPreviewTitle"),
          gradeLabel: "Kelas 4",
          longTermGoal: t("guestPreviewSubtitle"),
        });
        const previewBlocks = generateDynamicScheduleTemplate(
          previewProfile,
          new Map(),
          "normal"
        );
        if (!active) return;
        setProfiles([]);
        setProfile(previewProfile);
        setBlocks(previewBlocks);
        setSyllabusMap({});
        setRecentLogs([]);
        setPendingSyncCount(0);
        setWorkspaceReady(true);
        return;
      }

      void getCatalogCount().then((existing) => {
        if (active && existing > 0) setCatalogCount(existing);
      });
      const scheduleIdleSeed = () => {
        if (!active) return;
        void ensureLocalCatalogSeeded().then((cnt) => {
          if (active && cnt > 0) setCatalogCount(cnt);
        });
      };
      const win = typeof window !== "undefined" ? window : null;
      if (win && typeof win.requestIdleCallback === "function") {
        win.requestIdleCallback(scheduleIdleSeed, { timeout: 5000 });
      } else {
        globalThis.setTimeout(scheduleIdleSeed, 3500);
      }

      const localProfiles = await getAllProfilesLocal();
      const localRealProfiles = localProfiles.filter(
        (p) => !(p.id === DEFAULT_PROFILE_ID && p.displayName.trim().toLowerCase() === "learner")
      );

      if (!active) return;
      if (localRealProfiles.length > 0) {
        const localFirst = localRealProfiles[0];
        setProfiles(localRealProfiles);
        setProfile(localFirst);
        applySchoolHoursFromProfile(localFirst);
        await hydrateLocalProfileData(localFirst);
        if (!active) return;
        setWorkspaceReady(true);
      }

      const online = typeof navigator !== "undefined" && navigator.onLine;
      if (!online) {
        if (localRealProfiles.length === 0) {
          setProfiles([]);
          setBlocks([]);
          setSyllabusMap({});
          setRecentLogs([]);
          setWorkspaceReady(true);
        }
        return;
      }

      setBgSyncing(true);
      try {
        await Promise.all([
          flushOutboxToSupabase(user.id).catch(() => ({ synced: 0, remaining: 0 })),
          pullProfilesFromSupabase().catch(() => []),
        ]);

        const freshLocalProfiles = await getAllProfilesLocal();
        const realProfiles = freshLocalProfiles.filter(
          (p) => !(p.id === DEFAULT_PROFILE_ID && p.displayName.trim().toLowerCase() === "learner")
        );
        if (!active) return;

        if (realProfiles.length === 0) {
          setProfiles([]);
          setBlocks([]);
          setSyllabusMap({});
          setRecentLogs([]);
          setWorkspaceReady(true);
          return;
        }

        setProfiles(realProfiles);
        const currentProfile = realProfiles[0];
        setProfile(currentProfile);
        applySchoolHoursFromProfile(currentProfile);

        await Promise.all([
          pullDeltaFromSupabase(currentProfile.id, { fullReconcile: true }).catch(() => ({
            pulled: 0,
            merged: 0,
          })),
          pullSyllabusFromSupabase(currentProfile.id).catch(() => 0),
        ]);

        await hydrateLocalProfileData(currentProfile);
        if (active) setWorkspaceReady(true);
      } finally {
        if (active) setBgSyncing(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, authLoading]);

  const describeWhen = (b: ScheduleBlock) =>
    tt("whenAt", {
      day: days[b.dayOfWeek] ?? "",
      time: `${minutesToHHMM(b.startMin)}–${minutesToHHMM(b.endMin)}`,
    });

  const handleOnboardingComplete = async (
    newProfile: LearnerProfile,
    selectedItems: SelectedWizardSkill[],
    napConfig?: AfternoonNapConfig
  ) => {
    await saveProfileOfflineFirst(newProfile, user?.id);
    if (user?.id && isOnline) {
      await fetch("/api/schedule/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newProfile),
      }).catch(() => undefined);
    }
    const customCreated = selectedItems
      .map((x) => x.catalog)
      .filter((c) => c.objectKind === "custom");
    if (customCreated.length > 0) {
      setCustomCatalogItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...customCreated.filter((x) => !seen.has(x.id))];
      });
    }
    const fullMap = await ensureCatalogMapLoaded();
    const generated = generateDynamicScheduleTemplate(
      newProfile,
      fullMap,
      "normal",
      new Date(),
      selectedItems,
      napConfig
    );
    await saveBlocksBatchOfflineFirst(generated, user?.id);

    const firstWin =
      newProfile.schoolWindows.find((w) => w.enabled && w.dayOfWeek <= 3) ??
      newProfile.schoolWindows.find((w) => w.enabled);
    const friWin = newProfile.schoolWindows.find((w) => w.dayOfWeek === 4);
    if (firstWin) {
      setUniformStart(minutesToHHMM(firstWin.startMin));
      setUniformEnd(minutesToHHMM(firstWin.endMin));
    }
    if (friWin) setUniformFriEnd(minutesToHHMM(friWin.endMin));

    setProfiles([newProfile]);
    setProfile(newProfile);
    setBlocks(generated);
    setSyllabusMap({});
    setRecentLogs([]);
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.created(tt("wizardDone"), {
      description: t("wizardCompletedMsg", { name: newProfile.displayName, count: generated.length }),
    });
  };

  const switchProfile = async (targetProfileId: string) => {
    const found = profiles.find((p) => p.id === targetProfileId);
    if (!found) return;
    setProfile(found);
    setSimulatedAgeOffset(0);
    const firstSchoolWin =
      found.schoolWindows.find((w) => w.enabled && w.dayOfWeek <= 3) ??
      found.schoolWindows.find((w) => w.enabled);
    const friSchoolWin = found.schoolWindows.find((w) => w.dayOfWeek === 4);
    if (firstSchoolWin) {
      setUniformStart(minutesToHHMM(firstSchoolWin.startMin));
      setUniformEnd(minutesToHHMM(firstSchoolWin.endMin));
    }
    if (friSchoolWin) setUniformFriEnd(minutesToHHMM(friSchoolWin.endMin));
    if (user?.id && typeof navigator !== "undefined" && navigator.onLine) {
      await pullDeltaFromSupabase(found.id, { fullReconcile: true });
      await pullSyllabusFromSupabase(found.id);
    }
    const savedBlocks = await getBlocksLocal(found.id);
    const sylRows = await getAllSyllabusProgressForProfile(found.id);
    const sylRecord: Record<string, ActivitySyllabusProgress> = {};
    for (const s of sylRows) sylRecord[s.blockId] = s;
    const logPage = await listActivityLogsLocalCursor(found.id, null, 20);
    setBlocks(savedBlocks);
    setSyllabusMap(sylRecord);
    setRecentLogs(logPage.items);
    notify.info(tt("profileSwitched", { name: found.displayName }), { id: "profile-switch" });
  };

  const handleSaveProfileModal = async (next: LearnerProfile, isNew: boolean) => {
    await saveProfileOfflineFirst(next, user?.id);
    if (user?.id && isOnline) {
      await fetch("/api/schedule/profiles", {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      }).catch(() => undefined);
    }
    if (isNew) {
      const fullMap = await ensureCatalogMapLoaded();
      const starterBlocks = generateDynamicScheduleTemplate(next, fullMap, "normal");
      await saveBlocksBatchOfflineFirst(starterBlocks, user?.id);
      setProfiles((prev) => [...prev, next]);
      setProfile(next);
      setBlocks(starterBlocks);
      setSyllabusMap({});
      notify.created(tt("profileCreated"), {
        description: tt("profileCreatedDesc", { name: next.displayName }),
      });
    } else {
      const reconciled = reconcileProfileCityCoordinates(next);
      setProfiles((prev) => prev.map((p) => (p.id === reconciled.id ? reconciled : p)));
      setProfile(reconciled);

      const nowIso = new Date().toISOString();
      const batchById = new Map<string, ScheduleBlock>();
      let workingBlocks = [...blocksRef.current];

      // 1. Sync school block titles when grade label changes
      const formattedNextGrade = formatUserGradeLabel(reconciled.gradeLabel, "id");
      if (formattedNextGrade) {
        workingBlocks = workingBlocks.map((b) => {
          if (b.deletedAt || b.category !== "school") return b;
          const win = reconciled.schoolWindows.find((w) => w.dayOfWeek === b.dayOfWeek);
          const prefix = win?.label || (b.dayOfWeek === 4 ? "Sekolah (Jumat)" : "Sekolah");
          const expectedTitle = `${prefix} · ${formattedNextGrade}`;
          if (b.objectTitle === expectedTitle) return b;
          const updated: ScheduleBlock = {
            ...b,
            objectTitle: expectedTitle,
            i18nTitles: undefined,
            version: b.version + 1,
            updatedAt: nowIso,
          };
          batchById.set(updated.id, updated);
          return updated;
        });
      }

      // 2. Sync Friday/Saturday Sabbath Sunset blocks to the selected city's true astronomical sunset
      const nextSunsetWin = computeWeeklySabbathWindow(new Date(), reconciled);
      const sunsetSync = syncSabbathSunsetBlocks(workingBlocks, nextSunsetWin, reconciled, nowIso);
      if (sunsetSync.changedBlocks.length > 0) {
        workingBlocks = sunsetSync.nextBlocks;
        for (const sb of sunsetSync.changedBlocks) batchById.set(sb.id, sb);
      }

      if (batchById.size > 0) {
        const toSave = Array.from(batchById.values());
        await saveBlocksBatchOfflineFirst(toSave, user?.id);
        setBlocks(workingBlocks);
      }

      const tzShort = formatTimezoneShort(reconciled.tzOffsetHours, reconciled.timezone);
      const sunsetSummary =
        sunsetSync.changedBlocks.length > 0
          ? `${reconciled.cityName} — Sunset Jumat ${minutesToHHMM(nextSunsetWin.fridaySunsetMin)} ${tzShort}, Sabtu ${minutesToHHMM(nextSunsetWin.saturdaySunsetMin)} ${tzShort}`
          : reconciled.displayName;

      notify.updated(tt("profileSaved"), {
        id: `profile-save-${reconciled.id}`,
        description: sunsetSummary,
      });
    }
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
  };

  const handleDeleteProfile = async (profileId: string) => {
    if (profiles.length <= 1) return;
    await deleteProfileOfflineFirst(profileId, user?.id);
    if (user?.id && isOnline) {
      await fetch(`/api/schedule/profiles?id=${encodeURIComponent(profileId)}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }
    const removedProfile = profiles.find((p) => p.id === profileId);
    const remaining = profiles.filter((p) => p.id !== profileId);
    setProfiles(remaining);
    if (remaining[0]) await switchProfile(remaining[0].id);
    notify.deleted(tt("profileDeleted"), { description: removedProfile?.displayName });
  };

  const updateProfileQuick = async (patch: Partial<LearnerProfile>) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const next = reconcileProfileCityCoordinates({
      ...profile,
      ...patch,
      version: profile.version + 1,
      updatedAt: new Date().toISOString(),
    });
    setProfile(next);
    setProfiles((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    await saveProfileOfflineFirst(next, user?.id);

    if (
      patch.cityName !== undefined ||
      patch.latitude !== undefined ||
      patch.longitude !== undefined ||
      patch.tzOffsetHours !== undefined ||
      patch.sabbathEnabled !== undefined
    ) {
      const nextWin = computeWeeklySabbathWindow(new Date(), next);
      const sync = syncSabbathSunsetBlocks(blocksRef.current, nextWin, next);
      if (sync.changedBlocks.length > 0) {
        await saveBlocksBatchOfflineFirst(sync.changedBlocks, user?.id);
        setBlocks(sync.nextBlocks);
      }
    }

    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
  };

  const syncSchoolBlocksForWindows = async (
    nextWindows: SchoolWindowRule[],
    affectedDays?: number[]
  ): Promise<number> => {
    if (modePreset === "holiday") return 0;
    const nowIso = new Date().toISOString();
    const targetDaySet = affectedDays ? new Set(affectedDays) : null;
    const changed: ScheduleBlock[] = [];
    const nextBlocks = [...blocksRef.current];

    for (const win of nextWindows) {
      if (targetDaySet && !targetDaySet.has(win.dayOfWeek)) continue;
      const existingIdx = nextBlocks.findIndex(
        (b) =>
          !b.deletedAt &&
          b.modePreset === modePreset &&
          b.category === "school" &&
          b.dayOfWeek === win.dayOfWeek
      );

      if (win.enabled) {
        if (existingIdx >= 0) {
          const cur = nextBlocks[existingIdx];
          const patched: ScheduleBlock = {
            ...cur,
            startMin: win.startMin,
            endMin: Math.max(win.startMin + 30, win.endMin),
            version: cur.version + 1,
            updatedAt: nowIso,
          };
          nextBlocks[existingIdx] = patched;
          changed.push(patched);
        } else {
          const created: ScheduleBlock = {
            id: generateUlid(),
            profileId: profile.id,
            catalogObjectId: catalogMap.get("skill:01-k12-exam-systems")?.id ?? null,
            skillSlug: "01-k12-exam-systems",
            objectTitle: `${win.label} · ${formatUserGradeLabel(profile.gradeLabel, "id") || inferExactGradeForAge(activeAge, "id")}`,
            category: "school",
            recurrenceType: "weekly",
            dayOfWeek: win.dayOfWeek,
            startMin: win.startMin,
            endMin: Math.max(win.startMin + 30, win.endMin),
            modePreset,
            isLocked: true,
            sabbathPolicy: "protect",
            notes: "Fokus aktif di kelas dan catat poin penting",
            targetAgeBand: activeAgeBand.key,
            completedDates: [],
            version: 1,
            updatedAt: nowIso,
          };
          nextBlocks.push(created);
          changed.push(created);
        }
      } else if (existingIdx >= 0) {
        const cur = nextBlocks[existingIdx];
        const deleted: ScheduleBlock = {
          ...cur,
          deletedAt: nowIso,
          version: cur.version + 1,
          updatedAt: nowIso,
        };
        nextBlocks.splice(existingIdx, 1);
        changed.push(deleted);
      }
    }

    if (changed.length > 0) {
      setBlocks(nextBlocks);
      await saveBlocksBatchOfflineFirst(changed, user?.id);
      const pending = await getPendingOutbox();
      setPendingSyncCount(pending.length);
    }
    return changed.length;
  };

  const updateSchoolWindow = async (dayIdx: number, patch: Partial<SchoolWindowRule>) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const nextWindows = profile.schoolWindows.map((w) =>
      w.dayOfWeek === dayIdx ? { ...w, ...patch } : w
    );
    await updateProfileQuick({ schoolWindows: nextWindows });
    await syncSchoolBlocksForWindows(nextWindows, [dayIdx]);
  };

  const handleApplyUniformSchoolHours = async () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const startMin = hhmmToMinutes(uniformStart);
    const stdEndMin = Math.max(startMin + 30, hhmmToMinutes(uniformEnd));
    const friEndMin = Math.max(startMin + 30, hhmmToMinutes(uniformFriEnd));
    const nextWindows = profile.schoolWindows.map((w) => ({
      ...w,
      startMin,
      endMin: w.dayOfWeek === 4 ? friEndMin : stdEndMin,
    }));
    await updateProfileQuick({ schoolWindows: nextWindows });
    const updatedCount = await syncSchoolBlocksForWindows(nextWindows);
    notify.updated(
      t("uniformAppliedMsg", {
        count: updatedCount,
        start: minutesToHHMM(startMin),
        end: minutesToHHMM(stdEndMin),
      }),
      { category: "school" }
    );
  };

  const handleApplyUniformAfternoonNap = async () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const baseStartMin = hhmmToMinutes(napStart);
    const dur = Math.max(20, Math.min(120, napDuration));
    const selectedSet = new Set(napDays);
    const nowIso = new Date().toISOString();
    const toSave: ScheduleBlock[] = [];

    for (let d = 0; d < 7; d++) {
      const existing = blocks.find(
        (b) =>
          !b.deletedAt &&
          b.modePreset === modePreset &&
          b.dayOfWeek === d &&
          isAfternoonNapBlock(b)
      );

      if (selectedSet.has(d)) {
        const friWin = d === 4 ? profile.schoolWindows.find((w) => w.dayOfWeek === 4) : null;
        const startForDay =
          d === 4 && friWin?.enabled && friWin.endMin <= 11 * 60 + 45
            ? Math.min(baseStartMin, 12 * 60 + 15)
            : baseStartMin;
        toSave.push(
          buildAfternoonNapBlock({
            id: existing?.id,
            profileId: profile.id,
            dayOfWeek: d,
            startMin: startForDay,
            durationMin: dur,
            modePreset,
            ageBandKey: activeAgeBand.key,
            catalogLookup: catalogMap,
            existingVersion: existing?.version,
            existingCompletedDates: existing?.completedDates,
          })
        );
      } else if (existing) {
        toSave.push({
          ...existing,
          deletedAt: nowIso,
          version: existing.version + 1,
          updatedAt: nowIso,
        });
      }
    }

    if (toSave.length > 0) {
      await saveBlocksBatchOfflineFirst(toSave, user?.id);
      setBlocks((prev) => {
        const map = new Map(prev.map((x) => [x.id, x]));
        for (const blk of toSave) map.set(blk.id, blk);
        return Array.from(map.values());
      });
    }
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.updated(
      t("afternoonNapAppliedMsg", {
        start: minutesToHHMM(baseStartMin),
        duration: dur,
        count: selectedSet.size,
      }),
      { category: "rest" }
    );
  };

  const handleClearAfternoonNap = async () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const nowIso = new Date().toISOString();
    const existingNaps = blocks.filter(
      (b) => !b.deletedAt && b.modePreset === modePreset && isAfternoonNapBlock(b)
    );
    if (existingNaps.length === 0) return;

    const deleted = existingNaps.map((b) => ({
      ...b,
      deletedAt: nowIso,
      version: b.version + 1,
      updatedAt: nowIso,
    }));
    await saveBlocksBatchOfflineFirst(deleted, user?.id);
    setBlocks((prev) => {
      const map = new Map(prev.map((x) => [x.id, x]));
      for (const blk of deleted) map.set(blk.id, blk);
      return Array.from(map.values());
    });
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.deleted(t("afternoonNapClearedMsg", { count: deleted.length }), {
      category: "rest",
      restoredTitle: tt("blockRestored"),
      onUndo: async () => {
        const stamp = new Date().toISOString();
        const revived = existingNaps.map((b) => ({
          ...b,
          deletedAt: null,
          version: b.version + 2,
          updatedAt: stamp,
        }));
        await saveBlocksBatchOfflineFirst(revived, user?.id);
        setBlocks((prev) => {
          const map = new Map(prev.map((x) => [x.id, x]));
          for (const blk of revived) map.set(blk.id, blk);
          return Array.from(map.values());
        });
      },
    });
  };

  const handleSaveBlock = async (block: ScheduleBlock, opts?: { silent?: boolean }) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const prevBlock = blocksRef.current.find((b) => b.id === block.id);
    try {
      await saveBlockOfflineFirst(block, user?.id);
    } catch (err) {
      notify.error(tt("saveFailed"), {
        description: err instanceof Error ? err.message : undefined,
        onRetry: () => handleSaveBlock(block, opts),
      });
      return;
    }
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === block.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = block;
        return copy;
      }
      return [...prev, block];
    });
    if (!opts?.silent && !block.deletedAt) {
      const title = localizeScheduleBlockTitle(
        block.objectTitle,
        locale,
        block.i18nTitles,
        profile.gradeLabel,
        activeAge
      );
      if (!prevBlock) {
        notify.created(tt("blockCreated"), {
          description: `${title}, ${describeWhen(block)}`,
          category: block.category,
        });
      } else {
        const before = describeWhen(prevBlock);
        const after = describeWhen(block);
        notify.updated(tt("blockUpdated"), {
          id: `block-upd-${block.id}`,
          description: title,
          diff: before !== after ? { from: before, to: after } : undefined,
          category: block.category,
        });
      }
    }
    if (block.category === "school" && !block.deletedAt) {
      const nextWindows = profile.schoolWindows.map((w) =>
        w.dayOfWeek === block.dayOfWeek
          ? { ...w, enabled: true, startMin: block.startMin, endMin: block.endMin }
          : w
      );
      await updateProfileQuick({ schoolWindows: nextWindows });
    }
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
  };

  const handleSaveBlocksBatch = async (updatedBlocks: ScheduleBlock[]) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    if (updatedBlocks.length === 0) return;
    await saveBlocksBatchOfflineFirst(updatedBlocks, user?.id);
    setBlocks((prev) => {
      const map = new Map(prev.map((x) => [x.id, x]));
      for (const blk of updatedBlocks) map.set(blk.id, blk);
      return Array.from(map.values());
    });
    const schoolUpdates = updatedBlocks.filter((b) => b.category === "school" && !b.deletedAt);
    if (schoolUpdates.length > 0) {
      const byDay = new Map(schoolUpdates.map((b) => [b.dayOfWeek, b]));
      const nextWindows = profile.schoolWindows.map((w) => {
        const hit = byDay.get(w.dayOfWeek);
        return hit ? { ...w, enabled: true, startMin: hit.startMin, endMin: hit.endMin } : w;
      });
      await updateProfileQuick({ schoolWindows: nextWindows });
      const monWin = nextWindows.find((w) => w.enabled && w.dayOfWeek <= 3);
      const friWin = nextWindows.find((w) => w.dayOfWeek === 4);
      if (monWin) {
        setUniformStart(minutesToHHMM(monWin.startMin));
        setUniformEnd(minutesToHHMM(monWin.endMin));
      }
      if (friWin) setUniformFriEnd(minutesToHHMM(friWin.endMin));
    }
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.updated(tt("batchUpdated", { count: updatedBlocks.length }), {
      category: updatedBlocks[0]?.category,
    });
  };

  const handleAutoSequenceOverlaps = useCallback(async (): Promise<number> => {
    if (!canEdit) {
      triggerLoginModal();
      return 0;
    }
    const result = autoSequenceSameDayOverlaps(blocks, modePreset, {
      sabbathEndLimitByDay: profile.sabbathEnabled
        ? { [profile.sabbathStartDow]: sabbathWindow.prepStartMin }
        : undefined,
    });
    if (result.movedBlocks.length === 0) return 0;

    const beforeById = new Map(blocks.map((b) => [b.id, b]));
    const rollbackSnapshots = result.movedBlocks
      .map((moved) => beforeById.get(moved.id))
      .filter((x): x is ScheduleBlock => Boolean(x))
      .map((orig) => ({
        ...orig,
        version: orig.version + 2,
        updatedAt: new Date().toISOString(),
      }));

    await saveBlocksBatchOfflineFirst(result.movedBlocks, user?.id ?? null);
    const movedMap = new Map(result.movedBlocks.map((b) => [b.id, b]));
    setBlocks((prev) => prev.map((x) => movedMap.get(x.id) ?? x));
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);

    const hadOverlaps = sameDayOverlapCount > 0;
    const hadTravelTight = travelConflictsMap.size > 0;
    notify.updated(
      locale === "id"
        ? hadTravelTight && !hadOverlaps
          ? `${result.movedBlocks.length} jadwal digeser agar ada jeda berangkat`
          : `${result.movedBlocks.length} jadwal ditata otomatis (anti bentrok & jeda berangkat)`
        : hadTravelTight && !hadOverlaps
          ? `Adjusted ${result.movedBlocks.length} block(s) to create travel buffers`
          : `Auto-sequenced ${result.movedBlocks.length} blocks with travel buffers`,
      {
        id: "auto-sequence-overlaps",
        description:
          locale === "id"
            ? "Durasi, hari, dan jam tetap venue dijaga; jeda perjalanan otomatis disisipkan (UU PDP: hanya estimasi menit)."
            : "Durations, days & fixed venue times preserved with clean departure travel buffers.",
        onUndo: async () => {
          await saveBlocksBatchOfflineFirst(rollbackSnapshots, user?.id ?? null);
          const rbMap = new Map(rollbackSnapshots.map((b) => [b.id, b]));
          setBlocks((prev) => prev.map((x) => rbMap.get(x.id) ?? x));
          const p = await getPendingOutbox();
          setPendingSyncCount(p.length);
        },
      }
    );
    return result.movedBlocks.length;
  }, [
    blocks,
    canEdit,
    locale,
    modePreset,
    profile.sabbathEnabled,
    profile.sabbathStartDow,
    sabbathWindow.prepStartMin,
    sameDayOverlapCount,
    travelConflictsMap.size,
    user?.id,
  ]);

  // Self-healing: automatically align legacy/seasonal Sabbath Sunset blocks to the profile's true city & timezone
  useEffect(() => {
    if (!workspaceReady || !canEdit || !effectiveProfile.sabbathEnabled || blocks.length === 0) {
      return;
    }
    const syncKey = `${effectiveProfile.id}:${effectiveProfile.cityName}:${sabbathWindow.fridayDate}:${sabbathWindow.fridaySunsetMin}`;
    if (sunsetSyncedKeyRef.current === syncKey) return;

    const previewSync = syncSabbathSunsetBlocks(blocks, sabbathWindow, effectiveProfile);
    if (previewSync.changedBlocks.length === 0) {
      sunsetSyncedKeyRef.current = syncKey;
      return;
    }

    sunsetSyncedKeyRef.current = syncKey;
    const id = window.setTimeout(() => {
      void (async () => {
        await saveBlocksBatchOfflineFirst(previewSync.changedBlocks, user?.id ?? null);
        const changedMap = new Map(previewSync.changedBlocks.map((b) => [b.id, b]));
        setBlocks((prev) => prev.map((x) => changedMap.get(x.id) ?? x));
        const pending = await getPendingOutbox();
        setPendingSyncCount(pending.length);
        const tzShort = formatTimezoneShort(
          effectiveProfile.tzOffsetHours,
          effectiveProfile.timezone
        );
        notify.updated(
          locale === "id"
            ? `Jam Sunset Sabat disinkronkan ke ${effectiveProfile.cityName}`
            : `Sabbath Sunset synced to ${effectiveProfile.cityName}`,
          {
            id: "sabbath-sunset-sync",
            description:
              locale === "id"
                ? `Jumat ${minutesToHHMM(sabbathWindow.fridaySunsetMin)} ${tzShort} · Sabtu ${minutesToHHMM(sabbathWindow.saturdaySunsetMin)} ${tzShort}`
                : `Fri ${minutesToHHMM(sabbathWindow.fridaySunsetMin)} ${tzShort} · Sat ${minutesToHHMM(sabbathWindow.saturdaySunsetMin)} ${tzShort}`,
          }
        );
      })();
    }, 100);
    return () => window.clearTimeout(id);
  }, [
    workspaceReady,
    canEdit,
    effectiveProfile,
    sabbathWindow,
    blocks,
    locale,
    user?.id,
  ]);

  // Automatically sequence legacy same-day colliding blocks ONCE per (profile, preset) load
  useEffect(() => {
    if (!workspaceReady || !canEdit || sameDayOverlapCount === 0) return;
    const key = `${profile.id}:${modePreset}`;
    if (autoSequencedKeyRef.current === key) return;
    autoSequencedKeyRef.current = key;
    const id = window.setTimeout(() => {
      void handleAutoSequenceOverlaps();
    }, 320);
    return () => window.clearTimeout(id);
  }, [workspaceReady, canEdit, sameDayOverlapCount, profile.id, modePreset, handleAutoSequenceOverlaps]);

  const handleNudgeBlockTime = async (block: ScheduleBlock, deltaMin: number) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const dur = Math.max(15, block.endMin - block.startMin);
    const nextStart = Math.max(0, Math.min(1439 - dur, block.startMin + deltaMin));
    await handleSaveBlock({
      ...block,
      startMin: nextStart,
      endMin: nextStart + dur,
      version: block.version + 1,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDropBlockAt = (blockId: string, targetDayIdx: number, targetStartMin?: number) => {
    if (!canEdit || !dragModeEnabled) return;
    const found = blocks.find((x) => x.id === blockId);
    if (!found || found.isLocked) return;

    const dur = Math.max(15, found.endMin - found.startMin);
    const nextStartMin =
      typeof targetStartMin === "number"
        ? Math.max(0, Math.min(1440 - dur, targetStartMin))
        : found.startMin;
    const nextEndMin = nextStartMin + dur;

    if (found.dayOfWeek === targetDayIdx && found.startMin === nextStartMin) return;

    const moved: ScheduleBlock = {
      ...found,
      dayOfWeek: targetDayIdx,
      startMin: nextStartMin,
      endMin: nextEndMin,
      version: found.version + 1,
      updatedAt: new Date().toISOString(),
    };
    const clashes = blocks.filter(
      (other) =>
        !other.deletedAt &&
        other.modePreset === modePreset &&
        other.id !== found.id &&
        other.dayOfWeek === targetDayIdx &&
        other.startMin < moved.endMin &&
        other.endMin > moved.startMin
    );
    void handleSaveBlock(moved, { silent: true });

    const dayName = days[targetDayIdx] ?? "";
    const movedTitle = localizeScheduleBlockTitle(
      moved.objectTitle,
      locale,
      moved.i18nTitles,
      profile.gradeLabel,
      activeAge
    );
    const movedOpts = {
      id: `block-upd-${moved.id}`,
      category: moved.category,
      diff: { from: describeWhen(found), to: describeWhen(moved) },
    };
    if (clashes.length > 0) {
      notify.updated(tt("blockMoved", { day: dayName }), {
        ...movedOpts,
        description: t("movedWithOverlapMsg", {
          title: movedTitle,
          day: dayName,
          clash: localizeScheduleBlockTitle(
            clashes[0].objectTitle,
            locale,
            clashes[0].i18nTitles,
            profile.gradeLabel,
            activeAge
          ),
        }),
      });
    } else {
      notify.updated(tt("blockMoved", { day: dayName }), {
        ...movedOpts,
        description: movedTitle,
      });
    }
  };

  const handleDeleteBlock = async (block: ScheduleBlock, opts?: { silent?: boolean }) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const deleted: ScheduleBlock = {
      ...block,
      deletedAt: new Date().toISOString(),
      version: block.version + 1,
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveBlockOfflineFirst(deleted, user?.id);
    } catch (err) {
      notify.error(tt("deleteFailed"), {
        description: err instanceof Error ? err.message : undefined,
        onRetry: () => handleDeleteBlock(block, opts),
      });
      return;
    }
    setBlocks((prev) => prev.filter((b) => b.id !== block.id));
    setActiveBlockId(null);
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    if (!opts?.silent) {
      notify.deleted(tt("blockDeleted"), {
        description: `${localizeScheduleBlockTitle(block.objectTitle, locale, block.i18nTitles, profile.gradeLabel, activeAge)}, ${describeWhen(block)}`,
        category: block.category,
        restoredTitle: tt("blockRestored"),
        onUndo: async () => {
          const revived: ScheduleBlock = {
            ...block,
            deletedAt: null,
            version: deleted.version + 1,
            updatedAt: new Date().toISOString(),
          };
          await saveBlockOfflineFirst(revived, user?.id);
          setBlocks((prev) => [...prev.filter((b) => b.id !== revived.id), revived]);
          const pend = await getPendingOutbox();
          setPendingSyncCount(pend.length);
        },
      });
    }
  };

  const handleSaveSyllabus = async (progress: ActivitySyllabusProgress) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const prevProgress = syllabusMap[progress.blockId];
    setSyllabusMap((prev) => ({ ...prev, [progress.blockId]: progress }));
    await saveSyllabusProgressOfflineFirst(progress, user?.id);
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    const owner = blocksRef.current.find((b) => b.id === progress.blockId);
    const ownerTitle = owner
      ? localizeScheduleBlockTitle(
          owner.objectTitle,
          locale,
          owner.i18nTitles,
          profile.gradeLabel,
          activeAge
        )
      : undefined;
    const before = prevProgress?.checkedModuleIds.length ?? 0;
    const after = progress.checkedModuleIds.length;
    if (after > before) {
      notify.created(tt("syllabusChecked"), {
        id: `syl-${progress.blockId}`,
        description: ownerTitle,
        category: owner?.category,
      });
    } else if (after < before) {
      notify.info(tt("syllabusUnchecked"), {
        id: `syl-${progress.blockId}`,
        description: ownerTitle,
      });
    } else {
      notify.updated(tt("syllabusSaved"), {
        id: `syl-${progress.blockId}`,
        description: ownerTitle,
        category: owner?.category,
      });
    }
  };

  const handleApplyAiMutations = async (mutations: AiClientMutation[]) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    for (const mut of mutations) {
      if (mut.type === "upsert_block") {
        await handleSaveBlock(mut.payload as unknown as ScheduleBlock, { silent: true });
      } else if (mut.type === "delete_block") {
        const targetId = String(mut.payload.id || "");
        const found = blocks.find((b) => b.id === targetId);
        if (found) await handleDeleteBlock(found, { silent: true });
      } else if (mut.type === "update_profile") {
        await updateProfileQuick(mut.payload as Partial<LearnerProfile>);
      } else if (mut.type === "toggle_syllabus_module") {
        const blockId = String(mut.payload.blockId || "");
        const moduleId = String(mut.payload.moduleId || "");
        const checked = Boolean(mut.payload.checked);
        const existing = syllabusMap[blockId] ?? {
          id: generateUlid(),
          profileId: profile.id,
          blockId,
          skillSlug: mut.payload.skillSlug ? String(mut.payload.skillSlug) : null,
          checkedModuleIds: [],
          customModules: [],
          targetMasteryWeeks: 8,
          reminderEnabled: true,
          reminderMinutesBefore: 15,
          notes: "",
          version: 1,
          updatedAt: new Date().toISOString(),
        };
        const nextChecked = checked
          ? Array.from(new Set([...existing.checkedModuleIds, moduleId]))
          : existing.checkedModuleIds.filter((id) => id !== moduleId);
        await handleSaveSyllabus({
          ...existing,
          checkedModuleIds: nextChecked,
          version: existing.version + 1,
          updatedAt: new Date().toISOString(),
        });
      }
    }
    notify.created(tt("aiApplied"), {
      description: tt("aiAppliedDesc", { count: mutations.length }),
    });
  };

  const handlePresetSwitch = async (nextMode: "normal" | "exam" | "holiday") => {
    setModePreset(nextMode);
    const existingForMode = blocks.filter((b) => b.modePreset === nextMode && !b.deletedAt);
    if (existingForMode.length === 0 && !canEdit) {
      const generated = generateDynamicScheduleTemplate(profile, catalogMap, nextMode);
      setBlocks((prev) => [...prev, ...generated]);
    }
  };

  const handleAdaptBlocksToActiveAge = async () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const fullMap = await ensureCatalogMapLoaded();
    const modeBlocks = blocks.filter((b) => b.modePreset === modePreset && !b.deletedAt);
    const adapted = adaptBlocksToLearnerAge(modeBlocks, fullMap, activeAge);
    const adaptedMap = new Map(adapted.map((b) => [b.id, b]));
    setBlocks((prev) => prev.map((b) => adaptedMap.get(b.id) ?? b));
    await saveBlocksBatchOfflineFirst(adapted, user?.id);
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    const displayGrade =
      formatUserGradeLabel(profile.gradeLabel, locale) || inferExactGradeForAge(activeAge, locale);
    notify.updated(tt("adaptedToAge", { age: activeAge }), {
      description: tt("adaptedToAgeDesc", { count: adapted.length, grade: displayGrade }),
    });
  };

  const handleRegenerateTemplate = async () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const fullMap = await ensureCatalogMapLoaded();
    const nowIso = new Date().toISOString();
    const toDelete = blocks
      .filter((b) => b.modePreset === modePreset && !b.deletedAt)
      .map((b) => ({ ...b, deletedAt: nowIso, version: b.version + 1, updatedAt: nowIso }));

    const fresh = generateDynamicScheduleTemplate(profile, fullMap, modePreset);
    await saveBlocksBatchOfflineFirst([...toDelete, ...fresh], user?.id);
    setBlocks((prev) => [...prev.filter((b) => b.modePreset !== modePreset), ...fresh]);
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.created(tt("templateRegenerated"), {
      description: tt("templateRegeneratedDesc", { count: fresh.length }),
      restoredTitle: tt("scheduleRestored"),
      onUndo: async () => {
        const stamp = new Date().toISOString();
        const revived = toDelete.map((b) => ({
          ...b,
          deletedAt: null,
          version: b.version + 1,
          updatedAt: stamp,
        }));
        const removedFresh = fresh.map((b) => ({
          ...b,
          deletedAt: stamp,
          version: b.version + 1,
          updatedAt: stamp,
        }));
        await saveBlocksBatchOfflineFirst([...removedFresh, ...revived], user?.id);
        setBlocks((prev) => [...prev.filter((b) => b.modePreset !== modePreset), ...revived]);
      },
    });
  };

  const handleClearCurrentModeBlocks = async () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const nowIso = new Date().toISOString();
    const toDelete = blocks
      .filter((b) => b.modePreset === modePreset && !b.deletedAt)
      .map((b) => ({ ...b, deletedAt: nowIso, version: b.version + 1, updatedAt: nowIso }));
    if (toDelete.length === 0) return;

    await saveBlocksBatchOfflineFirst(toDelete, user?.id);
    setBlocks((prev) => prev.filter((b) => b.modePreset !== modePreset));
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.deleted(tt("scheduleCleared"), {
      description: tt("scheduleClearedDesc", { count: toDelete.length }),
      restoredTitle: tt("scheduleRestored"),
      onUndo: async () => {
        const stamp = new Date().toISOString();
        const revived = toDelete.map((b) => ({
          ...b,
          deletedAt: null,
          version: b.version + 1,
          updatedAt: stamp,
        }));
        await saveBlocksBatchOfflineFirst(revived, user?.id);
        setBlocks((prev) => [...prev.filter((b) => b.modePreset !== modePreset), ...revived]);
        const pend = await getPendingOutbox();
        setPendingSyncCount(pend.length);
      },
    });
  };

  const handleToggleDoneToday = async (block: ScheduleBlock, cardEl?: HTMLElement | null) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    if (cardEl) animateTactilePop(cardEl);
    const doneToday = block.completedDates?.includes(todayIso);
    const updatedDates = doneToday
      ? block.completedDates.filter((d) => d !== todayIso)
      : [...(block.completedDates || []), todayIso];
    const nowIso = new Date().toISOString();
    const next: ScheduleBlock = {
      ...block,
      completedDates: updatedDates,
      version: block.version + 1,
      updatedAt: nowIso,
    };
    await saveBlockOfflineFirst(next, user?.id);
    setBlocks((prev) => prev.map((b) => (b.id === next.id ? next : b)));

    if (!doneToday) {
      const log: ScheduleActivityLog = {
        id: generateUlid(),
        profileId: profile.id,
        blockId: block.id,
        catalogObjectId: block.catalogObjectId ?? null,
        skillSlug: block.skillSlug ?? null,
        objectTitle: block.objectTitle,
        category: block.category,
        occurredDate: todayIso,
        durationMin: Math.max(5, block.endMin - block.startMin),
        learnerAgeAtTime: realAge,
        notes: block.notes,
        updatedAt: nowIso,
      };
      await saveActivityLogOfflineFirst(log, user?.id);
      setRecentLogs((prev) => [log, ...prev].slice(0, 20));
    }
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);

    const title = localizeScheduleBlockTitle(
      block.objectTitle,
      locale,
      block.i18nTitles,
      profile.gradeLabel,
      activeAge
    );
    if (doneToday) {
      notify.info(tt("doneUnmarked"), { id: `done-${block.id}`, description: title });
    } else {
      const todayDow = (new Date().getDay() + 6) % 7;
      const todaysBlocks = blocksRef.current.filter(
        (b) =>
          !b.deletedAt &&
          b.modePreset === modePreset &&
          b.dayOfWeek === todayDow &&
          b.category !== "rest"
      );
      const doneCount = todaysBlocks.filter((b) =>
        b.id === block.id ? true : b.completedDates?.includes(todayIso)
      ).length;
      if (todaysBlocks.length > 0 && doneCount >= todaysBlocks.length) {
        notify.reward(tt("dayComplete"), {
          id: "day-progress",
          description: tt("dayCompleteDesc", { count: doneCount }),
          category: block.category,
        });
      } else {
        notify.created(tt("doneMarked"), {
          id: "day-progress",
          description:
            todaysBlocks.length > 0
              ? `${tt("doneMarkedDesc", { title })}. ${tt("dayProgress", { done: doneCount, total: todaysBlocks.length })}`
              : tt("doneMarkedDesc", { title }),
          category: block.category,
        });
      }
    }
  };

  const handleAutoFixSabbath = async () => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const updated: ScheduleBlock[] = [];
    const nextBlocks = blocks.map((b) => {
      if (b.modePreset !== modePreset || b.deletedAt) return b;
      const conflict = conflictsMap.get(b.id);
      if (!conflict) return b;
      const dur = Math.max(15, b.endMin - b.startMin);
      const patched: ScheduleBlock = {
        ...b,
        dayOfWeek:
          conflict.suggestedDayOfWeek !== undefined ? conflict.suggestedDayOfWeek : b.dayOfWeek,
        endMin: conflict.suggestedEndMin !== undefined ? conflict.suggestedEndMin : b.endMin,
        startMin:
          conflict.suggestedEndMin !== undefined
            ? Math.max(12 * 60, conflict.suggestedEndMin - dur)
            : b.startMin,
        version: b.version + 1,
        updatedAt: new Date().toISOString(),
      };
      updated.push(patched);
      return patched;
    });
    setBlocks(nextBlocks);
    for (const u of updated) await saveBlockOfflineFirst(u, user?.id);
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.updated(tt("sabbathFixed"), {
      description: tt("sabbathFixedDesc", {
        count: updated.length,
        time: minutesToHHMM(sabbathWindow.prepStartMin),
      }),
      category: "sabbath",
    });
  };

  const handleManualSync = async () => {
    if (!user?.id) {
      triggerLoginModal();
      return;
    }
    setSyncBusy(true);
    try {
      const pushRes = await flushOutboxToSupabase(user.id);
      const pullRes = await pullDeltaFromSupabase(profile.id);
      await pullSyllabusFromSupabase(profile.id);
      const refreshed = await getBlocksLocal(profile.id);
      setBlocks(refreshed);
      setPendingSyncCount(pushRes.remaining);
      notify.synced(tt("syncDone"), {
        id: "manual-sync",
        description: tt("syncDoneDesc", { pushed: pushRes.flushed, merged: pullRes.merged }),
      });
    } catch (err) {
      notify.error(tt("syncFailed"), {
        id: "manual-sync",
        description: err instanceof Error ? err.message : tt("networkError"),
        onRetry: () => handleManualSync(),
      });
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDirectGoogleSheetsSync = async (mode: "push" | "pull") => {
    const url = profile.googleSheetWebhookUrl?.trim() || "";
    if (!url) {
      notify.info(t("webhookPlaceholder"));
      return;
    }
    setSyncBusy(true);
    try {
      const res = await syncWithGoogleSheetsWebhook(
        url,
        blocks,
        mode,
        profile.id,
        profile.displayName,
        syllabusMap
      );
      if (res.ok && mode === "pull" && res.blocks && res.blocks.length > 0) {
        await upsertBlocksLocal(res.blocks);
        setBlocks((prev) => {
          const map = new Map(prev.map((x) => [x.id, x]));
          for (const b of res.blocks!) map.set(b.id, b);
          return Array.from(map.values());
        });
      }
      if (res.ok) {
        notify.synced(tt("sheetsSynced"), { id: "sheets-sync", description: res.message });
      } else {
        notify.error(tt("syncFailed"), {
          id: "sheets-sync",
          description: res.message,
          onRetry: () => handleDirectGoogleSheetsSync(mode),
        });
      }
    } finally {
      setSyncBusy(false);
    }
  };

  const openBlockDrawer = (
    blk: ScheduleBlock | null,
    tab: ScheduleDrawerTab,
    dayIdx?: number
  ) => {
    if (!canEdit && (tab === "edit" || tab === "ai" || !blk)) {
      triggerLoginModal();
      return;
    }
    setActiveBlockId(blk?.id ?? null);
    setDrawerInitialDay(blk ? blk.dayOfWeek : dayIdx ?? 0);
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  const presetLabel =
    modePreset === "normal"
      ? t("presetNormal")
      : modePreset === "exam"
        ? t("presetExam")
        : t("presetHoliday");

  const handleImportGoogleSheetsCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    importGoogleSheetsCsvFile({
      file,
      profileId: profile.id,
      userId: user?.id,
      tt,
      onMergedBlocks: (imported) => {
        setBlocks((prev) => {
          const map = new Map(prev.map((x) => [x.id, x]));
          for (const b of imported) map.set(b.id, b);
          return Array.from(map.values());
        });
      },
    });
    e.target.value = "";
  };

  const handleImportJSONBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    importJsonBackupFile({
      file,
      fallbackProfileId: profile.id,
      userId: user?.id,
      tt,
      onRestored: ({ profile: restoredProf, blocks: restoredBlocks, customCatalogObjects, catalogCount: cnt }) => {
        if (customCatalogObjects) setCustomCatalogItems(customCatalogObjects);
        if (typeof cnt === "number") setCatalogCount(cnt);
        setProfile(restoredProf);
        setBlocks(restoredBlocks);
      },
    });
    e.target.value = "";
  };

  const handleCopyAppsScript = () => copyGoogleAppsScriptToClipboard(tt);
  const handleExportDesignerPDF = () =>
    exportDesignerPdfAction({
      blocks,
      modePreset,
      profile,
      syllabusMap,
      sabbathWindow,
      days,
      activeAge,
      presetLabel,
      locale,
      t,
      tt,
    });
  const handleCopyGoogleSheetsTable = (openSheetsNew: boolean) =>
    copyGoogleSheetsTableAction({
      blocks,
      modePreset,
      profile,
      syllabusMap,
      days,
      activeAge,
      locale,
      openSheetsNew,
      t,
      tt,
    });

  // Today's Path calculation (reuses local timezone nowDate & todayDowIdx)
  const nowMinOfDay = nowDate.getHours() * 60 + nowDate.getMinutes();
  const todaysPath = visibleBlocks
    .filter((b) => b.dayOfWeek === todayDowIdx && b.category !== "rest")
    .sort((a, b) => a.startMin - b.startMin);
  const todaysDoneCount = todaysPath.filter((b) => b.completedDates?.includes(todayIso)).length;
  const pendingToday = todaysPath.filter((b) => !b.completedDates?.includes(todayIso));
  const runningBlock = pendingToday.find((b) => b.startMin <= nowMinOfDay && b.endMin > nowMinOfDay);
  const upcomingBlock = pendingToday.find((b) => b.startMin > nowMinOfDay);
  const nextBlock = runningBlock ?? upcomingBlock ?? pendingToday[0] ?? null;
  const nextBlockStatus = !nextBlock
    ? ""
    : runningBlock
      ? tux("nowRunning")
      : nextBlock.startMin > nowMinOfDay
        ? nextBlock.startMin - nowMinOfDay <= 90
          ? tux("startsIn", { min: nextBlock.startMin - nowMinOfDay })
          : tux("startsLater", { time: minutesToHHMM(nextBlock.startMin) })
        : tux("leftover");
  const todaysPct =
    todaysPath.length > 0 ? Math.round((todaysDoneCount / todaysPath.length) * 100) : 0;

  return {
    user,
    authLoading,
    canEdit,
    locale,
    days,
    workspaceReady,
    profiles,
    profile: effectiveProfile,
    blocks,
    visibleBlocks,
    syllabusMap,
    recentLogs,
    customCatalogItems,
    setCustomCatalogItems,
    modePreset,
    presetLabel,
    simulatedAgeOffset,
    setSimulatedAgeOffset,
    isOnline,
    pendingSyncCount,
    catalogCount,
    setCatalogCount,
    hideRest,
    setHideRest,
    motionPref,
    toggleMotionPref,
    mobileDay,
    setMobileDay: handleSelectMobileDay,
    jumpToToday,
    weekDates,
    mobileToolsOpen,
    toggleTools,
    boardView,
    handleSelectBoardView,
    dragModeEnabled,
    handleToggleDragMode,
    timePopoverBlock,
    setTimePopoverBlockId,
    spotlightCat,
    setSpotlightCat,
    syncBusy,
    bgSyncing,
    profileModalOpen,
    setProfileModalOpen,
    drawerOpen,
    setDrawerOpen,
    drawerTab,
    drawerInitialDay,
    activeBlock,
    openPanel,
    setOpenPanel,
    schoolEditMode,
    setSchoolEditMode,
    uniformStart,
    setUniformStart,
    uniformEnd,
    setUniformEnd,
    uniformFriEnd,
    setUniformFriEnd,
    napStart,
    setNapStart,
    napDuration,
    setNapDuration,
    napDays,
    setNapDays,
    activeAge,
    activeAgeBand,
    sabbathWindow,
    conflictsMap,
    sameDayOverlapCount,
    travelConflictsMap,
    todayIso,
    todayDowIdx,
    nowMinOfDay,
    weeklyMetrics,
    roadmapSkills,
    todaysPath,
    todaysDoneCount,
    todaysPct,
    nextBlock,
    nextBlockStatus,
    ensureCatalogMapLoaded,
    handleOnboardingComplete,
    switchProfile,
    handleSaveProfileModal,
    handleDeleteProfile,
    updateProfileQuick,
    updateSchoolWindow,
    handleApplyUniformSchoolHours,
    handleApplyUniformAfternoonNap,
    handleClearAfternoonNap,
    handleSaveBlock,
    handleSaveBlocksBatch,
    handleAutoSequenceOverlaps,
    handleNudgeBlockTime,
    handleDropBlockAt,
    handleDeleteBlock,
    handleSaveSyllabus,
    handleApplyAiMutations,
    handlePresetSwitch,
    handleAdaptBlocksToActiveAge,
    handleRegenerateTemplate,
    handleClearCurrentModeBlocks,
    handleToggleDoneToday,
    handleAutoFixSabbath,
    handleManualSync,
    handleDirectGoogleSheetsSync,
    openBlockDrawer,
    handleImportGoogleSheetsCSV,
    handleImportJSONBackup,
    handleCopyAppsScript,
    handleExportDesignerPDF,
    handleCopyGoogleSheetsTable,
  };
}
