"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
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
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { ActionButton } from "@/components/ui/action-button";
import { animateCountUp, animateSurfaceEntrance, useStaggerEntrance } from "@/lib/motion";
import type { ScheduleCategory } from "@/types/schedule";

interface AdminUserRow {
  id: string;
  username: string | null;
  email: string | null;
  plan: string;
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
}

const CATEGORIES: ScheduleCategory[] = [
  "learning_meta",
  "ai_tech",
  "finance_biz",
  "communication",
  "math",
  "music",
  "sports",
  "wellness",
  "school",
  "sabbath",
  "play",
  "rest",
];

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
  const t = useTranslations("admin");
  const tSched = useTranslations("schedule");
  const tAuth = useTranslations("auth");

  const rootRef = useRef<HTMLDivElement>(null);
  const tabSurfaceRef = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<"users" | "learners" | "catalog">("users");
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersNextCursor, setUsersNextCursor] = useState<string | null>(null);
  const [usersHasMore, setUsersHasMore] = useState(false);

  const [learners, setLearners] = useState<AdminLearnerRow[]>([]);
  const [learnersNextCursor, setLearnersNextCursor] = useState<string | null>(null);
  const [learnersHasMore, setLearnersHasMore] = useState(false);

  const [busy, setBusy] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [creatingCat, setCreatingCat] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [notice, setNotice] = useState("");

  // Create global ULID catalog item form
  const [catTitle, setCatTitle] = useState("");
  const [catSummary, setCatSummary] = useState("");
  const [catCategory, setCatCategory] = useState<ScheduleCategory>("learning_meta");
  const [catDuration, setCatDuration] = useState(30);
  const [catTags, setCatTags] = useState("");

  useStaggerEntrance(rootRef, "[data-admin-kpi]", [Boolean(data)], {
    staggerMs: 55,
    duration: 460,
  });

  useEffect(() => {
    animateSurfaceEntrance(tabSurfaceRef.current);
  }, [tab]);

  const loadOverview = useCallback(
    async (opts?: { userCursor?: string | null; learnerCursor?: string | null; append?: boolean }) => {
      setBusy(true);
      setErrorMsg("");
      try {
        const qs = new URLSearchParams({ limit: "25" });
        if (opts?.userCursor) qs.set("userCursor", opts.userCursor);
        if (opts?.learnerCursor) qs.set("learnerCursor", opts.learnerCursor);

        const res = await fetch(`/api/admin/overview?${qs.toString()}`);
        const json = (await res.json()) as AdminOverviewResponse & { error?: string };
        if (!res.ok) {
          setErrorMsg(json.error || `HTTP ${res.status}`);
          return;
        }
        setData(json);
        if (opts?.append && opts.userCursor) {
          setUsers((prev) => [...prev, ...json.users.items]);
        } else if (!opts?.learnerCursor) {
          setUsers(json.users.items);
        }
        setUsersNextCursor(json.users.nextCursor);
        setUsersHasMore(json.users.hasMore);

        if (opts?.append && opts.learnerCursor) {
          setLearners((prev) => [...prev, ...json.learners.items]);
        } else if (!opts?.userCursor) {
          setLearners(json.learners.items);
        }
        setLearnersNextCursor(json.learners.nextCursor);
        setLearnersHasMore(json.learners.hasMore);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "Failed to load admin console");
      } finally {
        setBusy(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!authLoading && user && isAdmin) {
      void loadOverview();
    }
  }, [authLoading, user, isAdmin, loadOverview]);

  const handlePlanChange = async (userId: string, plan: string) => {
    if (updatingUserId === userId) return;
    setUpdatingUserId(userId);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/overview", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, plan }),
      });
      if (res.ok) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, plan } : u)));
        setNotice(t("planUpdated"));
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(err.error || "Failed updating plan");
      }
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleCreateGlobalCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catTitle.trim() || creatingCat) return;
    setCreatingCat(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/overview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: catTitle.trim(),
          summary: catSummary.trim(),
          category: catCategory,
          defaultDurationMin: catDuration,
          tags: catTags
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        item?: { id: string; title: string };
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error || "Failed creating catalog object");
        return;
      }
      setCatTitle("");
      setCatSummary("");
      setCatTags("");
      setNotice(`${t("catalogCreated")} (${json.item?.id.slice(0, 10)}…)`);
      await loadOverview();
    } finally {
      setCreatingCat(false);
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
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] text-[var(--phase-3-accent)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-foreground">{t("accessDeniedTitle")}</h1>
              <p className="text-xs text-muted-foreground">{t("accessDeniedDesc")}</p>
            </div>
          </div>

          <div className="rounded-[9px] border border-border bg-secondary/40 p-3.5 text-xs leading-relaxed text-foreground">
            <p className="font-semibold">{t("howToEnableAdmin")}</p>
            <code className="mt-1.5 block rounded bg-background px-2.5 py-1.5 font-mono text-[11px]">
              ADMIN_EMAILS={user?.email || "your.email@gmail.com"}
            </code>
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

      {notice && (
        <div className="flex items-center justify-between rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-4 py-2.5 text-xs text-[var(--phase-2-accent)]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="cursor-pointer font-semibold underline"
          >
            OK
          </button>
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
            <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] text-foreground">
              AI: {data.health.llmConfigured ? "Vercel AI SDK v6 (Live LLM)" : "Deterministic Offline Agent"}
            </span>
            <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] text-foreground">
              Webhook Sync: {data.health.syncSecretConfigured ? "Ready" : "Unset"}
            </span>
          </section>
        </>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(["users", "learners", "catalog"] as const).map((k) => (
          <ActionButton
            key={k}
            lockMs={140}
            onClick={() => setTab(k)}
            className={`inline-flex items-center gap-1.5 rounded-[8px] border px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === k
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-[var(--node-surface)] text-foreground hover:bg-accent"
            }`}
          >
            {k === "users"
              ? t("tabUsers")
              : k === "learners"
                ? t("tabLearners")
                : t("tabCatalog")}
          </ActionButton>
        ))}
      </div>

      <div ref={tabSurfaceRef}>
        {/* TAB 1: Multi-User Accounts (O(1) Keyset Cursor) */}
        {tab === "users" && (
          <section className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-secondary/40 text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">{t("colEmail")}</th>
                    <th className="px-4 py-3 font-semibold">{t("colUsername")}</th>
                    <th className="px-4 py-3 font-semibold">{t("colPlan")}</th>
                    <th className="px-4 py-3 font-semibold">{t("colCreated")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {users.map((u) => {
                    const rowBusy = updatingUserId === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-accent/30">
                        <td className="px-4 py-2.5 font-medium text-foreground">{u.email || "—"}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{u.username || "—"}</td>
                        <td className="px-4 py-2.5">
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={u.plan}
                              disabled={rowBusy}
                              onChange={(e) => void handlePlanChange(u.id, e.target.value)}
                              className="rounded-[6px] border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground disabled:opacity-50"
                            >
                              <option value="free">free</option>
                              <option value="basic">basic</option>
                              <option value="pro">pro</option>
                              <option value="admin">admin</option>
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
                      <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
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

        {/* TAB 3: Add Global ULID Catalog Object */}
        {tab === "catalog" && (
          <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
            <h2 className="text-sm font-semibold text-foreground">{t("addGlobalCatalogTitle")}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{t("addGlobalCatalogDesc")}</p>

            <form onSubmit={handleCreateGlobalCatalog} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={catTitle}
                  onChange={(e) => setCatTitle(e.target.value)}
                  placeholder={tSched("customTitlePlaceholder")}
                  className="rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground sm:col-span-2"
                />
                <select
                  value={catCategory}
                  onChange={(e) => setCatCategory(e.target.value as ScheduleCategory)}
                  className="rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {tSched(`cat_${c}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={catSummary}
                  onChange={(e) => setCatSummary(e.target.value)}
                  placeholder={tSched("customSummaryPlaceholder")}
                  className="rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground sm:col-span-2"
                />
                <input
                  type="number"
                  min={10}
                  max={240}
                  step={5}
                  value={catDuration}
                  onChange={(e) => setCatDuration(Number(e.target.value) || 30)}
                  className="rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
                  aria-label="Duration minutes"
                />
              </div>
              <input
                type="text"
                value={catTags}
                onChange={(e) => setCatTags(e.target.value)}
                placeholder={tSched("customTagsPlaceholder")}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground"
              />
              <ActionButton
                type="submit"
                loading={creatingCat}
                disabled={!catTitle.trim()}
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {t("createGlobalBtn")}
              </ActionButton>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
