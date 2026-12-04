"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Calendar, Car, Check, Clock, Layers, Lock, X } from "lucide-react";
import type { LearnerProfile, ScheduleBlock } from "@/types/schedule";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import {
  computeWeeklySabbathWindow,
  evaluateBlockAgainstSabbath,
  hhmmToMinutes,
  minutesToHHMM,
} from "@/lib/sunset-sabbath";
import { localizeScheduleBlockTitle } from "@/lib/schedule-i18n";
import {
  buildTimeAdjustmentUpdates,
  detectTravelBufferConflicts,
  findSimilarBlocks,
  type TimeAdjustmentScope,
} from "@/lib/schedule-timeline";
import { animateSurfaceEntrance } from "@/lib/motion";
import { ActionButton } from "@/components/ui/action-button";

interface ScheduleInlineTimePopoverProps {
  block: ScheduleBlock;
  blocks: ScheduleBlock[];
  profile: LearnerProfile;
  activeAge: number;
  days: string[];
  locale: string;
  onClose: () => void;
  onSaveSingle: (updated: ScheduleBlock) => Promise<void>;
  onSaveBatch: (updated: ScheduleBlock[]) => Promise<void>;
  onOpenFullEdit: (block: ScheduleBlock) => void;
}

const DURATION_PRESETS = [30, 45, 60, 90];

export function ScheduleInlineTimePopover({
  block,
  blocks,
  profile,
  activeAge,
  days,
  locale,
  onClose,
  onSaveSingle,
  onSaveBatch,
  onOpenFullEdit,
}: ScheduleInlineTimePopoverProps) {
  const isId = locale === "id";
  const dialogRef = useRef<HTMLDialogElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pressedOutsideRef = useRef(false);
  const onCloseRef = useRef(onClose);

  const [startStr, setStartStr] = useState(() => minutesToHHMM(block.startMin));
  const [endStr, setEndStr] = useState(() => minutesToHHMM(block.endMin));
  const [scope, setScope] = useState<TimeAdjustmentScope>("single");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    animateSurfaceEntrance(surfaceRef.current);

    const handleClose = () => onCloseRef.current();
    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("close", handleClose);
      if (dialog.open) dialog.close();
    };
  }, []);

  const displayTitle = localizeScheduleBlockTitle(
    block.objectTitle,
    locale,
    block.i18nTitles,
    profile.gradeLabel,
    activeAge
  );
  const meta = CATEGORY_THEME[block.category] ?? CATEGORY_THEME.learning_meta;
  const CatIcon = meta.icon;

  const similar = useMemo(() => findSimilarBlocks(blocks, block), [blocks, block]);
  const hasOtherDays = similar.editableOthers.length > 0;

  const startMin = hhmmToMinutes(startStr);
  const endMin = hhmmToMinutes(endStr);
  const durationMin = Math.max(0, endMin - startMin);

  const preview = useMemo(
    () => buildTimeAdjustmentUpdates(blocks, block, startMin, endMin, scope),
    [blocks, block, startMin, endMin, scope]
  );

  const sabbathWarnings = useMemo(() => {
    if (!preview.valid || !profile.sabbathEnabled) return [];
    const win = computeWeeklySabbathWindow(new Date(), profile);
    return preview.updatedBlocks
      .map((u) => evaluateBlockAgainstSabbath(u, win, profile))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [preview, profile]);

  const travelWarnings = useMemo(() => {
    if (!preview.valid || preview.updatedBlocks.length === 0) return [];
    const updById = new Map(preview.updatedBlocks.map((u) => [u.id, u]));
    const simulated = blocks.map((b) => updById.get(b.id) ?? b);
    const affectedDays = new Set(preview.updatedBlocks.map((u) => u.dayOfWeek));
    const conflicts = detectTravelBufferConflicts(simulated, block.modePreset);
    return Array.from(conflicts.values()).filter((c) => {
      const target = simulated.find((b) => b.id === c.blockId);
      return target ? affectedDays.has(target.dayOfWeek) : false;
    });
  }, [preview, blocks, block.modePreset]);

  const applyNudge = (deltaMin: number) => {
    setFormError("");
    const dur = Math.max(15, endMin - startMin || block.endMin - block.startMin);
    const nextStart = Math.max(0, Math.min(1440 - dur, startMin + deltaMin));
    setStartStr(minutesToHHMM(nextStart));
    setEndStr(minutesToHHMM(nextStart + dur));
  };

  const applyDurationPreset = (presetMin: number) => {
    setFormError("");
    const clampedEnd = Math.min(1440, startMin + presetMin);
    setEndStr(minutesToHHMM(clampedEnd));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!preview.valid) {
      if (preview.errorCode === "too_short") {
        setFormError(
          isId
            ? "Durasi minimal 10 menit."
            : "Minimum block duration is 10 minutes."
        );
      } else {
        setFormError(
          isId
            ? "Jam selesai harus lebih lambat dari jam mulai."
            : "End time must be later than start time."
        );
      }
      return;
    }

    setSaving(true);
    try {
      if (scope === "all_similar" && preview.updatedBlocks.length > 1) {
        await onSaveBatch(preview.updatedBlocks);
      } else if (preview.updatedBlocks[0]) {
        await onSaveSingle(preview.updatedBlocks[0]);
      }
      dialogRef.current?.close();
    } finally {
      setSaving(false);
    }
  };

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const d = dialogRef.current;
    if (!d) return false;
    const r = d.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  if (typeof document === "undefined") return null;

  const matchingDayNames = similar.affectedDayIndices
    .map((idx) => (days[idx] ?? "").slice(0, 3))
    .join(", ");

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby="inline-time-title"
      onPointerDown={(e) => {
        pressedOutsideRef.current = isPointerOutside(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isPointerOutside(e)) {
          dialogRef.current?.close();
        }
      }}
      className="m-auto w-[min(440px,calc(100vw-2rem))] overflow-visible rounded-[14px] border border-[var(--node-border)] bg-transparent p-0 shadow-2xl backdrop:bg-background/70 backdrop:backdrop-blur-sm"
    >
      <div
        ref={surfaceRef}
        style={getCategoryCssVars(block.category)}
        className="overflow-hidden rounded-[14px] bg-[var(--node-surface)] text-foreground"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-secondary/40 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border"
              style={{
                color: "var(--card-accent)",
                backgroundColor: "var(--card-bg)",
                borderColor: "var(--card-border)",
              }}
            >
              <CatIcon className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="inline-time-title"
                className="truncate text-sm font-bold tracking-[-0.01em] text-foreground"
              >
                {displayTitle}
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  {days[block.dayOfWeek]} —{" "}
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {minutesToHHMM(block.startMin)}–{minutesToHHMM(block.endMin)}
                  </span>
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={isId ? "Tutup ubah jam" : "Close time editor"}
            className="cursor-pointer rounded-[7px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-4">
          {/* Time Inputs */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="inline-start-time"
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                {isId ? "Jam Mulai" : "Start Time"}
              </label>
              <input
                id="inline-start-time"
                type="time"
                value={startStr}
                onChange={(e) => {
                  setFormError("");
                  setStartStr(e.target.value);
                }}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-sm font-semibold tabular-nums text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
              />
            </div>
            <div>
              <label
                htmlFor="inline-end-time"
                className="mb-1 block text-xs font-semibold text-foreground"
              >
                {isId ? "Jam Selesai" : "End Time"}
              </label>
              <input
                id="inline-end-time"
                type="time"
                value={endStr}
                onChange={(e) => {
                  setFormError("");
                  setEndStr(e.target.value);
                }}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-sm font-semibold tabular-nums text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
              />
            </div>
          </div>

          {/* Quick Shift & Duration Chips */}
          <div className="space-y-2 rounded-[10px] border border-border/80 bg-secondary/30 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                {isId ? "Geser cepat" : "Quick shift"}
              </span>
              <div className="flex items-center gap-1">
                {[-30, -15, 15, 30].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => applyNudge(delta)}
                    className="cursor-pointer rounded-[6px] border border-border bg-background px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-foreground transition-colors hover:bg-accent active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {delta > 0 ? `+${delta}m` : `${delta}m`}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2">
              <span className="text-[11px] font-medium text-muted-foreground">
                {isId ? "Durasi" : "Duration"}{" "}
                <strong className="font-mono tabular-nums text-foreground">
                  ({durationMin}m)
                </strong>
              </span>
              <div className="flex items-center gap-1">
                {DURATION_PRESETS.map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => applyDurationPreset(dur)}
                    className={`cursor-pointer rounded-[6px] border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-ring ${
                      durationMin === dur
                        ? "border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                        : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    {dur}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Scope Selector: Today only vs Uniform across matching days */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-foreground">
              {isId ? "Terapkan perubahan waktu ke:" : "Apply time change to:"}
            </legend>
            <div className="grid grid-cols-1 gap-2">
              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border p-2.5 transition-colors ${
                  scope === "single"
                    ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/70"
                    : "border-border bg-background hover:bg-secondary/50"
                }`}
              >
                <input
                  type="radio"
                  name="time-scope"
                  value="single"
                  checked={scope === "single"}
                  onChange={() => setScope("single")}
                  className="mt-0.5 accent-[var(--phase-0-accent)]"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Calendar className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" aria-hidden="true" />
                    {isId
                      ? `Hanya hari ${days[block.dayOfWeek]} ini saja`
                      : `Only this ${days[block.dayOfWeek]}`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {isId
                      ? "Jadwal serupa di hari lain tetap seperti semula."
                      : "Matching blocks on other days remain unchanged."}
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-[10px] border p-2.5 transition-colors ${
                  !hasOtherDays
                    ? "cursor-not-allowed border-border/60 bg-secondary/20 opacity-60"
                    : scope === "all_similar"
                      ? "cursor-pointer border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]/70"
                      : "cursor-pointer border-border bg-background hover:bg-secondary/50"
                }`}
              >
                <input
                  type="radio"
                  name="time-scope"
                  value="all_similar"
                  disabled={!hasOtherDays}
                  checked={scope === "all_similar"}
                  onChange={() => setScope("all_similar")}
                  className="mt-0.5 accent-[var(--phase-0-accent)]"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Layers className="h-3.5 w-3.5 text-[var(--phase-1-accent)]" aria-hidden="true" />
                    {isId
                      ? `Seragamkan semua jadwal sama (${similar.affectedDayIndices.length} hari)`
                      : `Sync all matching days (${similar.affectedDayIndices.length} days)`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {hasOtherDays
                      ? isId
                        ? `Berlaku serentak untuk: ${matchingDayNames}.`
                        : `Updates simultaneously on: ${matchingDayNames}.`
                      : isId
                        ? "Aktivitas ini belum ada di hari lain pada mode ini."
                        : "This activity only exists on this day in the current preset."}
                  </p>
                  {similar.lockedOthers.length > 0 && hasOtherDays && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {isId
                        ? `${similar.lockedOthers.length} jadwal terkunci akan dilewati.`
                        : `${similar.lockedOthers.length} locked block(s) will be skipped.`}
                    </p>
                  )}
                </div>
              </label>
            </div>
          </fieldset>

          {/* Live Clash / Travel Buffer / Sabbath Preview */}
          {(preview.overlapClashes.length > 0 ||
            sabbathWarnings.length > 0 ||
            travelWarnings.length > 0) && (
            <div className="space-y-1.5 rounded-[9px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-3 py-2 text-[11px] text-foreground">
              {preview.overlapClashes.length > 0 && (
                <p className="flex items-start gap-1.5 font-medium">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-3-accent)]" aria-hidden="true" />
                  <span>
                    {isId
                      ? `Beririsan dengan ${preview.overlapClashes.length} aktivitas lain (tetap bisa disimpan).`
                      : `Overlaps with ${preview.overlapClashes.length} other activity block(s) (still saveable).`}
                  </span>
                </p>
              )}
              {travelWarnings.length > 0 && (
                <p className="flex items-start gap-1.5 font-medium">
                  <Car className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-3-accent)]" aria-hidden="true" />
                  <span>
                    {isId
                      ? `Jeda perjalanan kurang (${travelWarnings[0].actualGapMin}m, ideal ${travelWarnings[0].requiredGapMin}m untuk lokasi di luar rumah).`
                      : `Tight off-site travel gap (${travelWarnings[0].actualGapMin}m available, ${travelWarnings[0].requiredGapMin}m needed).`}
                  </span>
                </p>
              )}
              {sabbathWarnings.length > 0 && (
                <p className="flex items-start gap-1.5 font-medium">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-3-accent)]" aria-hidden="true" />
                  <span>
                    {isId
                      ? `Menyentuh jendela perlindungan Sabat (${sabbathWarnings.length} blok).`
                      : `Touches the protected Sabbath window (${sabbathWarnings.length} block(s)).`}
                  </span>
                </p>
              )}
            </div>
          )}

          {formError && (
            <p
              role="alert"
              className="rounded-[8px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {formError}
            </p>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={() => {
                dialogRef.current?.close();
                onOpenFullEdit(block);
              }}
              className="cursor-pointer rounded-[7px] px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              {isId ? "Edit detail penuh..." : "Full activity editor..."}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="cursor-pointer rounded-[8px] border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                {isId ? "Batal" : "Cancel"}
              </button>
              <ActionButton
                type="submit"
                loading={saving}
                icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 active:scale-[0.98]"
              >
                {scope === "all_similar" && preview.updatedBlocks.length > 1
                  ? isId
                    ? `Simpan (${preview.updatedBlocks.length} hari)`
                    : `Save (${preview.updatedBlocks.length} days)`
                  : isId
                    ? "Simpan Jam"
                    : "Save Time"}
              </ActionButton>
            </div>
          </div>
        </form>
      </div>
    </dialog>,
    document.body
  );
}
