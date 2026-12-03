"use client";

import { Check, Layers, Moon, RefreshCw, SlidersHorizontal, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { LearnerProfile, SchoolWindowRule } from "@/types/schedule";
import { hhmmToMinutes, minutesToHHMM } from "@/lib/sunset-sabbath";
import { ActionButton } from "@/components/ui/action-button";

interface ScheduleSettingsPanelProps {
  profile: LearnerProfile;
  days: string[];
  presetLabel: string;
  schoolEditMode: "uniform" | "individual";
  setSchoolEditMode: (mode: "uniform" | "individual") => void;
  uniformStart: string;
  setUniformStart: (val: string) => void;
  uniformEnd: string;
  setUniformEnd: (val: string) => void;
  uniformFriEnd: string;
  setUniformFriEnd: (val: string) => void;
  napStart: string;
  setNapStart: (val: string) => void;
  napDuration: number;
  setNapDuration: (val: number) => void;
  napDays: number[];
  setNapDays: (updater: (prev: number[]) => number[]) => void;
  onUpdateSchoolWindow: (dayIdx: number, patch: Partial<SchoolWindowRule>) => Promise<void>;
  onApplyUniformSchoolHours: () => Promise<void>;
  onApplyUniformAfternoonNap: () => Promise<void>;
  onClearAfternoonNap: () => Promise<void>;
  onRegenerateTemplate: () => Promise<void>;
  onClearCurrentModeBlocks: () => Promise<void>;
}

export function ScheduleSettingsPanel({
  profile,
  days,
  presetLabel,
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
  onUpdateSchoolWindow,
  onApplyUniformSchoolHours,
  onApplyUniformAfternoonNap,
  onClearAfternoonNap,
  onRegenerateTemplate,
  onClearCurrentModeBlocks,
}: ScheduleSettingsPanelProps) {
  const t = useTranslations("schedule");

  return (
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
            onClick={onRegenerateTemplate}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-3-accent)] hover:opacity-90"
          >
            {t("regenerateTemplate", { mode: presetLabel })}
          </ActionButton>
          <ActionButton
            onClick={onClearCurrentModeBlocks}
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
              onClick={onApplyUniformSchoolHours}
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
                onClick={() => onUpdateSchoolWindow(win.dayOfWeek, { enabled: !win.enabled })}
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
          <p className="text-[11px] text-muted-foreground">{t("individualAutoSyncHint")}</p>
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
                    void onUpdateSchoolWindow(win.dayOfWeek, { enabled: e.target.checked })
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
                    void onUpdateSchoolWindow(win.dayOfWeek, {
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
                    void onUpdateSchoolWindow(win.dayOfWeek, {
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

      {/* 1-Click Uniform Afternoon Nap Quick Config */}
      <div className="space-y-3 rounded-[9px] border border-[var(--phase-5-border)] bg-[var(--node-surface)] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <Moon
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-5-accent)]"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                {t("afternoonNapPanelTitle")}
              </h3>
              <p className="text-[11px] text-muted-foreground">{t("afternoonNapPanelDesc")}</p>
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
            onClick={onApplyUniformAfternoonNap}
            icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
            className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[7px] bg-[var(--phase-5-accent)] px-3 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
          >
            {t("applyAfternoonNapBtn")}
          </ActionButton>
          <ActionButton
            onClick={onClearAfternoonNap}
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
  );
}
