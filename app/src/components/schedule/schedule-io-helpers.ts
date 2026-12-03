"use client";

import type {
  ActivitySyllabusProgress,
  LearnerProfile,
  ScheduleBlock,
  ScheduleCatalogObject,
  ScheduleCategory,
  SunsetWindow,
} from "@/types/schedule";
import {
  parseScheduleBlocksFromGoogleSheetsCSV,
  parseScheduleWorkspaceJSON,
} from "@/lib/google-sheets";
import { saveBlockOfflineFirst, saveProfileOfflineFirst } from "@/lib/schedule-sync";
import { getCatalogCount, upsertBlocksLocal, upsertCatalogBatch } from "@/lib/offline-db";
import { formatUserGradeLabel, inferExactGradeForAge } from "@/lib/schedule-i18n";
import { generateUlid, isValidUlid } from "@/lib/ulid";
import { notify } from "@/components/ui/toast";

export function buildCategoryLabelsMap(t: (key: string) => string): Record<ScheduleCategory, string> {
  return {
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
  };
}

export async function copyGoogleAppsScriptToClipboard(tt: (key: string) => string): Promise<void> {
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
    notify.created(tt("copied"), { description: tt("scriptPasteHint") });
  } catch {
    notify.error(tt("copyFailed"), { description: "/docs/google-sheets-apps-script.js" });
  }
}

export async function exportDesignerPdfAction(params: {
  blocks: ScheduleBlock[];
  modePreset: "normal" | "exam" | "holiday";
  profile: LearnerProfile;
  syllabusMap: Record<string, ActivitySyllabusProgress>;
  sabbathWindow: SunsetWindow;
  days: string[];
  activeAge: number;
  presetLabel: string;
  locale: string;
  t: (key: string) => string;
  tt: (key: string) => string;
}): Promise<void> {
  const activeBlocks = params.blocks.filter(
    (b) => b.modePreset === params.modePreset && !b.deletedAt
  );
  const { exportScheduleToDesignerPDF } = await import("@/lib/schedule-export-pdf");
  const ok = exportScheduleToDesignerPDF({
    blocks: activeBlocks,
    profile: params.profile,
    syllabusMap: params.syllabusMap,
    sabbathWindow: params.sabbathWindow,
    days: params.days,
    activeAge: params.activeAge,
    gradeLabel:
      formatUserGradeLabel(params.profile.gradeLabel, params.locale) ||
      inferExactGradeForAge(params.activeAge, params.locale),
    modeLabel: params.presetLabel,
    locale: params.locale,
    categoryLabels: buildCategoryLabelsMap(params.t),
  });
  if (ok) {
    notify.created(params.tt("exported"), { description: params.t("pdfReadyMsg") });
  } else {
    notify.error(params.t("pdfPopupBlockedMsg"), {
      onRetry: () => exportDesignerPdfAction(params),
    });
  }
}

export async function copyGoogleSheetsTableAction(params: {
  blocks: ScheduleBlock[];
  modePreset: "normal" | "exam" | "holiday";
  profile: LearnerProfile;
  syllabusMap: Record<string, ActivitySyllabusProgress>;
  days: string[];
  activeAge: number;
  locale: string;
  openSheetsNew: boolean;
  t: (key: string) => string;
  tt: (key: string) => string;
}): Promise<void> {
  const activeBlocks = params.blocks.filter(
    (b) => b.modePreset === params.modePreset && !b.deletedAt
  );
  const { copyScheduleForGoogleSheets } = await import("@/lib/schedule-export-pdf");
  const ok = await copyScheduleForGoogleSheets({
    blocks: activeBlocks,
    profile: params.profile,
    syllabusMap: params.syllabusMap,
    days: params.days,
    activeAge: params.activeAge,
    locale: params.locale,
    categoryLabels: buildCategoryLabelsMap(params.t),
  });
  if (params.openSheetsNew && typeof window !== "undefined") {
    window.open("https://sheets.new", "_blank", "noopener,noreferrer");
  }
  if (ok) {
    notify.created(params.tt("copied"), { description: params.t("sheetsCopiedReadyMsg") });
  } else {
    notify.error(params.t("sheetsCopyFailedMsg"), {
      onRetry: () => copyGoogleSheetsTableAction(params),
    });
  }
}

export function importGoogleSheetsCsvFile(params: {
  file: File;
  profileId: string;
  userId?: string;
  onMergedBlocks: (imported: ScheduleBlock[]) => void;
  tt: (key: string, values?: Record<string, string | number>) => string;
}): void {
  const reader = new FileReader();
  reader.onload = async () => {
    const imported = parseScheduleBlocksFromGoogleSheetsCSV(
      String(reader.result || ""),
      params.profileId
    );
    if (imported.length === 0) {
      notify.error(params.tt("importFailed"), { description: params.tt("importFailedDesc") });
      return;
    }
    for (const b of imported) await saveBlockOfflineFirst(b, params.userId);
    params.onMergedBlocks(imported);
    notify.synced(params.tt("importDone"), {
      description: params.tt("importDoneDesc", { count: imported.length }),
    });
  };
  reader.readAsText(params.file);
}

export function importJsonBackupFile(params: {
  file: File;
  fallbackProfileId: string;
  userId?: string;
  onRestored: (restored: {
    profile: LearnerProfile;
    blocks: ScheduleBlock[];
    customCatalogObjects?: ScheduleCatalogObject[];
    catalogCount?: number;
  }) => void;
  tt: (key: string, values?: Record<string, string | number>) => string;
}): void {
  const reader = new FileReader();
  reader.onload = async () => {
    const parsed = parseScheduleWorkspaceJSON(String(reader.result || ""));
    if (!parsed) {
      notify.error(params.tt("importFailed"), { description: params.tt("importFailedDesc") });
      return;
    }
    const nextProfile: LearnerProfile = {
      ...parsed.profile,
      id: isValidUlid(parsed.profile.id) ? parsed.profile.id : params.fallbackProfileId,
      updatedAt: new Date().toISOString(),
    };
    await saveProfileOfflineFirst(nextProfile, params.userId);
    let catalogCount: number | undefined;
    if (parsed.customCatalogObjects?.length) {
      await upsertCatalogBatch(parsed.customCatalogObjects, 100);
      catalogCount = await getCatalogCount();
    }
    const normalizedBlocks = parsed.blocks.map((b) => ({
      ...b,
      id: isValidUlid(b.id) ? b.id : generateUlid(),
      profileId: nextProfile.id,
    }));
    await upsertBlocksLocal(normalizedBlocks);
    params.onRestored({
      profile: nextProfile,
      blocks: normalizedBlocks,
      customCatalogObjects: parsed.customCatalogObjects,
      catalogCount,
    });
    notify.synced(params.tt("importDone"), {
      description: params.tt("importDoneDesc", { count: normalizedBlocks.length }),
    });
  };
  reader.readAsText(params.file);
}
