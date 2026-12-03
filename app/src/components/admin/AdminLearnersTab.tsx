"use client";

import { useTranslations } from "next-intl";
import { ActionButton } from "@/components/ui/action-button";
import type { AdminLearnerRow, AdminOverviewQueryOpts } from "./admin-types";

interface AdminLearnersTabProps {
  learners: AdminLearnerRow[];
  learnersHasMore: boolean;
  learnersNextCursor: string | null;
  busy: boolean;
  onLoadMore: (opts: AdminOverviewQueryOpts) => Promise<void>;
}

export function AdminLearnersTab({
  learners,
  learnersHasMore,
  learnersNextCursor,
  busy,
  onLoadMore,
}: AdminLearnersTabProps) {
  const t = useTranslations("admin");

  return (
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
                <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-muted-foreground">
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
            onClick={() => onLoadMore({ learnerCursor: learnersNextCursor, append: true })}
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
          >
            {t("loadMoreCursor")}
          </ActionButton>
        </div>
      )}
    </section>
  );
}
