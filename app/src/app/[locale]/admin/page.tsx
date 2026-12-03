"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  Brain,
  CalendarDays,
  Cpu,
  Database,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Lock,
  Palette,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { ActionButton } from "@/components/ui/action-button";
import { notify, type ToastKind } from "@/components/ui/toast";
import { animateCountUp, animateSurfaceEntrance, useStaggerEntrance } from "@/lib/motion";
import type {
  AdminCatalogRow,
  AdminLearnerRow,
  AdminOverviewQueryOpts,
  AdminOverviewResponse,
  AdminTabKey,
  AdminUserRow,
} from "@/components/admin/admin-types";

// Code-split all 10 admin panels so non-active tabs cost 0 KB on initial render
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
const AdminUsersTab = dynamic(
  () => import("@/components/admin/AdminUsersTab").then((m) => m.AdminUsersTab),
  { ssr: false }
);
const AdminLearnersTab = dynamic(
  () => import("@/components/admin/AdminLearnersTab").then((m) => m.AdminLearnersTab),
  { ssr: false }
);
const AdminCatalogTab = dynamic(
  () => import("@/components/admin/AdminCatalogTab").then((m) => m.AdminCatalogTab),
  { ssr: false }
);
const AdminResetTab = dynamic(
  () => import("@/components/admin/AdminResetTab").then((m) => m.AdminResetTab),
  { ssr: false }
);

const ADMIN_TABS: readonly AdminTabKey[] = [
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
];

function AnimatedKpiNumber({ value }: { value: number }) {
  const numRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    animateCountUp(numRef.current, value, 520);
  }, [value]);
  return (
    <p ref={numRef} className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
      {value}
    </p>
  );
}

export default function AdminConsolePage() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const locale = useLocale();
  const isId = locale === "id";
  const t = useTranslations("admin");
  const tAuth = useTranslations("auth");

  const rootRef = useRef<HTMLDivElement>(null);
  const tabSurfaceRef = useRef<HTMLDivElement>(null);
  const lastCatalogSearchRef = useRef("");
  const lastCatalogCatRef = useRef("");

  const [tab, setTab] = useState<AdminTabKey>("ai");
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersNextCursor, setUsersNextCursor] = useState<string | null>(null);
  const [usersHasMore, setUsersHasMore] = useState(false);

  const [learners, setLearners] = useState<AdminLearnerRow[]>([]);
  const [learnersNextCursor, setLearnersNextCursor] = useState<string | null>(null);
  const [learnersHasMore, setLearnersHasMore] = useState(false);

  const [catalogItems, setCatalogItems] = useState<AdminCatalogRow[]>([]);
  const [catalogNextCursor, setCatalogNextCursor] = useState<string | null>(null);
  const [catalogHasMore, setCatalogHasMore] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsgState] = useState("");

  const setErrorMsg = useCallback((msg: string) => {
    setErrorMsgState(msg);
    if (msg) notify.error(msg, { id: "admin-error" });
  }, []);

  const setNotice = useCallback((msg: string, kind: ToastKind = "updated") => {
    if (msg) notify.show({ kind, title: msg });
  }, []);

  useStaggerEntrance(rootRef, "[data-admin-kpi]", [Boolean(data)], {
    staggerMs: 55,
    duration: 460,
  });

  useEffect(() => {
    animateSurfaceEntrance(tabSurfaceRef.current);
  }, [tab]);

  const loadOverview = useCallback(
    async (opts?: AdminOverviewQueryOpts) => {
      setBusy(true);
      setErrorMsg("");
      try {
        const qs = new URLSearchParams({ limit: "25" });
        if (opts?.userCursor) qs.set("userCursor", opts.userCursor);
        if (opts?.learnerCursor) qs.set("learnerCursor", opts.learnerCursor);
        if (opts?.catalogCursor) qs.set("catalogCursor", opts.catalogCursor);

        if (opts?.catalogSearch !== undefined) lastCatalogSearchRef.current = opts.catalogSearch;
        if (opts?.catalogCategory !== undefined) lastCatalogCatRef.current = opts.catalogCategory;
        if (lastCatalogSearchRef.current.trim()) {
          qs.set("catalogSearch", lastCatalogSearchRef.current.trim());
        }
        if (lastCatalogCatRef.current) {
          qs.set("catalogCategory", lastCatalogCatRef.current);
        }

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

  if (authLoading) {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 py-16 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading...</span>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-14">
        <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] text-[var(--phase-3-accent)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-foreground">
                {isId ? "Halaman khusus admin" : "Admins only"}
              </h1>
              <p className="text-xs text-muted-foreground">
                {!user
                  ? isId
                    ? "Masuk dengan akun admin untuk membuka panel ini."
                    : "Sign in with an admin account to open this panel."
                  : isId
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

  const tabLabel = (k: AdminTabKey): string => {
    switch (k) {
      case "ai":
        return t("tabAiModels");
      case "branding":
        return "Brand & Logo";
      case "quiz":
        return isId ? "Bank Soal AI" : "AI Quiz Bank";
      case "payments":
        return isId ? "SaaS & QRIS Neriah Pro" : "SaaS & QRIS";
      case "security":
        return t("tabSecurity");
      case "seo":
        return t("tabSeoGeo");
      case "users":
        return isId ? "Akun & RBAC" : "Users & RBAC";
      case "learners":
        return t("tabLearners");
      case "reset":
        return t("tabReset");
      case "catalog":
        return t("tabCatalog");
    }
  };

  const tabIcon = (k: AdminTabKey) => {
    switch (k) {
      case "ai":
        return <Cpu className="h-3.5 w-3.5" aria-hidden="true" />;
      case "branding":
        return <Palette className="h-3.5 w-3.5" aria-hidden="true" />;
      case "quiz":
        return <Brain className="h-3.5 w-3.5" aria-hidden="true" />;
      case "payments":
        return <QrCode className="h-3.5 w-3.5" aria-hidden="true" />;
      case "security":
        return <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />;
      case "seo":
        return <Globe className="h-3.5 w-3.5" aria-hidden="true" />;
      case "reset":
        return <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />;
      default:
        return undefined;
    }
  };

  return (
    <div ref={rootRef} className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-6">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground">{t("title")}</h1>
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
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {errorMsg}
        </div>
      )}

      {/* Telemetry KPI Grid + System Health */}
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
        {ADMIN_TABS.map((k) => (
          <ActionButton
            key={k}
            lockMs={140}
            onClick={() => setTab(k)}
            icon={tabIcon(k)}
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
            {tabLabel(k)}
          </ActionButton>
        ))}
      </div>

      {/* Modular Lazy-Mounted Tab Surfaces */}
      <div ref={tabSurfaceRef}>
        {tab === "ai" && <AiModelsControlPanel onConfigUpdated={() => void loadOverview()} />}
        {tab === "branding" && <BrandControlPanel locale={locale} />}
        {tab === "quiz" && <QuizBankControlPanel locale={locale} />}
        {tab === "payments" && <PaymentsControlPanel locale={locale} />}
        {tab === "security" && <SecurityControlPanel />}
        {tab === "seo" && <SeoGeoControlPanel />}

        {tab === "users" && (
          <AdminUsersTab
            isId={isId}
            users={users}
            setUsers={setUsers}
            usersHasMore={usersHasMore}
            usersNextCursor={usersNextCursor}
            busy={busy}
            onLoadMore={loadOverview}
            onError={setErrorMsg}
            onNotice={setNotice}
          />
        )}

        {tab === "learners" && (
          <AdminLearnersTab
            learners={learners}
            learnersHasMore={learnersHasMore}
            learnersNextCursor={learnersNextCursor}
            busy={busy}
            onLoadMore={loadOverview}
          />
        )}

        {tab === "catalog" && (
          <AdminCatalogTab
            catalogItems={catalogItems}
            setCatalogItems={setCatalogItems}
            catalogHasMore={catalogHasMore}
            catalogNextCursor={catalogNextCursor}
            totalCatalogCount={data?.stats.catalogObjects ?? 0}
            onDecrementCatalogStat={() =>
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
              )
            }
            busy={busy}
            onLoadOverview={loadOverview}
            onError={setErrorMsg}
            onNotice={setNotice}
          />
        )}

        {tab === "reset" && (
          <AdminResetTab
            users={users}
            totalCatalogCount={data?.stats.catalogObjects ?? 888}
            onRefreshOverview={loadOverview}
            onError={setErrorMsg}
            onNotice={setNotice}
          />
        )}
      </div>
    </div>
  );
}
