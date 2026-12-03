"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import {
  Plus,
  Bot,
  UserCog,
  FileSpreadsheet,
  Map as MapIcon,
  SlidersHorizontal,
  Cloud,
  Wifi,
  WifiOff,
  Check,
  AlertTriangle,
  Sunrise,
  Sparkles,
  Moon,
  ListChecks,
  Pencil,
  CalendarArrowDown,
  Download,
  Upload,
  RefreshCw,
  Copy,
  Layers,
  Lock,
  Loader2,
  FileText,
  Printer,
  ExternalLink,
  Database,
  Trash2,
  X,
  Zap,
  ChevronDown,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";
import { HairlineFigureHost } from "@/components/hairline-figure";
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
  ScheduleActivityLog,
  ScheduleBlock,
  ScheduleCatalogObject,
  ScheduleCategory,
  SabbathConflict,
  SchoolWindowRule,
  SelectedWizardSkill,
} from "@/types/schedule";
import {
  AGE_BANDS,
  calculateAgeYears,
  getAgeBandForAge,
  resolveCatalogObjectForAge,
} from "@/lib/age-progression";
import {
  computeWeeklySabbathWindow,
  evaluateBlockAgainstSabbath,
  hhmmToMinutes,
  minutesToHHMM,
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
  upsertCatalogBatch,
} from "@/lib/offline-db";
import {
  deleteProfileOfflineFirst,
  ensureLocalCatalogSeeded,
  flushOutboxToSupabase,
  isSupabaseConfigured,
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
  exportCatalogObjectsToCSV,
  exportScheduleBlocksToGoogleSheetsCSV,
  exportScheduleBlocksToICS,
  exportScheduleWorkspaceJSON,
  parseScheduleBlocksFromGoogleSheetsCSV,
  parseScheduleWorkspaceJSON,
} from "@/lib/google-sheets";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import {
  formatUserGradeLabel,
  inferExactGradeForAge,
  localizeAgeBand,
  localizeScheduleBlockTitle,
} from "@/lib/schedule-i18n";
import { generateUlid, isValidUlid } from "@/lib/ulid";

// Code-split heavy interactive modals/drawers (saves ~2.6MB+ from initial /schedule JS chunk!)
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

/** O(1) default syllabus module count — avoids importing 2.5MB skills-data + markdown parser into matrix render! */
function estimateDefaultModuleCount(category: ScheduleCategory, hasSkillSlug: boolean): number {
  if (hasSkillSlug) return 4;
  return category === "rest" || category === "play" || category === "sabbath" ? 3 : 4;
}

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ScheduleWorkspace() {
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

  const boardRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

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
        ? locale === "id" ? "Animasi UI: Dinamis" : "UI Motion: Dynamic"
        : locale === "id" ? "Animasi UI: Tenang" : "UI Motion: Calm",
      { id: "motion-mode" }
    );
  };
  const [mobileDay, setMobileDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  // Focus mode (default): advanced tools tucked away so first-time learners see one clear path.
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
  const [dragBlockId, setDragBlockId] = useState<string | null>(null);
  const [dragOverDay, setDragOverDay] = useState<number | null>(null);
  const [spotlightCat, setSpotlightCat] = useState<ScheduleCategory | null>(null);
  // Every status line is now a Ledger Toast (info kind unless a handler calls notify.* with a richer kind)
  const setStatusMessage = useCallback((msg: string) => {
    if (msg) notify.info(msg);
  }, []);
  const [syncBusy, setSyncBusy] = useState(false);
  const [bgSyncing, setBgSyncing] = useState(false);
  const [seedCatalogItems, setSeedCatalogItems] = useState<ScheduleCatalogObject[]>([]);
  const seedLoadPromiseRef = useRef<Promise<Map<string, ScheduleCatalogObject>> | null>(null);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<
    "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit"
  >("syllabus");
  const [drawerInitialDay, setDrawerInitialDay] = useState(0);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [openPanel, setOpenPanel] = useState<"none" | "settings" | "sheets" | "roadmap">("none");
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

  // Lazy-load 888 catalog seeds ONLY when actually needed (template generation, roadmap, CSV export)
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

  // Hydrate catalog lazily when user opens Roadmap panel
  useEffect(() => {
    if (openPanel === "roadmap" && seedCatalogItems.length === 0) {
      void ensureCatalogMapLoaded();
    }
  }, [openPanel, seedCatalogItems.length, ensureCatalogMapLoaded]);

  const realAge = useMemo(() => calculateAgeYears(profile.birthDate), [profile.birthDate]);
  const activeAge = Math.min(99, Math.max(4, realAge + simulatedAgeOffset));
  const activeAgeBand = useMemo(() => getAgeBandForAge(activeAge), [activeAge]);

  const sabbathWindow = useMemo(
    () => computeWeeklySabbathWindow(new Date(), profile),
    [profile]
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
    () => (activeBlockId ? blocks.find((b) => b.id === activeBlockId && !b.deletedAt) ?? null : null),
    [activeBlockId, blocks]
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

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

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
  }, [openPanel]);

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
      // 1. GUEST MODE: Instant in-memory Read-Only Preview (< 20ms, zero DB/catalog round-trip!)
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

      // 0. Deferred idle IndexedDB catalog seeding for signed-in users (never competes with first paint / TBT)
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

      // 2. AUTHENTICATED MODE — STAGE A: INSTANT LOCAL-FIRST PAINT FROM INDEXEDDB (< 30ms!)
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
        // Paint immediately BEFORE waiting on remote Supabase Tokyo network round-trips!
        setWorkspaceReady(true);
      }

      // 3. AUTHENTICATED MODE — STAGE B: PARALLEL NON-BLOCKING CLOUD RECONCILIATION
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
        // Flush outbox + pull remote profiles in parallel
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

        // Pull blocks & syllabus IN PARALLEL (2x faster than serial!)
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
    if (friWin) {
      setUniformFriEnd(minutesToHHMM(friWin.endMin));
    }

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
    if (friSchoolWin) {
      setUniformFriEnd(minutesToHHMM(friSchoolWin.endMin));
    }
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
      setProfiles((prev) => prev.map((p) => (p.id === next.id ? next : p)));
      setProfile(next);
      // ALWAYS sync & heal active school block titles whenever profile has an explicit gradeLabel
      // (even if gradeLabel was already saved earlier while stale "Kelas 1–4" blocks remained!)
      const formattedNextGrade = formatUserGradeLabel(next.gradeLabel, "id");
      if (formattedNextGrade) {
        const nowIso = new Date().toISOString();
        const updatedSchools = blocksRef.current
          .filter((b) => !b.deletedAt && b.category === "school")
          .map((b) => {
            const win = next.schoolWindows.find((w) => w.dayOfWeek === b.dayOfWeek);
            const prefix = win?.label || (b.dayOfWeek === 4 ? "Sekolah (Jumat)" : "Sekolah");
            const expectedTitle = `${prefix} · ${formattedNextGrade}`;
            if (b.objectTitle === expectedTitle) return null;
            return {
              ...b,
              objectTitle: expectedTitle,
              i18nTitles: undefined,
              version: b.version + 1,
              updatedAt: nowIso,
            };
          })
          .filter((b): b is NonNullable<typeof b> => b !== null);
        if (updatedSchools.length > 0) {
          await saveBlocksBatchOfflineFirst(updatedSchools, user?.id);
          setBlocks((prev) => {
            const map = new Map(prev.map((x) => [x.id, x]));
            for (const s of updatedSchools) map.set(s.id, s);
            return Array.from(map.values());
          });
        }
      }
      notify.updated(tt("profileSaved"), { id: `profile-save-${next.id}`, description: next.displayName });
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
    if (remaining[0]) {
      await switchProfile(remaining[0].id);
    }
    notify.deleted(tt("profileDeleted"), { description: removedProfile?.displayName });
  };

  const updateProfileQuick = async (patch: Partial<LearnerProfile>) => {
    if (!canEdit) {
      triggerLoginModal();
      return;
    }
    const next: LearnerProfile = {
      ...profile,
      ...patch,
      version: profile.version + 1,
      updatedAt: new Date().toISOString(),
    };
    setProfile(next);
    setProfiles((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    await saveProfileOfflineFirst(next, user?.id);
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
        const revived = existingNaps.map((b) => ({ ...b, deletedAt: null, version: b.version + 2, updatedAt: stamp }));
        await saveBlocksBatchOfflineFirst(revived, user?.id);
        setBlocks((prev) => {
          const map = new Map(prev.map((x) => [x.id, x]));
          for (const blk of revived) map.set(blk.id, blk);
          return Array.from(map.values());
        });
      },
    });
  };

  const describeWhen = (b: ScheduleBlock) =>
    tt("whenAt", { day: days[b.dayOfWeek] ?? "", time: `${minutesToHHMM(b.startMin)}–${minutesToHHMM(b.endMin)}` });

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
      const title = localizeScheduleBlockTitle(block.objectTitle, locale, block.i18nTitles, profile.gradeLabel);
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
      for (const blk of updatedBlocks) {
        map.set(blk.id, blk);
      }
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
      if (friWin) {
        setUniformFriEnd(minutesToHHMM(friWin.endMin));
      }
    }
    const pending = await getPendingOutbox();
    setPendingSyncCount(pending.length);
    notify.updated(tt("batchUpdated", { count: updatedBlocks.length }), {
      category: updatedBlocks[0]?.category,
    });
  };

  // 1-Click Direct Card Time Shift (-15m / +15m)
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
        description: `${localizeScheduleBlockTitle(block.objectTitle, locale, block.i18nTitles, profile.gradeLabel)}, ${describeWhen(block)}`,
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
      ? localizeScheduleBlockTitle(owner.objectTitle, locale, owner.i18nTitles, profile.gradeLabel)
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
      notify.info(tt("syllabusUnchecked"), { id: `syl-${progress.blockId}`, description: ownerTitle });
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
        const blk = mut.payload as unknown as ScheduleBlock;
        await handleSaveBlock(blk, { silent: true });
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
    notify.created(tt("aiApplied"), { description: tt("aiAppliedDesc", { count: mutations.length }) });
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
    const displayGrade = formatUserGradeLabel(profile.gradeLabel, locale) || inferExactGradeForAge(activeAge, locale);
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
        const revived = toDelete.map((b) => ({ ...b, deletedAt: null, version: b.version + 1, updatedAt: stamp }));
        const removedFresh = fresh.map((b) => ({ ...b, deletedAt: stamp, version: b.version + 1, updatedAt: stamp }));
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
        const revived = toDelete.map((b) => ({ ...b, deletedAt: null, version: b.version + 1, updatedAt: stamp }));
        await saveBlocksBatchOfflineFirst(revived, user?.id);
        setBlocks((prev) => [...prev.filter((b) => b.modePreset !== modePreset), ...revived]);
        const pend = await getPendingOutbox();
        setPendingSyncCount(pend.length);
      },
    });
  };

  const handleToggleDoneToday = async (
    block: ScheduleBlock,
    cardEl?: HTMLElement | null
  ) => {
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

    const title = localizeScheduleBlockTitle(block.objectTitle, locale, block.i18nTitles, profile.gradeLabel);
    if (doneToday) {
      notify.info(tt("doneUnmarked"), { id: `done-${block.id}`, description: title });
    } else {
      const todayDow = (new Date().getDay() + 6) % 7;
      const todaysBlocks = blocksRef.current.filter(
        (b) => !b.deletedAt && b.modePreset === modePreset && b.dayOfWeek === todayDow && b.category !== "rest"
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
          description: todaysBlocks.length > 0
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
      setStatusMessage(t("webhookPlaceholder"));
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
    tab: "syllabus" | "quiz" | "references" | "mindset" | "ai" | "edit",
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

  const handleImportGoogleSheetsCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const imported = parseScheduleBlocksFromGoogleSheetsCSV(
        String(reader.result || ""),
        profile.id
      );
      if (imported.length === 0) {
        notify.error(tt("importFailed"), { description: tt("importFailedDesc") });
        return;
      }
      for (const b of imported) await saveBlockOfflineFirst(b, user?.id);
      setBlocks((prev) => {
        const map = new Map(prev.map((x) => [x.id, x]));
        for (const b of imported) map.set(b.id, b);
        return Array.from(map.values());
      });
      notify.synced(tt("importDone"), { description: tt("importDoneDesc", { count: imported.length }) });
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleImportJSONBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const parsed = parseScheduleWorkspaceJSON(String(reader.result || ""));
      if (!parsed) {
        notify.error(tt("importFailed"), { description: tt("importFailedDesc") });
        return;
      }
      const nextProfile: LearnerProfile = {
        ...parsed.profile,
        id: isValidUlid(parsed.profile.id) ? parsed.profile.id : profile.id,
        updatedAt: new Date().toISOString(),
      };
      await saveProfileOfflineFirst(nextProfile, user?.id);
      if (parsed.customCatalogObjects?.length) {
        await upsertCatalogBatch(parsed.customCatalogObjects, 100);
        setCustomCatalogItems(parsed.customCatalogObjects);
        setCatalogCount(await getCatalogCount());
      }
      const normalizedBlocks = parsed.blocks.map((b) => ({
        ...b,
        id: isValidUlid(b.id) ? b.id : generateUlid(),
        profileId: nextProfile.id,
      }));
      await upsertBlocksLocal(normalizedBlocks);
      setProfile(nextProfile);
      setBlocks(normalizedBlocks);
      notify.synced(tt("importDone"), { description: tt("importDoneDesc", { count: normalizedBlocks.length }) });
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleCopyAppsScript = async () => {
    const deployUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (typeof window !== "undefined" ? window.location.origin : "https://YOUR_DOMAIN.vercel.app");
    try {
      const res = await fetch("/docs/google-sheets-apps-script.js");
      let script = res.ok ? await res.text() : "";
      if (script) {
        script = script.replace(
          /const APP_SYNC_URL\s*=\s*"[^"]*";/,
          `const APP_SYNC_URL = "${deployUrl}/api/schedule/sync";`
        );
      } else {
        script = `// Human Skill Tree — Google Sheets 2-Way Companion Bridge v3\nconst APP_SYNC_URL = "${deployUrl}/api/schedule/sync";`;
      }
      await navigator.clipboard.writeText(script);
      notify.created(tt("copied"), {
        description: tt("scriptPasteHint"),
      });
    } catch {
      notify.error(tt("copyFailed"), { description: "/docs/google-sheets-apps-script.js" });
    }
  };

  const buildCategoryLabels = (): Record<ScheduleCategory, string> => ({
    math: t("cat_math"),
    music: t("cat_music"),
    sports: t("cat_sports"),
    ai_tech: t("cat_ai_tech"),
    finance_biz: t("cat_finance_biz"),
    communication: t("cat_communication"),
    learning_meta: t("cat_learning_meta"),
    wellness: t("cat_wellness"),
    school: t("cat_school"),
    sabbath: t("cat_sabbath"),
    play: t("cat_play"),
    rest: t("cat_rest"),
  });

  const handleExportDesignerPDF = async () => {
    const activeBlocks = blocks.filter((b) => b.modePreset === modePreset && !b.deletedAt);
    const { exportScheduleToDesignerPDF } = await import("@/lib/schedule-export-pdf");
    const ok = exportScheduleToDesignerPDF({
      blocks: activeBlocks,
      profile,
      syllabusMap,
      sabbathWindow,
      days,
      activeAge,
      gradeLabel: formatUserGradeLabel(profile.gradeLabel, locale) || inferExactGradeForAge(activeAge, locale),
      modeLabel: presetLabel,
      locale,
      categoryLabels: buildCategoryLabels(),
    });
    if (ok) notify.created(tt("exported"), { description: t("pdfReadyMsg") });
    else notify.error(t("pdfPopupBlockedMsg"), { onRetry: () => handleExportDesignerPDF() });
  };

  const handleCopyGoogleSheetsTable = async (openSheetsNew: boolean) => {
    const activeBlocks = blocks.filter((b) => b.modePreset === modePreset && !b.deletedAt);
    const { copyScheduleForGoogleSheets } = await import("@/lib/schedule-export-pdf");
    const ok = await copyScheduleForGoogleSheets({
      blocks: activeBlocks,
      profile,
      syllabusMap,
      days,
      activeAge,
      locale,
      categoryLabels: buildCategoryLabels(),
    });
    if (openSheetsNew && typeof window !== "undefined") {
      window.open("https://sheets.new", "_blank", "noopener,noreferrer");
    }
    if (ok) notify.created(tt("copied"), { description: t("sheetsCopiedReadyMsg") });
    else notify.error(t("sheetsCopyFailedMsg"), { onRetry: () => handleCopyGoogleSheetsTable(openSheetsNew) });
  };

  const presetLabel =
    modePreset === "normal"
      ? t("presetNormal")
      : modePreset === "exam"
        ? t("presetExam")
        : t("presetHoliday");

  // ── Today's path: the one next step, so a learner never has to decode the whole week to begin ──
  const nowDate = new Date(nowTick);
  const todayDowIdx = (nowDate.getDay() + 6) % 7;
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
  const todaysPct = todaysPath.length > 0 ? Math.round((todaysDoneCount / todaysPath.length) * 100) : 0;

  if (authLoading || !workspaceReady) {
    return (
      <div className="mx-auto flex max-w-[1440px] items-center justify-center gap-2.5 px-4 py-20 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--phase-0-accent)]" aria-hidden="true" />
        <span>{t("loadingWorkspace")}</span>
      </div>
    );
  }

  // Logged-in user with 0 real profiles -> Zero-Hardcode Efficient Onboarding Wizard that auto-fills schedule!
  if (user && profiles.length === 0) {
    return (
      <ScheduleOnboardingWizard
        authEmail={user.email || ""}
        userId={user.id}
        suggestedName={
          user.user_metadata?.full_name ||
          user.user_metadata?.user_name ||
          ""
        }
        onComplete={handleOnboardingComplete}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 md:px-6">
      {/* Guest Read-Only Preview Banner */}
      {!canEdit && (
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

      {/* Command Header Surface — Ultra-Clean on Mobile, Architectural Deck on Tablet/Desktop */}
      <section className="space-y-3 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-3.5 sm:space-y-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-4">
          <div className="min-w-0 space-y-2">
            {/* Desktop/Tablet Metadata Strip (collapsed inside Mobile Tools on phones to prevent vertical bloat) */}
            <div className={`${mobileToolsOpen ? "flex" : "hidden"} flex-wrap items-center gap-1.5 text-xs sm:gap-2`}>
              {!canEdit ? (
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-2.5 py-0.5 font-semibold text-[var(--phase-3-accent)]">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {t("guestReadOnlyBadge")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2.5 py-0.5 font-medium text-[var(--phase-2-accent)]">
                  {bgSyncing ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : isOnline ? (
                    <Wifi className="h-3 w-3" />
                  ) : (
                    <WifiOff className="h-3 w-3" />
                  )}
                  {isOnline ? t("onlinePwa") : t("offlineIndexedDb")}
                </span>
              )}
              <span className="rounded-[6px] border border-border bg-secondary px-2.5 py-0.5 font-mono text-[11px] text-foreground">
                {t("ulidCursorBadge", { count: catalogCount })}
              </span>
              <span className="rounded-[6px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2.5 py-0.5 font-medium text-[var(--phase-1-accent)]">
                {t("ageBadge", {
                  age: activeAge,
                  grade:
                    formatUserGradeLabel(profile.gradeLabel, locale) ||
                    inferExactGradeForAge(activeAge, locale),
                })}
              </span>
              <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-2.5 py-0.5 font-medium text-[var(--phase-3-accent)]">
                <Sunrise className="h-3 w-3" />
                {t("sunsetBadge", {
                  time: minutesToHHMM(sabbathWindow.fridaySunsetMin),
                  city: profile.cityName,
                })}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => (canEdit ? setProfileModalOpen(true) : triggerLoginModal())}
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm font-bold text-white transition-transform hover:scale-105 active:scale-95"
                  style={{ backgroundColor: profile.avatarColor || "#6d28d9" }}
                  title={canEdit ? t("profileModalTitle") : t("guestLoginCta")}
                >
                  {canEdit ? (
                    (profile.displayName || "S")[0].toUpperCase()
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h1 className="truncate text-base font-bold tracking-[-0.02em] text-foreground sm:text-xl">
                      {profile.displayName || t("guestPreviewTitle")}
                    </h1>
                    <span className={`${mobileToolsOpen ? "hidden" : "inline-flex"} rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--phase-1-accent)]`}>
                      {t("ageBadge", {
                        age: activeAge,
                        grade:
                          formatUserGradeLabel(profile.gradeLabel, locale) ||
                          inferExactGradeForAge(activeAge, locale),
                      })}
                    </span>
                  </div>
                  <p className="line-clamp-1 text-[11px] text-muted-foreground sm:line-clamp-2 sm:text-xs">
                    {profile.longTermGoal || t("defaultGoalSubtitle")}
                  </p>
                </div>
              </div>

              {/* Focus / All-tools switch: one clear path by default, the full deck on demand (persisted) */}
              <button
                type="button"
                onClick={toggleTools}
                aria-expanded={mobileToolsOpen}
                className={`inline-flex shrink-0 items-center gap-1 rounded-[8px] border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  mobileToolsOpen
                    ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                    : "border-border bg-secondary text-foreground hover:bg-accent"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mobileToolsOpen ? tux("focusMode") : tux("allTools")}</span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform duration-200 ${mobileToolsOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* Primary Actions: Clean 2-Column Hero Pair on Mobile, Full Toolbar on Tablet/Desktop */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {canEdit ? (
              <>
                <div className="grid grid-cols-2 gap-2 sm:contents">
                  <ActionButton
                    lockMs={140}
                    onClick={() => openBlockDrawer(null, "ai")}
                    icon={<Bot className="h-4 w-4" aria-hidden="true" />}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-accent)] px-3 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 active:scale-[0.98]"
                  >
                    {t("aiMentorBtn")}
                  </ActionButton>
                  <ActionButton
                    lockMs={140}
                    onClick={() => openBlockDrawer(null, "edit")}
                    icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 active:scale-[0.98]"
                  >
                    {t("addActivityBtn")}
                  </ActionButton>
                </div>

                {/* Secondary Tools: Always visible on sm+, expandable cleanly via "Alat" on phones */}
                <div
                  className={`${
                    mobileToolsOpen ? "grid grid-cols-2 gap-2" : "hidden"
                  } sm:contents`}
                >
                  <ActionButton
                    lockMs={140}
                    onClick={() => setProfileModalOpen(true)}
                    icon={<UserCog className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-2 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent"
                  >
                    {t("profilesBtn", { count: profiles.length })}
                  </ActionButton>
                  <ActionButton
                    lockMs={140}
                    onClick={() => setOpenPanel((p) => (p === "sheets" ? "none" : "sheets"))}
                    icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                      openPanel === "sheets"
                        ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                        : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                    }`}
                  >
                    {t("exportStudioBtn")}
                  </ActionButton>
                </div>

                {/* Advanced tools: only in All-tools mode (any screen size) */}
                <div className={`${mobileToolsOpen ? "grid grid-cols-2 gap-2 sm:contents" : "hidden"}`}>
                  <ActionButton
                    lockMs={140}
                    onClick={() => setOpenPanel((p) => (p === "roadmap" ? "none" : "roadmap"))}
                    icon={<MapIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                      openPanel === "roadmap"
                        ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                        : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                    }`}
                  >
                    {t("ageMapBtn")}
                  </ActionButton>
                  <ActionButton
                    lockMs={140}
                    onClick={() => setOpenPanel((p) => (p === "settings" ? "none" : "settings"))}
                    icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                      openPanel === "settings"
                        ? "border-primary bg-accent text-foreground"
                        : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                    }`}
                  >
                    {t("schoolSabbathBtn")}
                  </ActionButton>
                  <ActionButton
                    loading={syncBusy}
                    onClick={() => handleManualSync()}
                    icon={<Cloud className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
                    className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50 sm:col-span-1"
                  >
                    {syncBusy
                      ? t("syncing")
                      : `${t("syncBtn")} (${isSupabaseConfigured() ? pendingSyncCount : t("localLabel")})`}
                  </ActionButton>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <ActionButton
                  lockMs={140}
                  onClick={() => setOpenPanel((p) => (p === "sheets" ? "none" : "sheets"))}
                  icon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                    openPanel === "sheets"
                      ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                      : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
                  }`}
                >
                  {t("exportStudioBtn")}
                </ActionButton>
                <ActionButton
                  lockMs={140}
                  onClick={() => setOpenPanel((p) => (p === "roadmap" ? "none" : "roadmap"))}
                  icon={<MapIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors ${
                    openPanel === "roadmap"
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
        </div>

        {/* Dynamic Age Simulation & Mode Bar (Presets always single-line scrollable on phone; slider/toggles inside Tools on mobile) */}
        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 lg:grid-cols-12 lg:items-center">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:col-span-5 lg:flex-wrap">
            {(["normal", "exam", "holiday"] as const).map((m) => (
              <ActionButton
                key={m}
                lockMs={160}
                onClick={() => handlePresetSwitch(m)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                  modePreset === m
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
              mobileToolsOpen ? "flex" : "hidden"
            } flex-wrap items-center gap-3 lg:col-span-4`}
          >
            <div className="flex-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">
                  {t("ageSimulation", { age: activeAge })}
                </span>
                {canEdit && (
                  <ActionButton
                    onClick={() => handleAdaptBlocksToActiveAge()}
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
                value={simulatedAgeOffset}
                onChange={(e) => setSimulatedAgeOffset(Number(e.target.value))}
                className="mt-1 w-full accent-[var(--phase-0-accent)]"
                aria-label={t("ageSimulation", { age: activeAge })}
              />
            </div>
            {simulatedAgeOffset > 0 && (
              <ActionButton
                lockMs={120}
                onClick={() => setSimulatedAgeOffset(0)}
                className="inline-flex items-center gap-1 rounded-[6px] border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
              >
                {t("reset")}
              </ActionButton>
            )}
          </div>

          <div
            className={`${
              mobileToolsOpen ? "flex" : "hidden"
            } flex-wrap items-center gap-4 text-xs sm:justify-end lg:col-span-3`}
          >
            {canEdit && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-foreground">
                <input
                  type="checkbox"
                  checked={profile.sabbathEnabled}
                  onChange={(e) => void updateProfileQuick({ sabbathEnabled: e.target.checked })}
                />
                {t("sabbathGuard")}
              </label>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
              <input
                type="checkbox"
                checked={hideRest}
                onChange={(e) => setHideRest(e.target.checked)}
              />
              {t("hideRest")}
            </label>
            <button
              type="button"
              onClick={toggleMotionPref}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[7px] border border-border bg-secondary px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Sparkles className="h-3 w-3 text-[var(--phase-0-accent)]" aria-hidden="true" />
              <span>
                {motionPref === "dynamic"
                  ? locale === "id" ? "Animasi: Dinamis" : "Motion: Dynamic"
                  : locale === "id" ? "Animasi: Tenang" : "Motion: Calm"}
              </span>
            </button>
          </div>
        </div>

        {/* Collapsible Panels */}
        <div ref={panelRef}>
        {openPanel === "sheets" && (
          <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-secondary/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-foreground">{t("exportStudioTitle")}</h2>
                  <p className="text-xs text-muted-foreground">{t("exportStudioSubtitle")}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenPanel("none")}
                aria-label={t("closeBtn")}
                className="cursor-pointer rounded-[7px] p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* 4-Card Hallmark Visual Export & Conversion Studio */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* Card 1: Designer Printable PDF with Vector SVG Icons */}
              <div className="flex flex-col justify-between gap-3 rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
                    <FileText className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-foreground">{t("pdfCardTitle")}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("pdfCardDesc")}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ActionButton
                    onClick={() => handleExportDesignerPDF()}
                    icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
                  >
                    {t("exportPdfBtn")}
                  </ActionButton>
                  <span className="rounded-[5px] border border-border bg-secondary px-2 py-1 font-mono text-[10px] text-muted-foreground">
                    A4 Landscape · Vector SVG
                  </span>
                </div>
              </div>

              {/* Card 2: Google Sheets 1-Click & CSV */}
              <div className="flex flex-col justify-between gap-3 rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--node-surface)] p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
                    <FileSpreadsheet className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-foreground">{t("sheetsCardTitle")}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("sheetsCardDesc")}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ActionButton
                    onClick={() => handleCopyGoogleSheetsTable(true)}
                    icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-2-accent)] px-3 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
                  >
                    {t("copyOpenSheetsBtn")}
                  </ActionButton>
                  <ActionButton
                    onClick={() =>
                      downloadTextFile(
                        "\uFEFF" +
                          exportScheduleBlocksToGoogleSheetsCSV(
                            blocks.filter((b) => b.modePreset === modePreset && !b.deletedAt)
                          ),
                        `schedule-${(profile.displayName || "weekly").toLowerCase().replace(/\s+/g, "-")}-${todayIso}.csv`,
                        "text/csv;charset=utf-8;"
                      )
                    }
                    icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-2 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    {t("exportCsv")}
                  </ActionButton>
                  {canEdit && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-accent">
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" /> {t("importCsv")}
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        onChange={handleImportGoogleSheetsCSV}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Card 3: Calendar .ICS & Age Skill Catalog CSV */}
              <div className="flex flex-col justify-between gap-3 rounded-[10px] border border-[var(--phase-1-border)] bg-[var(--node-surface)] p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]">
                    <CalendarArrowDown className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-foreground">{t("calendarCardTitle")}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("calendarCardDesc")}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ActionButton
                    onClick={() => {
                      downloadTextFile(
                        exportScheduleBlocksToICS(
                          blocks.filter((b) => b.modePreset === modePreset && !b.deletedAt),
                          profile
                        ),
                        `schedule-${modePreset}.ics`,
                        "text/calendar;charset=utf-8;"
                      );
                      notify.created(tt("exported"), { description: `schedule-${modePreset}.ics` });
                    }}
                    icon={<CalendarArrowDown className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-1-accent)] hover:opacity-90"
                  >
                    {t("exportIcs")}
                  </ActionButton>
                  <ActionButton
                    onClick={async () => {
                      const fullMap = await ensureCatalogMapLoaded();
                      const uniqueItems = Array.from(
                        new Map(Array.from(fullMap.values()).map((it) => [it.id, it])).values()
                      );
                      const resolved = uniqueItems.map((item) => {
                        const r = resolveCatalogObjectForAge(item, activeAge);
                        return { ...item, summary: r.adaptedGuidance, defaultDurationMin: r.recommendedDurationMin };
                      });
                      downloadTextFile(
                        "\uFEFF" + exportCatalogObjectsToCSV(resolved),
                        `skill-catalog-age-${activeAge}.csv`,
                        "text/csv;charset=utf-8;"
                      );
                    }}
                    icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    {t("exportCatalogAge", { age: activeAge })}
                  </ActionButton>
                </div>
              </div>

              {/* Card 4: Full JSON Backup & Restore */}
              <div className="flex flex-col justify-between gap-3 rounded-[10px] border border-[var(--phase-3-border)] bg-[var(--node-surface)] p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] text-[var(--phase-3-accent)]">
                    <Database className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-foreground">{t("backupCardTitle")}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {t("backupCardDesc")}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ActionButton
                    onClick={() =>
                      downloadTextFile(
                        exportScheduleWorkspaceJSON({
                          schemaVersion: 2,
                          exportedAt: new Date().toISOString(),
                          profile,
                          blocks: blocks.filter((b) => !b.deletedAt),
                          customCatalogObjects: customCatalogItems,
                        }),
                        `schedule-backup-${todayIso}.json`,
                        "application/json;charset=utf-8;"
                      )
                    }
                    icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-3-accent)] hover:opacity-90"
                  >
                    {t("backupJson")}
                  </ActionButton>
                  {canEdit && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent">
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" /> {t("restoreJson")}
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportJSONBackup}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>

            {/* 2-Way Live Google Apps Script Bridge v3 (Authenticated) */}
            {canEdit && (
              <div className="space-y-2.5 rounded-[10px] border border-border bg-[var(--node-surface)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-foreground">{t("sheetsTitle")}</h3>
                    <p className="text-[11px] text-muted-foreground">{t("sheetsSubtitle")}</p>
                  </div>
                  <ActionButton
                    onClick={() => handleCopyAppsScript()}
                    icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-2-accent)] hover:opacity-90"
                  >
                    {t("copyAppsScript")}
                  </ActionButton>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={profile.googleSheetWebhookUrl ?? ""}
                    onChange={(e) =>
                      void updateProfileQuick({ googleSheetWebhookUrl: e.target.value })
                    }
                    placeholder={t("webhookPlaceholder")}
                    className="flex-1 rounded-[8px] border border-border bg-background px-3 py-1.5 text-xs text-foreground"
                  />
                  <ActionButton
                    loading={syncBusy}
                    onClick={() => handleDirectGoogleSheetsSync("push")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent"
                  >
                    {t("pushSheets")}
                  </ActionButton>
                  <ActionButton
                    loading={syncBusy}
                    onClick={() => handleDirectGoogleSheetsSync("pull")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent"
                  >
                    {t("pullSheets")}
                  </ActionButton>
                </div>
              </div>
            )}
          </div>
        )}

        {openPanel === "roadmap" && (
          <div className="space-y-3 rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  {t("roadmapTitle", { count: roadmapSkills.length })}
                </h2>
                <p className="text-xs text-muted-foreground">{t("roadmapSubtitle")}</p>
              </div>
              {canEdit && (
                <ActionButton
                  onClick={() => handleAdaptBlocksToActiveAge()}
                  className="inline-flex items-center gap-1.5 rounded-[7px] bg-[var(--phase-0-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90"
                >
                  {t("adaptToAge", { age: activeAge })}
                </ActionButton>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="min-w-[160px] py-2 pr-3 font-semibold">{t("skillCol")}</th>
                    {AGE_BANDS.map((band) => {
                      const locB = localizeAgeBand(band.key, locale);
                      return (
                        <th
                          key={band.key}
                          className={`min-w-[170px] px-2 py-2 font-semibold ${
                            band.key === activeAgeBand.key
                              ? "rounded-t bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                              : ""
                          }`}
                        >
                          {locB.label} ({band.recommendedSessionMin}m)
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {roadmapSkills.map((sk) => (
                    <tr key={sk.id}>
                      <td className="py-2 pr-3 align-top font-semibold text-foreground">
                        <Link href={`/skill/${sk.parentSkillSlug}`} className="hover:underline">
                          {sk.title}
                        </Link>
                      </td>
                      {AGE_BANDS.map((band) => {
                        const locB = localizeAgeBand(band.key, locale);
                        const txt =
                          sk.ageGuidance?.[band.key] ||
                          `${locB.bloomStage}: ${locB.focusGuidance}`;
                        return (
                          <td
                            key={band.key}
                            className={`px-2 py-2 align-top ${
                              band.key === activeAgeBand.key
                                ? "bg-[var(--phase-0-tint)]/60 font-medium text-foreground"
                                : "text-muted-foreground"
                            }`}
                          >
                            {txt}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {openPanel === "settings" && canEdit && (
          <div className="space-y-4 rounded-[10px] border border-border bg-secondary/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">{t("settingsTitle")}</h2>
                <div className="inline-flex rounded-[7px] border border-border bg-background p-0.5 text-[11px]">
                  <ActionButton
                    lockMs={120}
                    onClick={() => setSchoolEditMode("uniform")}
                    icon={<Layers className="h-3 w-3" aria-hidden="true" />}
                    spinnerClassName="h-3 w-3"
                    className={`inline-flex items-center gap-1 rounded-[5px] px-2.5 py-1 font-semibold transition-colors ${
                      schoolEditMode === "uniform"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t("schoolModeUniform")}
                  </ActionButton>
                  <ActionButton
                    lockMs={120}
                    onClick={() => setSchoolEditMode("individual")}
                    icon={<SlidersHorizontal className="h-3 w-3" aria-hidden="true" />}
                    spinnerClassName="h-3 w-3"
                    className={`inline-flex items-center gap-1 rounded-[5px] px-2.5 py-1 font-semibold transition-colors ${
                      schoolEditMode === "individual"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t("schoolModeIndividual")}
                  </ActionButton>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ActionButton
                  onClick={() => handleRegenerateTemplate()}
                  icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-3-accent)] hover:opacity-90"
                >
                  {t("regenerateTemplate", { mode: presetLabel })}
                </ActionButton>
                <ActionButton
                  onClick={() => handleClearCurrentModeBlocks()}
                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/20"
                >
                  {t("clearModeScheduleBtn")}
                </ActionButton>
              </div>
            </div>

            {schoolEditMode === "uniform" ? (
              <div className="space-y-3 rounded-[9px] border border-[var(--phase-1-border)] bg-[var(--node-surface)] p-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-foreground">
                      {t("uniformStartLabel")}
                    </label>
                    <input
                      type="time"
                      value={uniformStart}
                      onChange={(e) => setUniformStart(e.target.value)}
                      className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-foreground">
                      {t("uniformEndLabel")}
                    </label>
                    <input
                      type="time"
                      value={uniformEnd}
                      onChange={(e) => setUniformEnd(e.target.value)}
                      className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-foreground">
                      {t("uniformFriEndLabel")}
                    </label>
                    <input
                      type="time"
                      value={uniformFriEnd}
                      onChange={(e) => setUniformFriEnd(e.target.value)}
                      className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                    />
                  </div>
                  <ActionButton
                    onClick={() => handleApplyUniformSchoolHours()}
                    icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[7px] bg-[var(--phase-1-accent)] px-3.5 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
                  >
                    {t("applyUniformSchoolBtn")}
                  </ActionButton>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5 text-xs">
                  <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                    {t("uniformDaysLabel")}
                  </span>
                  {profile.schoolWindows.map((win) => (
                    <ActionButton
                      key={win.dayOfWeek}
                      lockMs={160}
                      spinnerClassName="h-3 w-3"
                      onClick={() =>
                        updateSchoolWindow(win.dayOfWeek, { enabled: !win.enabled })
                      }
                      className={`inline-flex items-center gap-1 rounded-[6px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        win.enabled
                          ? "border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {days[win.dayOfWeek]}
                    </ActionButton>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground">
                  {t("individualAutoSyncHint")}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {profile.schoolWindows.map((win) => (
                    <div
                      key={win.dayOfWeek}
                      className="flex items-center gap-1.5 rounded-[8px] border border-border bg-[var(--node-surface)] p-2 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={win.enabled}
                        onChange={(e) =>
                          void updateSchoolWindow(win.dayOfWeek, { enabled: e.target.checked })
                        }
                      />
                      <span className="w-16 truncate font-semibold text-foreground">
                        {days[win.dayOfWeek]}
                      </span>
                      <input
                        type="time"
                        disabled={!win.enabled}
                        value={minutesToHHMM(win.startMin)}
                        onChange={(e) =>
                          void updateSchoolWindow(win.dayOfWeek, {
                            startMin: hhmmToMinutes(e.target.value),
                          })
                        }
                        className="rounded border border-border bg-background px-1 py-0.5 font-mono text-[11px] disabled:opacity-40"
                      />
                      <span className="text-muted-foreground">–</span>
                      <input
                        type="time"
                        disabled={!win.enabled}
                        value={minutesToHHMM(win.endMin)}
                        onChange={(e) =>
                          void updateSchoolWindow(win.dayOfWeek, {
                            endMin: hhmmToMinutes(e.target.value),
                          })
                        }
                        className="rounded border border-border bg-background px-1 py-0.5 font-mono text-[11px] disabled:opacity-40"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 1-Click Uniform Afternoon Nap ("Tidur Siang") Quick Config */}
            <div className="space-y-3 rounded-[9px] border border-[var(--phase-5-border)] bg-[var(--node-surface)] p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Moon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-5-accent)]" aria-hidden="true" />
                  <div>
                    <h3 className="text-xs font-semibold text-foreground">
                      {t("afternoonNapPanelTitle")}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {t("afternoonNapPanelDesc")}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-foreground">
                    {t("afternoonNapStartLabel")}
                  </label>
                  <input
                    type="time"
                    value={napStart}
                    onChange={(e) => setNapStart(e.target.value)}
                    className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-foreground">
                    {t("afternoonNapDurationLabel")}
                  </label>
                  <select
                    value={napDuration}
                    onChange={(e) => setNapDuration(Number(e.target.value))}
                    className="w-full rounded-[7px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                  >
                    <option value={30}>30m</option>
                    <option value={45}>45m</option>
                    <option value={60}>60m</option>
                    <option value={90}>90m</option>
                  </select>
                </div>
                <ActionButton
                  onClick={() => handleApplyUniformAfternoonNap()}
                  icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[7px] bg-[var(--phase-5-accent)] px-3 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
                >
                  {t("applyAfternoonNapBtn")}
                </ActionButton>
                <ActionButton
                  onClick={() => handleClearAfternoonNap()}
                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[7px] border border-border bg-secondary px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  {t("removeAfternoonNapBtn")}
                </ActionButton>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5 text-xs">
                <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                  {t("uniformDaysLabel")}
                </span>
                {days.map((dLabel, idx) => {
                  const active = napDays.includes(idx);
                  return (
                    <button
                      key={dLabel}
                      type="button"
                      onClick={() =>
                        setNapDays((prev) =>
                          prev.includes(idx)
                            ? prev.filter((x) => x !== idx)
                            : [...prev, idx].sort((a, b) => a - b)
                        )
                      }
                      className={`cursor-pointer rounded-[6px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-[var(--phase-5-border)] bg-[var(--phase-5-tint)] text-[var(--phase-5-accent)]"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {dLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        </div>

        {/* Weekly Metrics Strip */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
          <span className="font-semibold text-foreground">
            {t("summary", {
              hours: weeklyMetrics.totalActiveHours,
              skills: weeklyMetrics.uniqueSkillCount,
              modules: weeklyMetrics.totalModulesChecked,
              logs: recentLogs.length,
            })}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {weeklyMetrics.sortedCats.slice(0, 8).map(([catKey, mins]) => {
              const meta = CATEGORY_THEME[catKey];
              const Icon = meta.icon;
              const isSpotlight = spotlightCat === catKey;
              return (
                <button
                  key={catKey}
                  type="button"
                  onMouseEnter={() => setSpotlightCat(catKey)}
                  onMouseLeave={() => setSpotlightCat(null)}
                  onClick={() => setSpotlightCat((cur) => (cur === catKey ? null : catKey))}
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

        {conflictsMap.size > 0 && (
          <div className="flex flex-col justify-between gap-2 rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] p-3 sm:flex-row sm:items-center">
            <p className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--phase-3-accent)]" />
              {t("sabbathConflictText", {
                count: conflictsMap.size,
                sunset: minutesToHHMM(sabbathWindow.fridaySunsetMin),
                prep: minutesToHHMM(sabbathWindow.prepStartMin),
              })}
            </p>
            {canEdit && (
              <ActionButton
                onClick={() => handleAutoFixSabbath()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[7px] bg-[var(--phase-3-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90"
              >
                {t("autoFixSabbath")}
              </ActionButton>
            )}
          </div>
        )}
      </section>

      {/* Today's Path: one next step, one progress bar, two calm actions */}
      {todaysPath.length > 0 && (
        <section
          aria-label={tux("nextUp")}
          className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-3.5 sm:p-4"
          style={nextBlock ? getCategoryCssVars(nextBlock.category) : undefined}
        >
          {nextBlock ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border"
                  style={{
                    color: "var(--card-accent)",
                    backgroundColor: "var(--card-bg)",
                    borderColor: "var(--card-border)",
                  }}
                >
                  {(() => {
                    const NextIcon = (CATEGORY_THEME[nextBlock.category] ?? CATEGORY_THEME.learning_meta).icon;
                    return <NextIcon className="h-5 w-5" aria-hidden="true" />;
                  })()}
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {tux("nextUp")}, {nextBlockStatus.toLowerCase()}
                  </p>
                  <h2 className="truncate text-base font-bold tracking-[-0.01em] text-foreground sm:text-lg">
                    {localizeScheduleBlockTitle(nextBlock.objectTitle, locale, nextBlock.i18nTitles, profile.gradeLabel, activeAge)}
                  </h2>
                  <p className="font-mono text-xs tabular-nums text-muted-foreground">
                    {minutesToHHMM(nextBlock.startMin)}–{minutesToHHMM(nextBlock.endMin)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                <ActionButton
                  lockMs={140}
                  onClick={() => openBlockDrawer(nextBlock, "syllabus")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 active:scale-[0.98]"
                >
                  {tux("startFocus")}
                </ActionButton>
                <ActionButton
                  lockMs={140}
                  onClick={() => openBlockDrawer(nextBlock, "quiz")}
                  icon={<Zap className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent active:scale-[0.98]"
                >
                  {tux("quickQuiz")}
                </ActionButton>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-foreground">{tux("todayAllDone")}</h2>
                <p className="mt-0.5 max-w-[60ch] text-xs text-muted-foreground">{tux("todayAllDoneDesc")}</p>
              </div>
              <ActionButton
                lockMs={140}
                onClick={() => openBlockDrawer(todaysPath[todaysPath.length - 1], "quiz")}
                icon={<Zap className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                {tux("quickQuiz")}
              </ActionButton>
            </div>
          )}

          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{tux("todayProgress", { done: todaysDoneCount, total: todaysPath.length })}</span>
              <span className="font-mono tabular-nums">{todaysPct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="today-path-fill h-full origin-left rounded-full"
                style={{
                  transform: `scaleX(${todaysPct / 100})`,
                  backgroundColor: nextBlock ? "var(--card-accent)" : "var(--phase-2-accent)",
                }}
              />
            </div>
          </div>
        </section>
      )}

      {/* Sticky Mobile & Tablet Day Selector Strip */}
      <div className="sticky top-16 z-30 -mx-4 flex gap-1.5 overflow-x-auto border-y border-border/70 bg-background/95 px-4 py-2 backdrop-blur-md md:-mx-6 md:px-6 lg:hidden">
        {days.map((d, idx) => {
          const count = visibleBlocks.filter((b) => b.dayOfWeek === idx).length;
          return (
            <ActionButton
              key={d}
              lockMs={100}
              spinnerClassName="h-3 w-3"
              onClick={() => setMobileDay(idx)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-semibold transition-colors active:scale-95 ${
                mobileDay === idx
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-[var(--node-surface)] text-foreground"
              }`}
            >
              <span>{d}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                  mobileDay === idx ? "bg-primary-foreground/20 text-primary-foreground" : "bg-secondary text-muted-foreground"
                }`}
              >
                {count}
              </span>
            </ActionButton>
          );
        })}
      </div>

      {/* Empty week: the Hairline planner rack (holds nothing yet) above one clear first step */}
      {canEdit && visibleBlocks.length === 0 && (
        <section className="grid grid-cols-1 items-center gap-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4 sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)] sm:p-5">
          <HairlineFigureHost
            src="/hairline/week.js"
            label={tux("figureLabel")}
            className="mx-auto w-full max-w-[240px]"
          />
          <div className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-foreground">{tux("emptyWeekTitle")}</h2>
            <p className="mt-1 max-w-[56ch] text-xs leading-relaxed text-muted-foreground">{tux("emptyWeekDesc")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton
              onClick={() => openBlockDrawer(null, "edit", 0)}
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              {t("addActivityBtn")}
            </ActionButton>
            <ActionButton
              onClick={() => handleRegenerateTemplate()}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-[var(--node-surface)] px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
            >
              {t("regenerateTemplate", { mode: presetLabel })}
            </ActionButton>
          </div>
          </div>
        </section>
      )}

      {/* 7-Day Architectural Schedule Board */}
      <section ref={boardRef} className="grid grid-cols-1 gap-3 lg:grid-cols-7">
        {days.map((dayName, dayIdx) => {
          const dayItems = visibleBlocks
            .filter((b) => b.dayOfWeek === dayIdx)
            .sort((a, b) => a.startMin - b.startMin);
          const isSabbathDay = profile.sabbathEnabled && dayIdx === profile.sabbathEndDow;

          const isDragTarget = dragOverDay === dayIdx;

          return (
            <div
              key={dayName}
              data-day-col
              onDragOver={(e) => {
                if (canEdit) {
                  e.preventDefault();
                  if (dragOverDay !== dayIdx) setDragOverDay(dayIdx);
                }
              }}
              onDragLeave={() => {
                if (dragOverDay === dayIdx) setDragOverDay(null);
              }}
              onDrop={() => {
                setDragOverDay(null);
                if (!canEdit || !dragBlockId) return;
                const found = blocks.find((x) => x.id === dragBlockId);
                if (found && found.dayOfWeek !== dayIdx) {
                  const moved: ScheduleBlock = {
                    ...found,
                    dayOfWeek: dayIdx,
                    version: found.version + 1,
                    updatedAt: new Date().toISOString(),
                  };
                  const clashes = blocks.filter(
                    (other) =>
                      !other.deletedAt &&
                      other.modePreset === modePreset &&
                      other.id !== found.id &&
                      other.dayOfWeek === dayIdx &&
                      other.startMin < moved.endMin &&
                      other.endMin > moved.startMin
                  );
                  void handleSaveBlock(moved, { silent: true });
                  const movedTitle = localizeScheduleBlockTitle(
                    moved.objectTitle,
                    locale,
                    moved.i18nTitles,
                    profile.gradeLabel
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
                          profile.gradeLabel
                        ),
                      }),
                    });
                  } else {
                    notify.updated(tt("blockMoved", { day: dayName }), {
                      ...movedOpts,
                      description: movedTitle,
                    });
                  }
                }
                setDragBlockId(null);
              }}
              className={`schedule-day-cell group/col ${
                mobileDay === dayIdx ? "flex" : "hidden lg:flex"
              } min-h-[340px] flex-col space-y-2.5 rounded-[12px] border p-3 ${
                isDragTarget
                  ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] ring-2 ring-[var(--phase-0-accent)]/40"
                  : isSabbathDay
                    ? "border-[var(--cat-sabbath-border)] bg-[var(--cat-sabbath-bg)]/50"
                    : "border-[var(--node-border)] bg-[var(--node-surface)]/80"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 border-b border-border/80 pb-2 transition-colors group-hover/col:border-[var(--phase-0-border)]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2 className="truncate text-sm font-bold text-foreground transition-colors group-hover/col:text-[var(--phase-0-accent)]">
                    {dayName}
                  </h2>
                  <span className="rounded-[4px] bg-secondary px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
                    {dayItems.length}
                  </span>
                </div>
                {dayIdx === profile.sabbathStartDow && profile.sabbathEnabled && (
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[var(--cat-finance_biz-border)] bg-[var(--cat-finance_biz-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cat-finance_biz-accent)]">
                    <Sunrise className="h-2.5 w-2.5" aria-hidden="true" />
                    {minutesToHHMM(sabbathWindow.fridaySunsetMin)}
                  </span>
                )}
                {isSabbathDay && (
                  <span
                    title={`${t("sabbathTag")} · ${minutesToHHMM(sabbathWindow.saturdaySunsetMin)}`}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[var(--cat-sabbath-border)] bg-[var(--cat-sabbath-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cat-sabbath-accent)]"
                  >
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    {minutesToHHMM(sabbathWindow.saturdaySunsetMin)}
                  </span>
                )}
              </div>

              <div className="flex-1 space-y-2">
                {dayItems.map((b) => {
                  const meta = CATEGORY_THEME[b.category] ?? CATEGORY_THEME.learning_meta;
                  const CatIcon = meta.icon;
                  const conflict = conflictsMap.get(b.id);
                  const doneToday = b.completedDates?.includes(todayIso);
                  const dimmedBySpotlight = Boolean(spotlightCat && spotlightCat !== b.category);
                  const displayTitle = localizeScheduleBlockTitle(
                    b.objectTitle,
                    locale,
                    b.i18nTitles,
                    profile.gradeLabel,
                    activeAge
                  );
                  const syl = syllabusMap[b.id];
                  const totalMods =
                    estimateDefaultModuleCount(b.category, Boolean(b.skillSlug)) +
                    (syl?.customModules?.length ?? 0);
                  const doneMods = syl?.checkedModuleIds?.length ?? 0;
                  const modPct = totalMods > 0 ? Math.round((doneMods / totalMods) * 100) : 0;

                  return (
                    <div
                      key={b.id}
                      draggable={canEdit}
                      style={getCategoryCssVars(b.category)}
                      onDragStart={() => {
                        if (canEdit) setDragBlockId(b.id);
                      }}
                      onDragEnd={() => {
                        setDragBlockId(null);
                        setDragOverDay(null);
                      }}
                      onClick={() => openBlockDrawer(b, "syllabus")}
                      className={`schedule-block-card group relative flex cursor-pointer overflow-hidden rounded-[10px] border ${
                        conflict
                          ? "ring-2 ring-[var(--phase-3-accent)]"
                          : ""
                      } ${doneToday ? "opacity-65" : ""} ${dimmedBySpotlight ? "opacity-35" : ""}`}
                    >
                      <div
                        aria-hidden="true"
                        className="w-[4.5px] shrink-0"
                        style={{ backgroundColor: meta.accentVar }}
                      />

                      <div className="min-w-0 flex-1 space-y-1.5 p-2.5">
                        {/* Single-Line Zero-Wrap Time Pill + Done Toggle */}
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            title={canEdit ? t("editTimeTitle") : t("guestReadOnlyBadge")}
                            onClick={(e) => {
                              e.stopPropagation();
                              openBlockDrawer(b, canEdit ? "edit" : "syllabus");
                            }}
                            className="cursor-pointer whitespace-nowrap rounded-[5px] bg-background/75 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tracking-tight text-foreground tabular-nums transition-colors hover:bg-background"
                          >
                            {minutesToHHMM(b.startMin)}–{minutesToHHMM(b.endMin)}
                          </button>

                          <div className="flex items-center gap-1">
                            {b.category !== "rest" && (
                              <button
                                type="button"
                                title={locale === "id" ? "Main Kuis & Arena Skill Ini" : "Play Quiz & Arena"}
                                aria-label={`Quiz: ${displayTitle}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openBlockDrawer(b, "quiz");
                                }}
                                className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)] transition-transform hover:scale-105 active:scale-95"
                              >
                                <Zap className="h-2.5 w-2.5" aria-hidden="true" />
                              </button>
                            )}
                            {canEdit ? (
                              <ActionButton
                                title={t("markDone")}
                                aria-label={`${t("markDone")}: ${displayTitle}`}
                                spinnerClassName="h-3 w-3"
                                lockMs={200}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const card = (e.currentTarget as HTMLElement).closest("[draggable]") as HTMLElement | null;
                                  return handleToggleDoneToday(b, card);
                                }}
                                icon={<Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />}
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                                  doneToday
                                    ? "border-[var(--phase-2-accent)] bg-[var(--phase-2-accent)] text-[var(--phase-on-accent)]"
                                    : "border-border/80 bg-background/85 text-muted-foreground hover:border-foreground hover:text-foreground"
                                }`}
                              />
                            ) : (
                              <span
                                title={t("guestReadOnlyBadge")}
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-border/70 bg-background/75 text-muted-foreground"
                              >
                                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Bold Domain Badge + Title */}
                        <div className="space-y-1">
                          <span
                            className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold leading-none"
                            style={{
                              backgroundColor: meta.accentVar,
                              color: "var(--phase-on-accent)",
                            }}
                          >
                            <CatIcon className="h-2.5 w-2.5" aria-hidden="true" />
                            <span className="truncate">{t(`cat_${b.category}`)}</span>
                          </span>
                          <p
                            className={`text-xs font-bold leading-snug text-foreground ${
                              doneToday ? "line-through" : ""
                            }`}
                          >
                            {displayTitle}
                          </p>
                        </div>

                        {b.category !== "rest" && (
                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <ListChecks className="h-2.5 w-2.5" />
                                {doneMods}/{totalMods} {t("modulesUnit")}
                              </span>
                              <span className="font-mono">{modPct}%</span>
                            </div>
                            <div className="h-1 w-full overflow-hidden rounded-full bg-border">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${modPct}%`,
                                  backgroundColor: meta.accentVar,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {conflict && (
                          <p className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--phase-3-accent)]">
                            <AlertTriangle className="h-3 w-3 shrink-0" /> {t("nearSabbath")}
                          </p>
                        )}

                        {/* Clean Zero-Wrap 1-Click Time Shift & Edit Action Row (Authenticated only) */}
                        {canEdit && (
                          <div className="flex items-center justify-between gap-1 border-t border-border/60 pt-1.5 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                            <div className="flex items-center gap-1">
                              <ActionButton
                                title={t("shiftEarlier")}
                                spinnerClassName="h-2.5 w-2.5"
                                lockMs={200}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  return handleNudgeBlockTime(b, -15);
                                }}
                                className="inline-flex items-center gap-0.5 rounded-[4px] border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-secondary-foreground transition-colors hover:bg-accent"
                              >
                                -15m
                              </ActionButton>
                              <ActionButton
                                title={t("shiftLater")}
                                spinnerClassName="h-2.5 w-2.5"
                                lockMs={200}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  return handleNudgeBlockTime(b, 15);
                                }}
                                className="inline-flex items-center gap-0.5 rounded-[4px] border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-secondary-foreground transition-colors hover:bg-accent"
                              >
                                +15m
                              </ActionButton>
                            </div>
                            <ActionButton
                              title={t("editActivity")}
                              aria-label={`${t("editActivity")}: ${displayTitle}`}
                              lockMs={140}
                              spinnerClassName="h-2.5 w-2.5"
                              onClick={(e) => {
                                e.stopPropagation();
                                openBlockDrawer(b, "edit");
                              }}
                              icon={<Pencil className="h-2.5 w-2.5" aria-hidden="true" />}
                              className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {canEdit ? (
                <ActionButton
                  lockMs={140}
                  onClick={() => openBlockDrawer(null, "edit", dayIdx)}
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-[8px] border border-dashed border-border py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
                >
                  {dayName}
                </ActionButton>
              ) : (
                <ActionButton
                  lockMs={140}
                  onClick={() => triggerLoginModal()}
                  icon={<Lock className="h-3 w-3" aria-hidden="true" />}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-[8px] border border-dashed border-border/70 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-[var(--phase-0-accent)] hover:text-[var(--phase-0-accent)]"
                >
                  {t("guestLoginShort")}
                </ActionButton>
              )}
            </div>
          );
        })}
      </section>

      {canEdit && profileModalOpen && (
        <ProfileManagerModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          profiles={profiles}
          activeProfile={profile}
          authEmail={user?.email ?? null}
          onSwitchProfile={(id) => void switchProfile(id)}
          onSaveProfile={handleSaveProfileModal}
          onDeleteProfile={handleDeleteProfile}
        />
      )}

      {drawerOpen && (
        <ActivityMentorDrawer
          open={drawerOpen}
          readOnly={!canEdit}
          initialTab={drawerTab}
          initialDay={drawerInitialDay}
          block={activeBlock}
          profile={profile}
          activeAge={activeAge}
          modePreset={modePreset}
          blocks={blocks}
          syllabusMap={syllabusMap}
          userId={user?.id}
          onClose={() => setDrawerOpen(false)}
          onSaveBlock={handleSaveBlock}
          onSaveBlocksBatch={handleSaveBlocksBatch}
          onDeleteBlock={handleDeleteBlock}
          onSaveSyllabus={handleSaveSyllabus}
          onApplyAiMutations={handleApplyAiMutations}
          onCustomCatalogCreated={(item) => {
            setCustomCatalogItems((prev) => [...prev, item]);
            setCatalogCount((c) => c + 1);
            notify.created(tt("catalogCreated"), { description: item.title, category: item.category });
          }}
        />
      )}
    </div>
  );
}
