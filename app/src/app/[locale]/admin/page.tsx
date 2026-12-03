"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import {
  ShieldCheck,
  Users,
  CalendarDays,
  Database,
  RefreshCw,
  Plus,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Layers,
  Loader2,
  Lock,
  Sparkles,
  Languages,
  Search,
  Trash2,
  Zap,
  RotateCcw,
  AlertTriangle,
  Cpu,
  Globe,
  ShieldAlert,
  Palette,
  Brain,
  QrCode,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { ActionButton } from "@/components/ui/action-button";
import { notify, type ToastKind } from "@/components/ui/toast";
import { ROLE_DEFINITIONS, SAAS_TIERS, formatIdr, type RbacRole } from "@/lib/rbac";

const AiModelsControlPanel = dynamic(
  () => import("@/components/admin/AiModelsControlPanel").then((m) => m.AiModelsControlPanel),
  { ssr: false }
);
const SecurityControlPanel = dynamic(
  () => import("@/components/admin/SecurityControlPanel").then((m) => m.SecurityControlPanel),
  { ssr: false }
);
const SeoGeoControlPanel = dynamic(
  () => import("@/components/admin/SeoGeoControlPanel").then((m) => m.SeoGeoControlPanel),
  { ssr: false }
);
const BrandControlPanel = dynamic(
  () => import("@/components/admin/BrandControlPanel").then((m) => m.BrandControlPanel),
  { ssr: false }
);
const QuizBankControlPanel = dynamic(
  () => import("@/components/admin/QuizBankControlPanel").then((m) => m.QuizBankControlPanel),
  { ssr: false }
);
const PaymentsControlPanel = dynamic(
  () => import("@/components/admin/PaymentsControlPanel").then((m) => m.PaymentsControlPanel),
  { ssr: false }
);
import { animateCountUp, animateSurfaceEntrance, useStaggerEntrance } from "@/lib/motion";
import { ultimateGlobalCatalogSeed } from "@/lib/ultimate-global-catalog-seed";
import { autoTranslateTier1, registerBilingualTitle } from "@/lib/bilingual-translate";
import { clearLocalScheduleWorkspace } from "@/lib/offline-db";
import type { ScheduleCategory } from "@/types/schedule";

interface AdminUserRow {
  id: string;
  username: string | null;
  email: string | null;
  plan: string;
  rbac_role?: RbacRole | null;
  created_at: string;
  last_active_at: string;
}

interface AdminLearnerRow {
  id: string;
  user_id: string;
  display_name: string;
  birth_date: string;
  grade_label: string | null;
  city_name: string;
  sabbath_enabled: boolean;
  target_sleep_hours: number;
  updated_at: string;
}

interface AdminCatalogRow {
  id: string;
  catalog_key: string;
  slug: string;
  title: string;
  summary: string;
  category: ScheduleCategory;
  phase: number;
  object_kind: string;
  min_age: number;
  max_age: number;
  default_duration_min: number;
  sabbath_allowed: boolean;
  tags: string[];
  search_keywords: string;
  updated_at: string;
}

interface SeedTelemetryResult {
  mode: "ultimate" | "core_skill_tree" | "all";
  upserted: number;
  totalCatalogInDb: number;
  breakdownByCategory: Record<string, number>;
  durationMs: number;
}

interface AdminOverviewResponse {
  adminEmail: string;
  stats: {
    accounts: number;
    learnerProfiles: number;
    activeScheduleBlocks: number;
    catalogObjects: number;
    syllabusProgressRows: number;
  };
  health: {
    supabaseConnected: boolean;
    serviceRoleConfigured: boolean;
    llmConfigured: boolean;
    readyAiProviders?: number;
    activePrimaryProvider?: string;
    activePrimaryModel?: string;
    appUrl: string;
    syncSecretConfigured: boolean;
  };
  users: {
    items: AdminUserRow[];
    hasMore: boolean;
    nextCursor: string | null;
  };
  learners: {
    items: AdminLearnerRow[];
    hasMore: boolean;
    nextCursor: string | null;
  };
  catalog: {
    items: AdminCatalogRow[];
    hasMore: boolean;
    nextCursor: string | null;
  };
}

const CATEGORIES: ScheduleCategory[] = [
  "sports",
  "music",
  "math",
  "ai_tech",
  "communication",
  "finance_biz",
  "learning_meta",
  "wellness",
  "sabbath",
  "school",
  "play",
  "rest",
];

const CORE_SKILL_TREE_COUNT = 776;

function AnimatedKpiNumber({ value }: { value: number }) {
  const numRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    animateCountUp(numRef.current, value, 520);
  }, [value]);
  return (
    <p ref={numRef} className="mt-1 font-mono text-2xl font-bold text-foreground tabular-nums">
      {value}
    </p>
  );
}

export default function AdminConsolePage() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const locale = useLocale();
  const isId = locale === "id";
  const t = useTranslations("admin");
  const tSched = useTranslations("schedule");
  const tAuth = useTranslations("auth");

  const rootRef = useRef<HTMLDivElement>(null);
  const tabSurfaceRef = useRef<HTMLDivElement>(null);
  const seedResultRef = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<
    | "ai"
    | "branding"
    | "quiz"
    | "payments"
    | "security"
    | "seo"
    | "catalog"
    | "users"
    | "learners"
    | "reset"
  >("ai");

  // Schedule Reset & Wipe Studio state
  const [resetMode, setResetMode] = useState<"blocks_only" | "full_reset">("full_reset");
  const [resetTargetUserId, setResetTargetUserId] = useState<string>("all");
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetReport, setResetReport] = useState<{
    mode: string;
    deleted: {
      blocks: number;
      activityLogs: number;
      syllabusProgress: number;
      aiSessions: number;
      outboxReceipts: number;
      learnerProfiles: number;
    };
  } | null>(null);
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersNextCursor, setUsersNextCursor] = useState<string | null>(null);
  const [usersHasMore, setUsersHasMore] = useState(false);

  const [learners, setLearners] = useState<AdminLearnerRow[]>([]);
  const [learnersNextCursor, setLearnersNextCursor] = useState<string | null>(null);
  const [learnersHasMore, setLearnersHasMore] = useState(false);

  // Live Global ULID Catalog Explorer (O(1) Keyset Cursor)
  const [catalogItems, setCatalogItems] = useState<AdminCatalogRow[]>([]);
  const [catalogNextCursor, setCatalogNextCursor] = useState<string | null>(null);
  const [catalogHasMore, setCatalogHasMore] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState<string>("");
  const catalogSearchRef = useRef("");
  const catalogCategoryRef = useRef("");
  const [deletingCatalogId, setDeletingCatalogId] = useState<string | null>(null);

  // Ultimate Seeder Studio state
  const [selectedSeedCats, setSelectedSeedCats] = useState<ScheduleCategory[]>([]);
  const [seedingMode, setSeedingMode] = useState<"ultimate" | "all" | null>(null);
  const [seedResult, setSeedResult] = useState<SeedTelemetryResult | null>(null);

  const [busy, setBusy] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [creatingCat, setCreatingCat] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [errorMsg, setErrorMsgState] = useState("");
  const setErrorMsg = useCallback((msg: string) => {
    setErrorMsgState(msg);
    if (msg) notify.error(msg, { id: "admin-error" });
  }, []);
  // Admin successes are Ledger Toasts; kind tells the slip which glyph and rail to use
  const setNotice = useCallback((msg: string, kind: ToastKind = "updated") => {
    if (msg) notify.show({ kind, title: msg });
  }, []);

  // Create global ULID catalog item form (Full Tier-1 Bilingual ID <-> EN)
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

  // Compute exact Ultimate Seed breakdown per category (106 items across 12 domains)
  const ultimateCountsByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of ultimateGlobalCatalogSeed) {
      map[item.category] = (map[item.category] ?? 0) + 1;
    }
    return map;
  }, []);

  const selectedUltimateCount = useMemo(() => {
    if (selectedSeedCats.length === 0) return ultimateGlobalCatalogSeed.length;
    const set = new Set(selectedSeedCats);
    return ultimateGlobalCatalogSeed.filter((item) => set.has(item.category)).length;
  }, [selectedSeedCats]);

  useStaggerEntrance(rootRef, "[data-admin-kpi]", [Boolean(data)], {
    staggerMs: 55,
    duration: 460,
  });

  useEffect(() => {
    animateSurfaceEntrance(tabSurfaceRef.current);
  }, [tab]);

  useEffect(() => {
    if (seedResult) {
      animateSurfaceEntrance(seedResultRef.current);
    }
  }, [seedResult]);

  const loadOverview = useCallback(
    async (opts?: {
      userCursor?: string | null;
      learnerCursor?: string | null;
      catalogCursor?: string | null;
      catalogSearch?: string;
      catalogCategory?: string;
      append?: boolean;
    }) => {
      setBusy(true);
      setErrorMsg("");
      try {
        const qs = new URLSearchParams({ limit: "25" });
        if (opts?.userCursor) qs.set("userCursor", opts.userCursor);
        if (opts?.learnerCursor) qs.set("learnerCursor", opts.learnerCursor);
        if (opts?.catalogCursor) qs.set("catalogCursor", opts.catalogCursor);

        const activeSearch =
          opts?.catalogSearch !== undefined ? opts.catalogSearch : catalogSearchRef.current;
        const activeCat =
          opts?.catalogCategory !== undefined ? opts.catalogCategory : catalogCategoryRef.current;
        if (activeSearch.trim()) qs.set("catalogSearch", activeSearch.trim());
        if (activeCat) qs.set("catalogCategory", activeCat);

        const res = await fetch(`/api/admin/overview?${qs.toString()}`);
        const json = (await res.json()) as AdminOverviewResponse & { error?: string };
        if (!res.ok) {
          setErrorMsg(json.error || `HTTP ${res.status}`);
          return;
        }
        setData(json);

        if (opts?.append && opts.userCursor) {
          setUsers((prev) => [...prev, ...json.users.items]);
        } else if (!opts?.learnerCursor && !opts?.catalogCursor) {
          setUsers(json.users.items);
        }
        setUsersNextCursor(json.users.nextCursor);
        setUsersHasMore(json.users.hasMore);

        if (opts?.append && opts.learnerCursor) {
          setLearners((prev) => [...prev, ...json.learners.items]);
        } else if (!opts?.userCursor && !opts?.catalogCursor) {
          setLearners(json.learners.items);
        }
        setLearnersNextCursor(json.learners.nextCursor);
        setLearnersHasMore(json.learners.hasMore);

        if (opts?.append && opts.catalogCursor) {
          setCatalogItems((prev) => [...prev, ...json.catalog.items]);
        } else if (!opts?.userCursor && !opts?.learnerCursor) {
          setCatalogItems(json.catalog.items);
        }
        setCatalogNextCursor(json.catalog.nextCursor);
        setCatalogHasMore(json.catalog.hasMore);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "Failed to load admin console");
      } finally {
        setBusy(false);
      }
    },
    [setErrorMsg]
  );

  useEffect(() => {
    if (!authLoading && user && isAdmin) {
      void loadOverview();
    }
  }, [authLoading, user, isAdmin, loadOverview]);

  const handleUserAccessChange = async (
    userId: string,
    patch: { plan?: string; rbacRole?: RbacRole }
  ) => {
    if (updatingUserId === userId) return;
    setUpdatingUserId(userId);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/overview", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...patch }),
      });
      if (res.ok) {
        const json = (await res.json()) as { plan?: string; rbacRole?: RbacRole };
        setUsers((prev) =>
          prev.map((u) =>
            u.id === userId
              ? {
                  ...u,
                  plan: json.plan ?? patch.plan ?? u.plan,
                  rbac_role: json.rbacRole ?? patch.rbacRole ?? u.rbac_role,
                }
              : u
          )
        );
        setNotice(t("planUpdated"));
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(err.error || "Failed updating user access");
      }
    } finally {
      setUpdatingUserId(null);
    }
  };

  const toggleSeedCategory = (cat: ScheduleCategory) => {
    setSelectedSeedCats((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleRunUltimateSeed = async (mode: "ultimate" | "all") => {
    if (seedingMode) return;
    setSeedingMode(mode);
    setErrorMsg("");
    setNotice("");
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
        setErrorMsg(json.error || `Seed HTTP ${res.status}`);
        return;
      }
      setSeedResult(json);
      setNotice(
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
      await loadOverview({ catalogSearch: "", catalogCategory: "" });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed executing Ultimate Seeder");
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
    setErrorMsg("");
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
        setErrorMsg(json.error || "Failed creating catalog object");
        return;
      }
      registerBilingualTitle(finalId, finalEn);
      setCatTitleId("");
      setCatTitleEn("");
      setCatSummary("");
      setCatTags("");
      setNotice(`${t("catalogCreated")}: ${finalId} / ${finalEn} (${json.item?.id.slice(0, 10)}…)`, "created");
      await loadOverview();
    } finally {
      setCreatingCat(false);
    }
  };

  const handleDeleteCatalog = async (catalogId: string) => {
    if (deletingCatalogId === catalogId) return;
    setDeletingCatalogId(catalogId);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/admin/overview?catalogId=${encodeURIComponent(catalogId)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || "Failed deleting catalog object");
        return;
      }
      setCatalogItems((prev) => prev.filter((item) => item.id !== catalogId));
      setData((prev) =>
        prev
          ? {
              ...prev,
              stats: {
                ...prev.stats,
                catalogObjects: Math.max(0, prev.stats.catalogObjects - 1),
              },
            }
          : prev
      );
      setNotice(`${t("catalogDeleted")} (${catalogId.slice(0, 10)}…)`, "deleted");
    } finally {
      setDeletingCatalogId(null);
    }
  };

  const handleExecuteScheduleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetting || resetConfirmText.trim().toUpperCase() !== "RESET") return;
    setResetting(true);
    setErrorMsg("");
    setNotice("");
    setResetReport(null);
    try {
      const res = await fetch("/api/admin/reset-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: resetMode,
          userId: resetTargetUserId,
          confirmText: resetConfirmText.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        mode?: string;
        deleted?: {
          blocks: number;
          activityLogs: number;
          syllabusProgress: number;
          aiSessions: number;
          outboxReceipts: number;
          learnerProfiles: number;
        };
        error?: string;
      };
      if (!res.ok || !json.deleted) {
        setErrorMsg(json.error || `Reset HTTP ${res.status}`);
        return;
      }

      // Immediately purge local IndexedDB schedule cache so returning to "/" starts 100% fresh
      await clearLocalScheduleWorkspace();
      setResetConfirmText("");
      setResetReport({ mode: json.mode || resetMode, deleted: json.deleted });
      setNotice(
        t("resetSuccessMsg", {
          blocks: json.deleted.blocks,
          profiles: json.deleted.learnerProfiles,
        }),
        "deleted"
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed resetting schedule data");
    } finally {
      setResetting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 py-16 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading...</span>
      </div>
    );
  }

  if (!user || !isAdmin) {
    const isIdGate = locale === "id";
    return (
      <div className="mx-auto max-w-md px-4 py-14">
        <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] text-[var(--phase-3-accent)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-foreground">
                {isIdGate ? "Halaman khusus admin" : "Admins only"}
              </h1>
              <p className="text-xs text-muted-foreground">
                {!user
                  ? isIdGate
                    ? "Masuk dengan akun admin untuk membuka panel ini."
                    : "Sign in with an admin account to open this panel."
                  : isIdGate
                    ? `Akun ${user.email ?? ""} tidak punya akses admin. Hubungi pemilik sistem bila ini keliru.`
                    : `${user.email ?? "This account"} has no admin access. Contact the owner if this is a mistake.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {!user && (
              <ActionButton
                onClick={() => triggerLoginModal()}
                icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-semibold text-[var(--phase-on-accent)] hover:opacity-90"
              >
                {tAuth("login")}
              </ActionButton>
            )}
            <Link
              href="/"
              className="rounded-[8px] border border-border bg-secondary px-4 py-2 text-xs font-semibold text-foreground hover:bg-accent"
            >
              {t("backToSchedule")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const supabaseEditorUrl = (() => {
    const match = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").match(
      /^https:\/\/([a-z0-9-]+)\.supabase\.co/i
    );
    return match
      ? `https://supabase.com/dashboard/project/${match[1]}/editor`
      : "https://supabase.com/dashboard";
  })();

  const masterTotalCount = CORE_SKILL_TREE_COUNT + ultimateGlobalCatalogSeed.length;

  return (
    <div ref={rootRef} className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-6">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground">
              {t("title")}
            </h1>
            <p className="text-xs text-muted-foreground">
              {t("subtitle", { email: user.email || "" })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={supabaseEditorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            Supabase DB <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          <ActionButton
            loading={busy}
            onClick={() => loadOverview()}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t("refresh")}
          </ActionButton>
        </div>
      </section>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {errorMsg}
        </div>
      )}

      {/* Telemetry KPI Grid with Anime.js Stagger + Count-Up */}
      {data && (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { label: t("statAccounts"), value: data.stats.accounts, accent: "var(--phase-0-accent)", icon: Users },
              { label: t("statLearners"), value: data.stats.learnerProfiles, accent: "var(--phase-1-accent)", icon: ShieldCheck },
              { label: t("statBlocks"), value: data.stats.activeScheduleBlocks, accent: "var(--phase-2-accent)", icon: CalendarDays },
              { label: t("statCatalog"), value: data.stats.catalogObjects, accent: "var(--phase-3-accent)", icon: Database },
              { label: t("statSyllabus"), value: data.stats.syllabusProgressRows, accent: "var(--phase-5-accent)", icon: Layers },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div
                  key={k.label}
                  data-admin-kpi
                  className="flex overflow-hidden rounded-[10px] border border-[var(--node-border)] bg-[var(--node-surface)]"
                >
                  <div className="w-[3px] shrink-0" style={{ backgroundColor: k.accent }} />
                  <div className="flex-1 p-3.5">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="text-[11px] font-medium">{k.label}</span>
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <AnimatedKpiNumber value={k.value} />
                  </div>
                </div>
              );
            })}
          </section>

          {/* System Health Pills */}
          <section className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--node-border)] bg-[var(--node-surface)] px-4 py-3 text-xs">
            <span className="font-semibold text-foreground">{t("systemHealth")}:</span>
            <span className="rounded-[5px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2 py-0.5 font-mono text-[11px] text-[var(--phase-2-accent)]">
              PostgreSQL 17 · ULID + O(1) Cursor
            </span>
            <button
              type="button"
              onClick={() => setTab("ai")}
              className="cursor-pointer rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-85"
            >
              AI:{" "}
              {data.health.llmConfigured
                ? `${data.health.activePrimaryProvider || "multi"} · ${data.health.activePrimaryModel || "live"} (${data.health.readyAiProviders ?? 1} ready)`
                : "Offline Mentor Fallback (Setup in AI Tab)"}
            </button>
            <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] text-foreground">
              Webhook Sync: {data.health.syncSecretConfigured ? "Ready" : "Unset"}
            </span>
          </section>
        </>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            "ai",
            "branding",
            "quiz",
            "payments",
            "users",
            "security",
            "seo",
            "catalog",
            "learners",
            "reset",
          ] as const
        ).map((k) => (
          <ActionButton
            key={k}
            lockMs={140}
            onClick={() => setTab(k)}
            icon={
              k === "ai" ? (
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              ) : k === "branding" ? (
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              ) : k === "quiz" ? (
                <Brain className="h-3.5 w-3.5" aria-hidden="true" />
              ) : k === "payments" ? (
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              ) : k === "security" ? (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              ) : k === "seo" ? (
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              ) : k === "reset" ? (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : undefined
            }
            className={`inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-semibold transition-colors ${
              tab === k
                ? k === "reset"
                  ? "border-destructive bg-destructive text-destructive-foreground"
                  : "border-primary bg-primary text-primary-foreground"
                : k === "reset"
                  ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20"
                  : k === "ai" || k === "branding" || k === "quiz"
                    ? "border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)] hover:opacity-90"
                    : k === "security" || k === "payments"
                      ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)] hover:opacity-90"
                      : k === "seo"
                        ? "border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)] hover:opacity-90"
                        : "border-border bg-[var(--node-surface)] text-foreground hover:bg-accent"
            }`}
          >
            {k === "ai"
              ? t("tabAiModels")
              : k === "branding"
                ? isId
                  ? "Brand & Logo"
                  : "Brand & Logo"
                : k === "quiz"
                  ? isId
                    ? "Bank Soal AI"
                    : "AI Quiz Bank"
                  : k === "payments"
                    ? isId
                      ? "SaaS & QRIS Neriah Pro"
                      : "SaaS & QRIS"
                    : k === "security"
                      ? t("tabSecurity")
                      : k === "seo"
                        ? t("tabSeoGeo")
                        : k === "users"
                          ? isId
                            ? "Akun & RBAC"
                            : "Users & RBAC"
                          : k === "learners"
                            ? t("tabLearners")
                            : k === "reset"
                              ? t("tabReset")
                              : t("tabCatalog")}
          </ActionButton>
        ))}
      </div>

      <div ref={tabSurfaceRef}>
        {/* TAB 0: AI Models & Automatic Fallback Control Center */}
        {tab === "ai" && (
          <AiModelsControlPanel onConfigUpdated={() => void loadOverview()} />
        )}

        {/* TAB 0A: Brand Identity Studio (Editable Logo & Site Title) */}
        {tab === "branding" && <BrandControlPanel locale={locale} />}

        {/* TAB 0B: AI Skill Tree Question Bank Studio (TK -> Kerja, Lv 1-10) */}
        {tab === "quiz" && <QuizBankControlPanel locale={locale} />}

        {/* TAB 0C: SaaS & Neriah Pro Midtrans QRIS Payment Ledger */}
        {tab === "payments" && <PaymentsControlPanel locale={locale} />}

        {/* TAB 0D: Malware & AI-Malware Security Shield Control Panel */}
        {tab === "security" && <SecurityControlPanel />}

        {/* TAB 0E: SEO & GEO (Generative Engine Optimization) Studio */}
        {tab === "seo" && <SeoGeoControlPanel />}

        {/* TAB 1: Multi-User Accounts & Enterprise RBAC Matrix (O(1) Keyset Cursor) */}
        {tab === "users" && (
          <div className="space-y-5">
            {/* RBAC & SaaS Tier Policy Summary */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-2.5 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {isId ? "Matriks Role RBAC Sistem" : "System RBAC Roles"}
                </h3>
                <div className="space-y-2">
                  {(Object.values(ROLE_DEFINITIONS)).map((r) => (
                    <div key={r.role} className="rounded-[8px] border border-border bg-background p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold" style={{ color: r.badgeColor }}>
                          {isId ? r.labelId : r.labelEn}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {r.permissions.length} izin
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {isId ? r.descriptionId : r.descriptionEn}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {isId ? "Batasan Paket SaaS (Anak · Remaja · Dewasa Muda)" : "SaaS Package Limits"}
                </h3>
                <div className="space-y-2">
                  {SAAS_TIERS.map((tier) => (
                    <div key={tier.id} className="rounded-[8px] border border-border bg-background p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground">
                          {isId ? tier.nameId : tier.nameEn}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[var(--phase-2-accent)]">
                          {formatIdr(tier.defaultMonthlyIdr)}/bln
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Profil: <strong>{tier.maxProfiles >= 99 ? "Unlimited" : tier.maxProfiles}</strong> ·
                        AI/hari: <strong>{tier.dailyAiMessages === Infinity ? "Unlimited" : tier.dailyAiMessages}</strong> ·
                        Bank Soal: <strong>Lv.1–{tier.maxQuizLevel}</strong> ·
                        Liga: <strong>{isId ? tier.maxLeagueDivisionId : tier.maxLeagueDivisionEn}</strong>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <section className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-secondary/40 text-muted-foreground">
                      <th className="px-4 py-3 font-semibold">{t("colEmail")}</th>
                      <th className="px-4 py-3 font-semibold">{t("colUsername")}</th>
                      <th className="px-4 py-3 font-semibold">Paket SaaS</th>
                      <th className="px-4 py-3 font-semibold">Role RBAC</th>
                      <th className="px-4 py-3 font-semibold">{t("colCreated")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {users.map((u) => {
                      const rowBusy = updatingUserId === u.id;
                      const currentRole: RbacRole =
                        u.rbac_role || (u.plan === "admin" ? "super_admin" : "member");
                      return (
                        <tr key={u.id} className="hover:bg-accent/30">
                          <td className="px-4 py-2.5 font-medium text-foreground">{u.email || "—"}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{u.username || "—"}</td>
                          <td className="px-4 py-2.5">
                            <div className="inline-flex items-center gap-1.5">
                              <select
                                value={u.plan}
                                disabled={rowBusy}
                                onChange={(e) =>
                                  void handleUserAccessChange(u.id, { plan: e.target.value })
                                }
                                className="rounded-[6px] border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground disabled:opacity-50"
                              >
                                <option value="free">free (Explorer)</option>
                                <option value="basic">basic (Scholar)</option>
                                <option value="pro">pro (Mastery Pro)</option>
                                <option value="admin">admin (Full)</option>
                              </select>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="inline-flex items-center gap-1.5">
                              <select
                                value={currentRole}
                                disabled={rowBusy}
                                onChange={(e) =>
                                  void handleUserAccessChange(u.id, {
                                    rbacRole: e.target.value as RbacRole,
                                  })
                                }
                                className="rounded-[6px] border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground disabled:opacity-50"
                              >
                                <option value="member">member</option>
                                <option value="mentor">mentor</option>
                                <option value="moderator">moderator</option>
                                <option value="super_admin">super_admin</option>
                              </select>
                              {rowBusy && (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin text-[var(--phase-0-accent)]"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                            {u.created_at?.slice(0, 10)}
                          </td>
                        </tr>
                      );
                    })}
                    {users.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                          {t("noRows")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {usersHasMore && usersNextCursor && (
                <div className="border-t border-border p-3 text-center">
                  <ActionButton
                    loading={busy}
                    onClick={() => loadOverview({ userCursor: usersNextCursor, append: true })}
                    className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    {t("loadMoreCursor")}
                  </ActionButton>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: Learner Profiles (O(1) Keyset Cursor) */}
        {tab === "learners" && (
          <section className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-secondary/40 text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">ULID</th>
                    <th className="px-4 py-3 font-semibold">{t("colLearner")}</th>
                    <th className="px-4 py-3 font-semibold">{t("colBirthDate")}</th>
                    <th className="px-4 py-3 font-semibold">{t("colCity")}</th>
                    <th className="px-4 py-3 font-semibold">{t("colSabbath")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {learners.map((l) => (
                    <tr key={l.id} className="hover:bg-accent/30">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {l.id.slice(0, 12)}…
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-foreground">{l.display_name}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {l.birth_date}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{l.city_name}</td>
                      <td className="px-4 py-2.5">
                        <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 font-mono text-[10px]">
                          {l.sabbath_enabled ? "ON" : "OFF"} · {l.target_sleep_hours}h
                        </span>
                      </td>
                    </tr>
                  ))}
                  {learners.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                        {t("noRows")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {learnersHasMore && learnersNextCursor && (
              <div className="border-t border-border p-3 text-center">
                <ActionButton
                  loading={busy}
                  onClick={() => loadOverview({ learnerCursor: learnersNextCursor, append: true })}
                  className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  {t("loadMoreCursor")}
                </ActionButton>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: Ultimate Global ULID Catalog Studio (Seeder + Bilingual Creator + O(1) Explorer) */}
        {tab === "catalog" && (
          <div className="space-y-5">
            {/* PANEL 1: Ultimate One-Click Global Seeder Studio */}
            <section className="rounded-[12px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-foreground">
                      {t("ultimateSeederTitle")}
                    </h2>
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
                    onClick={() => setSelectedSeedCats([...CATEGORIES])}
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

              {/* 12-Domain Category Selector Chips */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => {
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

              {/* Action Triggers */}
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

              {/* Live Telemetry Result Card */}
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
                    <span className="font-mono text-[11px] tabular-nums">
                      ULID · Idempotent UPSERT
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(seedResult.breakdownByCategory).map(([cat, cnt]) => (
                      <span
                        key={cat}
                        className="rounded-[5px] border border-border bg-background/90 px-2 py-0.5 font-mono text-[10px] text-foreground tabular-nums"
                      >
                        {cat}: +{cnt}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* PANEL 2: Create Single Global Skill / Activity Object (ULID) — Bilingual Tier-1 */}
            <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    {t("addGlobalCatalogTitle")}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("addGlobalCatalogDesc")}
                  </p>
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
                {/* Dual Tier-1 Language Inputs */}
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

                {/* Category, Phase, Duration, Min/Max Age */}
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
                        if (nextCat === "sabbath" || nextCat === "rest") {
                          setCatSabbathAllowed(true);
                        }
                      }}
                      className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                    >
                      {CATEGORIES.map((c) => (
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
                      className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground tabular-nums"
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
                      className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground tabular-nums"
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
                      className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground tabular-nums"
                    />
                  </div>
                </div>

                {/* Summary & Tags */}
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

                {/* Sabbath Toggle & Submit */}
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

            {/* PANEL 3: Live Global ULID Catalog Explorer (O(1) Keyset Cursor) */}
            <section className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]">
              <div className="border-b border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      {t("explorerTitle")}
                    </h2>
                    <p className="text-xs text-muted-foreground">{t("explorerDesc")}</p>
                  </div>
                  <span className="rounded-[6px] border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] tabular-nums text-foreground">
                    {catalogItems.length} / {data?.stats.catalogObjects ?? 0} ULID
                  </span>
                </div>

                {/* Search & Category Filter Bar */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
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
                          void loadOverview({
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
                      void loadOverview({
                        catalogSearch: catalogSearchRef.current,
                        catalogCategory: next,
                      });
                    }}
                    className="rounded-[8px] border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                  >
                    <option value="">{t("explorerAllCategories")}</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {tSched(`cat_${c}`)}
                      </option>
                    ))}
                  </select>
                  <ActionButton
                    loading={busy}
                    onClick={() =>
                      loadOverview({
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
                        <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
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
                      loadOverview({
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
        )}

        {/* TAB 4: Reset & Empty Schedule Data (Start Fresh From Scratch) */}
        {tab === "reset" && (
          <section className="space-y-5 rounded-[12px] border border-destructive/35 bg-[var(--node-surface)] p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-destructive/40 bg-destructive/10 text-destructive">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-foreground">{t("resetStudioTitle")}</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {t("resetStudioDesc")}
                </p>
              </div>
            </div>

            <div className="rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3.5 py-2.5 text-xs text-[var(--phase-2-accent)]">
              {t("resetSafeNotice", { total: data?.stats.catalogObjects ?? 888 })}
            </div>

            <form onSubmit={handleExecuteScheduleReset} className="space-y-4">
              {/* Target Account Selector */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground">
                  {t("resetTargetLabel")}
                </label>
                <select
                  value={resetTargetUserId}
                  onChange={(e) => setResetTargetUserId(e.target.value)}
                  className="w-full max-w-md rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
                >
                  <option value="all">{t("resetTargetAll")}</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.email || u.username || u.id} ({u.plan})
                    </option>
                  ))}
                </select>
              </div>

              {/* Mode Selector Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setResetMode("blocks_only")}
                  className={`cursor-pointer rounded-[10px] border p-3.5 text-left transition-colors ${
                    resetMode === "blocks_only"
                      ? "border-[var(--phase-3-accent)] bg-[var(--phase-3-tint)]"
                      : "border-border bg-secondary/40 hover:bg-accent"
                  }`}
                >
                  <div className="text-xs font-bold text-foreground">
                    {t("resetModeBlocksTitle")}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {t("resetModeBlocksDesc")}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setResetMode("full_reset")}
                  className={`cursor-pointer rounded-[10px] border p-3.5 text-left transition-colors ${
                    resetMode === "full_reset"
                      ? "border-destructive bg-destructive/10"
                      : "border-border bg-secondary/40 hover:bg-accent"
                  }`}
                >
                  <div className="text-xs font-bold text-foreground">
                    {t("resetModeFullTitle")}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {t("resetModeFullDesc")}
                  </p>
                </button>
              </div>

              {/* Confirmation Input & Trigger */}
              <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
                <div className="min-w-[220px] flex-1 max-w-xs">
                  <label className="mb-1 block text-xs font-semibold text-foreground">
                    {t("resetConfirmLabel")}
                  </label>
                  <input
                    type="text"
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="RESET"
                    className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs uppercase text-foreground"
                  />
                </div>
                <ActionButton
                  type="submit"
                  loading={resetting}
                  disabled={resetConfirmText.trim().toUpperCase() !== "RESET"}
                  icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="inline-flex h-[36px] items-center gap-1.5 rounded-[8px] bg-destructive px-4 text-xs font-semibold text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {resetMode === "full_reset" ? t("resetFullBtn") : t("resetBlocksBtn")}
                </ActionButton>
              </div>
            </form>

            {resetReport && (
              <div className="space-y-3 rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--phase-2-accent)]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t("resetSuccessMsg", {
                      blocks: resetReport.deleted.blocks,
                      profiles: resetReport.deleted.learnerProfiles,
                    })}
                  </span>
                  <Link
                    href="/"
                    className="rounded-[7px] bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
                  >
                    {t("backToSchedule")}
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono text-[11px] tabular-nums text-foreground">
                  <span className="rounded bg-background/90 px-2 py-0.5">
                    blocks: -{resetReport.deleted.blocks}
                  </span>
                  <span className="rounded bg-background/90 px-2 py-0.5">
                    learners: -{resetReport.deleted.learnerProfiles}
                  </span>
                  <span className="rounded bg-background/90 px-2 py-0.5">
                    syllabus: -{resetReport.deleted.syllabusProgress}
                  </span>
                  <span className="rounded bg-background/90 px-2 py-0.5">
                    logs: -{resetReport.deleted.activityLogs}
                  </span>
                  <span className="rounded bg-background/90 px-2 py-0.5">
                    ai_sessions: -{resetReport.deleted.aiSessions}
                  </span>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
