"use client";

import type { ChangeEvent } from "react";
import {
  CalendarArrowDown,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Printer,
  Upload,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { LearnerProfile, ScheduleBlock, ScheduleCatalogObject } from "@/types/schedule";
import { resolveCatalogObjectForAge } from "@/lib/age-progression";
import {
  exportCatalogObjectsToCSV,
  exportScheduleBlocksToGoogleSheetsCSV,
  exportScheduleBlocksToICS,
  exportScheduleWorkspaceJSON,
} from "@/lib/google-sheets";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";

interface ScheduleSheetsPanelProps {
  canEdit: boolean;
  syncBusy: boolean;
  profile: LearnerProfile;
  blocks: ScheduleBlock[];
  customCatalogItems: ScheduleCatalogObject[];
  modePreset: "normal" | "exam" | "holiday";
  activeAge: number;
  todayIso: string;
  onClose: () => void;
  onExportDesignerPDF: () => Promise<void>;
  onCopyGoogleSheetsTable: (openSheetsNew: boolean) => Promise<void>;
  onImportGoogleSheetsCSV: (e: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onImportJSONBackup: (e: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onEnsureCatalogMapLoaded: () => Promise<Map<string, ScheduleCatalogObject>>;
  onCopyAppsScript: () => Promise<void>;
  onUpdateWebhookUrl: (url: string) => void;
  onDirectGoogleSheetsSync: (direction: "push" | "pull") => Promise<void>;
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

export function ScheduleSheetsPanel({
  canEdit,
  syncBusy,
  profile,
  blocks,
  customCatalogItems,
  modePreset,
  activeAge,
  todayIso,
  onClose,
  onExportDesignerPDF,
  onCopyGoogleSheetsTable,
  onImportGoogleSheetsCSV,
  onImportJSONBackup,
  onEnsureCatalogMapLoaded,
  onCopyAppsScript,
  onUpdateWebhookUrl,
  onDirectGoogleSheetsSync,
}: ScheduleSheetsPanelProps) {
  const t = useTranslations("schedule");
  const tt = useTranslations("toast");

  return (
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
          onClick={onClose}
          aria-label={t("closeBtn")}
          className="cursor-pointer rounded-[7px] p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* 4-Card Hallmark Visual Export & Conversion Studio */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* Card 1: Designer Printable PDF */}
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
              onClick={onExportDesignerPDF}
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
              onClick={() => onCopyGoogleSheetsTable(true)}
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
                  onChange={(e) => void onImportGoogleSheetsCSV(e)}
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
                const fullMap = await onEnsureCatalogMapLoaded();
                const uniqueItems = Array.from(
                  new Map(Array.from(fullMap.values()).map((it) => [it.id, it])).values()
                );
                const resolved = uniqueItems.map((item) => {
                  const r = resolveCatalogObjectForAge(item, activeAge);
                  return {
                    ...item,
                    summary: r.adaptedGuidance,
                    defaultDurationMin: r.recommendedDurationMin,
                  };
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
                  onChange={(e) => void onImportJSONBackup(e)}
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
              onClick={onCopyAppsScript}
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
              onChange={(e) => onUpdateWebhookUrl(e.target.value)}
              placeholder={t("webhookPlaceholder")}
              className="flex-1 rounded-[8px] border border-border bg-background px-3 py-1.5 text-xs text-foreground"
            />
            <ActionButton
              loading={syncBusy}
              onClick={() => onDirectGoogleSheetsSync("push")}
              className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent"
            >
              {t("pushSheets")}
            </ActionButton>
            <ActionButton
              loading={syncBusy}
              onClick={() => onDirectGoogleSheetsSync("pull")}
              className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent"
            >
              {t("pullSheets")}
            </ActionButton>
          </div>
        </div>
      )}
    </div>
  );
}
