"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ActionButton } from "@/components/ui/action-button";
import type { ToastKind } from "@/components/ui/toast";
import { clearLocalScheduleWorkspace } from "@/lib/offline-db";
import type { AdminOverviewQueryOpts, AdminUserRow } from "./admin-types";

interface AdminResetTabProps {
  users: AdminUserRow[];
  totalCatalogCount: number;
  onRefreshOverview: (opts?: AdminOverviewQueryOpts) => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string, kind?: ToastKind) => void;
}

export function AdminResetTab({
  users,
  totalCatalogCount,
  onRefreshOverview,
  onError,
  onNotice,
}: AdminResetTabProps) {
  const t = useTranslations("admin");
  const [resetMode, setResetMode] = useState<"blocks_only" | "full_reset">("full_reset");
  const [resetTargetUserId, setResetTargetUserId] = useState("all");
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

  const handleExecuteScheduleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetting || resetConfirmText.trim().toUpperCase() !== "RESET") return;
    setResetting(true);
    onError("");
    onNotice("");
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
        onError(json.error || `Reset HTTP ${res.status}`);
        return;
      }

      await clearLocalScheduleWorkspace();
      setResetConfirmText("");
      setResetReport({ mode: json.mode || resetMode, deleted: json.deleted });
      onNotice(
        t("resetSuccessMsg", {
          blocks: json.deleted.blocks,
          profiles: json.deleted.learnerProfiles,
        }),
        "deleted"
      );
      await onRefreshOverview();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed resetting schedule data");
    } finally {
      setResetting(false);
    }
  };

  return (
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
        {t("resetSafeNotice", { total: totalCatalogCount })}
      </div>

      <form onSubmit={handleExecuteScheduleReset} className="space-y-4">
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
            <div className="text-xs font-bold text-foreground">{t("resetModeBlocksTitle")}</div>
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
            <div className="text-xs font-bold text-foreground">{t("resetModeFullTitle")}</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {t("resetModeFullDesc")}
            </p>
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
          <div className="min-w-[220px] max-w-xs flex-1">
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
  );
}
