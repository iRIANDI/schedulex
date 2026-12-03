"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AgeBandConfig, ScheduleCatalogObject } from "@/types/schedule";
import { AGE_BANDS } from "@/lib/age-progression";
import { localizeAgeBand } from "@/lib/schedule-i18n";
import { ActionButton } from "@/components/ui/action-button";

interface ScheduleRoadmapPanelProps {
  roadmapSkills: ScheduleCatalogObject[];
  activeAge: number;
  activeAgeBand: AgeBandConfig;
  locale: string;
  canEdit: boolean;
  onAdaptBlocksToActiveAge: () => Promise<void>;
}

export function ScheduleRoadmapPanel({
  roadmapSkills,
  activeAge,
  activeAgeBand,
  locale,
  canEdit,
  onAdaptBlocksToActiveAge,
}: ScheduleRoadmapPanelProps) {
  const t = useTranslations("schedule");

  return (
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
            onClick={onAdaptBlocksToActiveAge}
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
  );
}
